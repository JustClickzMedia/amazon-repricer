import { DEFAULT_LIFECYCLE_RULES, ageInDays, validateLifecycleRules, type LifecycleRule, type LifecycleStage } from './lifecycle.js';
import { DEFAULT_PRICING_SETTINGS, priceListing, type PricingDecision, type PricingReason, type PricingSettings } from './pricing.js';
import type { FeeModel } from './profit.js';

/**
 * Maps stored rows (shapes of the Supabase tables) onto pricing-engine inputs.
 * Shared by the web preview and the scheduled job so both judge a listing the
 * same way. Pure functions; no I/O.
 */

export interface SettingsRow {
  emergency_stop: boolean;
  operating_mode?: 'monitoring' | 'approval' | 'autonomous';
  protection_days?: number | null;
  max_loss_bps?: number | null;
  max_cut_per_review_bps?: number | null;
  price_change_cooldown_minutes?: number | null;
  safety_buffer_bps?: number | null;
}

export interface LifecycleRuleRow {
  stage: string;
  scope?: string;
  min_age_days: number;
  max_age_days: number | null;
  min_roi_bps: number | null;
}

export interface FeeEstimateRow {
  listing_id: string;
  at_price_cents: number;
  referral_fee_cents: number;
  fulfillment_fee_cents: number;
  other_fees_cents: number | null;
  estimated_at: string;
}

export interface PricingSnapshotRow {
  listing_id: string;
  captured_at: string;
  featured_offer_price_cents: number | null;
  lowest_price_cents: number | null;
  we_hold_featured_offer: boolean | null;
}

export interface ListingPricingRow {
  id: string;
  price_cents: number | null;
  owner_min_price_cents: number | null;
  owner_max_price_cents: number | null;
  repricing_enabled: boolean;
  last_price_change_at: string | null;
}

export interface BatchRow {
  listing_id: string;
  quantity_remaining: number;
  landed_unit_cost_cents: number;
  cost_verified: boolean;
  available_on: string | null;
  acquired_on: string;
}

/** Engine reasons plus the ones raised before the engine can run. */
export type ListingReason = PricingReason | 'no_fee_estimate' | 'no_price';

export interface ListingEvaluation {
  listingId: string;
  repricingEnabled: boolean;
  currentPriceCents: number | null;
  decision: PricingDecision;
  reasons: ListingReason[];
}

export function settingsFrom(row: SettingsRow | null, rules: readonly LifecycleRuleRow[]): PricingSettings {
  const d = DEFAULT_PRICING_SETTINGS;
  return {
    ...d,
    protectionDays: row?.protection_days ?? d.protectionDays,
    maxLossBps: row?.max_loss_bps ?? d.maxLossBps,
    uncertainCostBufferBps: row?.safety_buffer_bps ?? d.uncertainCostBufferBps,
    maxClearanceCutBps: row?.max_cut_per_review_bps ?? d.maxClearanceCutBps,
    cooldownMinutes: row?.price_change_cooldown_minutes ?? d.cooldownMinutes,
    lifecycleRules: lifecycleFrom(rules),
  };
}

/** The owner's global lifecycle rules, or the defaults if they are missing or invalid. */
export function lifecycleFrom(rows: readonly LifecycleRuleRow[]): readonly LifecycleRule[] {
  const global = rows.filter((r) => (r.scope ?? 'global') === 'global');
  if (global.length === 0) return DEFAULT_LIFECYCLE_RULES;
  const rules: LifecycleRule[] = [...global]
    .sort((a, b) => a.min_age_days - b.min_age_days)
    .map((r) => ({ stage: r.stage as LifecycleStage, minAgeDays: r.min_age_days, maxAgeDays: r.max_age_days, minRoiBps: r.min_roi_bps }));
  try {
    validateLifecycleRules(rules);
    return rules;
  } catch {
    return DEFAULT_LIFECYCLE_RULES;
  }
}

/** Fee model from Amazon's fee estimate: referral as a flat rate of the estimate price, other fees fixed. */
export function feeModelFrom(f: FeeEstimateRow): FeeModel {
  return {
    referralTiers: [{ upToCents: null, rateBps: Math.round((f.referral_fee_cents * 10_000) / f.at_price_cents) }],
    tierMode: 'whole',
    minReferralCents: 0,
    fixedFeesCents: f.fulfillment_fee_cents + (f.other_fees_cents ?? 0),
  };
}

function blank(reason: ListingReason): { decision: PricingDecision; reasons: ListingReason[] } {
  return {
    decision: {
      action: 'skip', reasons: [], stage: null, costBasisCents: null, floorCents: null, ceilingCents: null,
      targetCents: null, newPriceCents: null, netProfitCents: null, roiBps: null,
    },
    reasons: [reason],
  };
}

export interface EvaluateOptions {
  settings: PricingSettings;
  emergencyStop: boolean;
  asOf: Date;
  /** Treat repricing as on (preview). The scheduled job leaves this false. */
  assumeRepricingEnabled?: boolean;
}

export function evaluateListing(
  listing: ListingPricingRow,
  batches: readonly BatchRow[],
  fee: FeeEstimateRow | undefined,
  market: PricingSnapshotRow | undefined,
  opts: EvaluateOptions,
): ListingEvaluation {
  const base = { listingId: listing.id, repricingEnabled: listing.repricing_enabled, currentPriceCents: listing.price_cents };
  if (opts.emergencyStop) return { ...base, ...blank('emergency_stop') };
  if (!opts.assumeRepricingEnabled && !listing.repricing_enabled) return { ...base, ...blank('repricing_disabled') };
  if (!listing.price_cents) return { ...base, ...blank('no_price') };
  if (!fee || fee.at_price_cents <= 0) return { ...base, ...blank('no_fee_estimate') };

  const decision = priceListing({
    currentPriceCents: listing.price_cents,
    batches: batches.map((b) => ({
      remainingUnits: b.quantity_remaining,
      landedUnitCostCents: b.landed_unit_cost_cents,
      costVerified: b.cost_verified,
      ageDays: ageInDays(new Date(`${b.available_on ?? b.acquired_on}T00:00:00Z`), opts.asOf),
    })),
    fees: feeModelFrom(fee),
    market: market
      ? {
          featuredOfferPriceCents: market.featured_offer_price_cents,
          lowestPriceCents: market.lowest_price_cents,
          weHoldFeaturedOffer: market.we_hold_featured_offer ?? false,
          observedAt: new Date(market.captured_at),
        }
      : null,
    ownerMinPriceCents: listing.owner_min_price_cents,
    ownerMaxPriceCents: listing.owner_max_price_cents,
    repricingEnabled: true,
    emergencyStop: false,
    lastPriceChangeAt: listing.last_price_change_at ? new Date(listing.last_price_change_at) : null,
    asOf: opts.asOf,
    settings: opts.settings,
  });
  return { ...base, decision, reasons: decision.reasons };
}
