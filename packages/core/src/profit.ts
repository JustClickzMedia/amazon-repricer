import { assertCents, type Cents } from './money.js';

/**
 * Per-unit Amazon fee model for one listing. Values come from Amazon's fee
 * estimate for the SKU (Product Fees API, Phase 2); nothing here is a
 * hard-coded fee schedule. Rates are basis points (1500 = 15%).
 */
export interface FeeModel {
  /**
   * Referral fee tiers, sorted by `upToCents` ascending; the last tier has
   * `upToCents: null`. A single flat rate is one tier with `upToCents: null`.
   */
  referralTiers: readonly ReferralTier[];
  /**
   * `marginal`: each tier's rate applies only to the part of the price inside it.
   * `whole`: the tier the price falls in sets the rate for the whole price.
   */
  tierMode: 'marginal' | 'whole';
  /** Minimum referral fee per unit (0 if none). */
  minReferralCents: Cents;
  /** Fixed per-unit fees: FBA fulfillment, closing fee for media, etc. */
  fixedFeesCents: Cents;
}

export interface ReferralTier {
  upToCents: Cents | null;
  rateBps: number;
}

/** Per-unit costs that are not Amazon fees. Landed cost already includes inbound costs. */
export interface UnitCosts {
  landedCostCents: Cents;
  /** Monthly storage and other costs allocated to one unit (not already in landed cost). */
  allocatedOtherCents?: Cents;
}

export interface ProfitBreakdown {
  priceCents: Cents;
  referralCents: Cents;
  fixedFeesCents: Cents;
  costCents: Cents;
  netProfitCents: Cents;
  /** Net profit ÷ landed cost, in basis points; null if landed cost is 0. */
  roiBps: number | null;
  /** Net profit ÷ price, in basis points; null if price is 0. */
  marginBps: number | null;
}

/** Hard upper bound for any price the engine will consider ($100,000). */
export const MAX_PRICE_CENTS = 10_000_000;

export function validateFeeModel(fees: FeeModel): void {
  if (fees.referralTiers.length === 0) throw new Error('at least one referral tier is required');
  let previous = 0;
  fees.referralTiers.forEach((t, i) => {
    if (!Number.isInteger(t.rateBps) || t.rateBps < 0 || t.rateBps > 10_000) {
      throw new RangeError(`tier ${i} rate must be 0–10000 bps`);
    }
    const last = i === fees.referralTiers.length - 1;
    if (last !== (t.upToCents === null)) throw new Error('only the last tier is open-ended');
    if (t.upToCents !== null) {
      assertCents(t.upToCents, `tier ${i} upToCents`);
      if (t.upToCents <= previous) throw new Error('tiers must be strictly ascending');
      previous = t.upToCents;
    }
  });
  assertCents(fees.minReferralCents, 'minReferralCents');
  assertCents(fees.fixedFeesCents, 'fixedFeesCents');
  if (fees.minReferralCents < 0 || fees.fixedFeesCents < 0) throw new RangeError('fees cannot be negative');
}

/** Basis-point share of an amount, rounded UP (fees are never understated). */
function bpsUp(amount: Cents, rateBps: number): Cents {
  return Math.ceil((amount * rateBps) / 10_000);
}

export function referralFee(priceCents: Cents, fees: FeeModel): Cents {
  assertCents(priceCents, 'price');
  if (priceCents <= 0) return 0;
  let fee = 0;
  if (fees.tierMode === 'whole') {
    const tier = fees.referralTiers.find((t) => t.upToCents === null || priceCents <= t.upToCents)!;
    fee = bpsUp(priceCents, tier.rateBps);
  } else {
    let lower = 0;
    for (const t of fees.referralTiers) {
      const upper = t.upToCents === null ? priceCents : Math.min(priceCents, t.upToCents);
      if (upper > lower) fee += bpsUp(upper - lower, t.rateBps);
      if (t.upToCents === null || priceCents <= t.upToCents) break;
      lower = t.upToCents;
    }
  }
  return Math.max(fee, fees.minReferralCents);
}

export function profitAt(priceCents: Cents, fees: FeeModel, costs: UnitCosts): ProfitBreakdown {
  const referral = referralFee(priceCents, fees);
  const cost = costs.landedCostCents + (costs.allocatedOtherCents ?? 0);
  const net = priceCents - referral - fees.fixedFeesCents - cost;
  return {
    priceCents,
    referralCents: referral,
    fixedFeesCents: fees.fixedFeesCents,
    costCents: cost,
    netProfitCents: net,
    roiBps: costs.landedCostCents > 0 ? Math.floor((net * 10_000) / costs.landedCostCents) : null,
    marginBps: priceCents > 0 ? Math.floor((net * 10_000) / priceCents) : null,
  };
}

/**
 * Lowest whole-cent price whose net profit is at least `roiBps` of landed cost
 * (0 = break-even, negative = an allowed loss). Returns null if no price up to
 * MAX_PRICE_CENTS reaches it.
 *
 * Profit can drop when a `whole`-mode tier boundary is crossed, so the price
 * range is split at those boundaries; inside each segment profit never falls
 * as the price rises by a cent, so a binary search is exact.
 */
export function minPriceForRoi(roiBps: number, fees: FeeModel, costs: UnitCosts): Cents | null {
  validateFeeModel(fees);
  assertCents(costs.landedCostCents, 'landedCostCents');
  if (!Number.isInteger(roiBps)) throw new RangeError('roiBps must be an integer');
  // Required profit, rounded up so the target is never understated.
  const required = Math.ceil((costs.landedCostCents * roiBps) / 10_000);
  const ok = (p: Cents) => profitAt(p, fees, costs).netProfitCents >= required;

  const bounds: Cents[] = [];
  if (fees.tierMode === 'whole') {
    for (const t of fees.referralTiers) if (t.upToCents !== null && t.upToCents < MAX_PRICE_CENTS) bounds.push(t.upToCents);
  }
  bounds.push(MAX_PRICE_CENTS);

  let lo = 1;
  for (const hi of bounds) {
    if (hi >= lo && ok(hi)) {
      let a = lo;
      let b = hi;
      while (a < b) {
        const mid = Math.floor((a + b) / 2);
        if (ok(mid)) b = mid;
        else a = mid + 1;
      }
      return a;
    }
    lo = hi + 1;
  }
  return null;
}
