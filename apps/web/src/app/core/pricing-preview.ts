import {
  DEFAULT_LIFECYCLE_RULES,
  DEFAULT_PRICING_SETTINGS,
  ageInDays,
  priceListing,
  validateLifecycleRules,
  type FeeModel,
  type LifecycleRule,
  type LifecycleStage,
  type PricingDecision,
  type PricingReason,
  type PricingSettings,
} from '@repricer/core';
import type { AppSettings, FeeEstimate, LifecycleRuleRow, ListingPricingRow, PricingSnapshot } from './data.service';

/**
 * Builds pricing-engine inputs from database rows and runs the engine.
 * All financial logic stays in @repricer/core; this file only maps data.
 * The preview evaluates each listing as of its latest market snapshot, the
 * moment the scheduled job would run it, so old sample data is not all "stale".
 */

export interface PreviewBatch {
  listing_id: string;
  quantity_remaining: number;
  landed_unit_cost_cents: number;
  cost_verified: boolean;
  available_on: string | null;
  acquired_on: string;
}

export type PreviewReason = PricingReason | 'no_fee_estimate' | 'no_price';

export interface PreviewResult {
  listingId: string;
  repricingEnabled: boolean;
  currentPriceCents: number | null;
  decision: PricingDecision;
  reasons: PreviewReason[];
  marketAt: string | null;
}

export const REASON_TEXT: Record<PreviewReason, string> = {
  emergency_stop: 'Emergency stop is on',
  repricing_disabled: 'Repricing is off',
  no_units: 'No units left',
  missing_cost: 'Purchase cost missing: add it before this item can be repriced',
  no_feasible_floor: 'No price can meet the minimum profit',
  below_floor: 'Price was below the lowest allowed price: raised',
  cooldown: 'Changed recently: waiting for the cooldown',
  stale_market_data: 'Market prices are out of date: no cut',
  no_market_data: 'No market prices yet',
  liquidation_review: 'Over 180 days: waiting for your decision',
  owner_max_below_floor: 'Your maximum is below the lowest allowed price',
  step_limited: 'Change limited to 10% per run',
  at_target: 'Already at the target price',
  match_featured_offer: 'Match the Buy Box price',
  clearance_step: 'Clearance: step the price down',
  clearance_daily_limit: 'Clearance: one step per day, already cut today',
  held_featured_offer: 'You have the Buy Box',
  no_fee_estimate: 'No Amazon fee estimate yet',
  no_price: 'No current price',
};

export function settingsFrom(app: AppSettings | null, rules: LifecycleRuleRow[]): PricingSettings {
  const d = DEFAULT_PRICING_SETTINGS;
  return {
    ...d,
    protectionDays: app?.protection_days ?? d.protectionDays,
    maxLossBps: app?.max_loss_bps ?? d.maxLossBps,
    uncertainCostBufferBps: app?.safety_buffer_bps ?? d.uncertainCostBufferBps,
    maxClearanceCutBps: app?.max_cut_per_review_bps ?? d.maxClearanceCutBps,
    cooldownMinutes: app?.price_change_cooldown_minutes ?? d.cooldownMinutes,
    lifecycleRules: lifecycleFrom(rules),
  };
}

/** The owner's global lifecycle rules, or the defaults if they are missing or invalid. */
export function lifecycleFrom(rows: LifecycleRuleRow[]): readonly LifecycleRule[] {
  if (rows.length === 0) return DEFAULT_LIFECYCLE_RULES;
  const rules: LifecycleRule[] = [...rows]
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
export function feeModelFrom(f: FeeEstimate): FeeModel {
  return {
    referralTiers: [{ upToCents: null, rateBps: Math.round((f.referral_fee_cents * 10_000) / f.at_price_cents) }],
    tierMode: 'whole',
    minReferralCents: 0,
    fixedFeesCents: f.fulfillment_fee_cents + (f.other_fees_cents ?? 0),
  };
}

const blank = (reason: PreviewReason): { decision: PricingDecision; reasons: PreviewReason[] } => ({
  decision: {
    action: 'skip', reasons: [], stage: null, costBasisCents: null, floorCents: null, ceilingCents: null,
    targetCents: null, newPriceCents: null, netProfitCents: null, roiBps: null,
  },
  reasons: [reason],
});

export function previewListing(
  listing: ListingPricingRow,
  batches: PreviewBatch[],
  fee: FeeEstimate | undefined,
  market: PricingSnapshot | undefined,
  settings: PricingSettings,
  emergencyStop: boolean,
  now: Date,
): PreviewResult {
  const asOf = market ? new Date(market.captured_at) : now;
  const base = { listingId: listing.id, repricingEnabled: listing.repricing_enabled, currentPriceCents: listing.price_cents, marketAt: market?.captured_at ?? null };
  if (emergencyStop) return { ...base, ...blank('emergency_stop') };
  if (!listing.price_cents) return { ...base, ...blank('no_price') };
  if (!fee) return { ...base, ...blank('no_fee_estimate') };

  const decision = priceListing({
    currentPriceCents: listing.price_cents,
    batches: batches.map((b) => ({
      remainingUnits: b.quantity_remaining,
      landedUnitCostCents: b.landed_unit_cost_cents,
      costVerified: b.cost_verified,
      ageDays: ageInDays(new Date(`${b.available_on ?? b.acquired_on}T00:00:00Z`), asOf),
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
    // The preview shows what the engine would do if repricing were on; the row shows the real switch.
    repricingEnabled: true,
    emergencyStop: false,
    lastPriceChangeAt: listing.last_price_change_at ? new Date(listing.last_price_change_at) : null,
    asOf,
    settings,
  });
  return { ...base, decision, reasons: decision.reasons };
}
