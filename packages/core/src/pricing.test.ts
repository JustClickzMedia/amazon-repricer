import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRICING_SETTINGS,
  minPriceForRoi,
  priceListing,
  profitAt,
  referralFee,
  type FeeModel,
  type PricingInput,
} from './index.js';

const flat15: FeeModel = {
  referralTiers: [{ upToCents: null, rateBps: 1500 }],
  tierMode: 'whole',
  minReferralCents: 30,
  fixedFeesCents: 322,
};

const now = new Date('2026-12-04T15:00:00Z');
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);

function input(over: Partial<PricingInput> = {}): PricingInput {
  return {
    currentPriceCents: 2000,
    batches: [{ remainingUnits: 3, landedUnitCostCents: 500, costVerified: true, ageDays: 10 }],
    fees: flat15,
    market: { featuredOfferPriceCents: 1900, lowestPriceCents: 1750, weHoldFeaturedOffer: false, observedAt: minutesAgo(5) },
    repricingEnabled: true,
    emergencyStop: false,
    lastPriceChangeAt: null,
    asOf: now,
    ...over,
  };
}

describe('fees and profit', () => {
  it('rounds the referral fee up and applies the minimum', () => {
    expect(referralFee(1001, flat15)).toBe(151); // 150.15 → 151
    expect(referralFee(100, flat15)).toBe(30); // 15 < minimum 30
  });

  it('supports marginal tiers', () => {
    const tiered: FeeModel = { ...flat15, tierMode: 'marginal', referralTiers: [{ upToCents: 10000, rateBps: 1500 }, { upToCents: null, rateBps: 800 }] };
    expect(referralFee(15000, tiered)).toBe(1500 + 400);
  });

  it('computes net profit, ROI and margin', () => {
    const p = profitAt(2000, flat15, { landedCostCents: 500 });
    expect(p.netProfitCents).toBe(2000 - 300 - 322 - 500);
    expect(p.roiBps).toBe(17560);
  });

  it('finds the exact minimum price for a target ROI', () => {
    const costs = { landedCostCents: 500 };
    const breakEven = minPriceForRoi(0, flat15, costs)!;
    expect(profitAt(breakEven, flat15, costs).netProfitCents).toBeGreaterThanOrEqual(0);
    expect(profitAt(breakEven - 1, flat15, costs).netProfitCents).toBeLessThan(0);
    const roi30 = minPriceForRoi(3000, flat15, costs)!;
    expect(profitAt(roi30, flat15, costs).netProfitCents).toBeGreaterThanOrEqual(150);
    expect(profitAt(roi30 - 1, flat15, costs).netProfitCents).toBeLessThan(150);
  });

  it('handles a whole-price tier jump where profit drops', () => {
    // 8% up to $15.00, 15% on the whole price above: $15.01 earns less than $15.00.
    const jump: FeeModel = { ...flat15, minReferralCents: 0, referralTiers: [{ upToCents: 1500, rateBps: 800 }, { upToCents: null, rateBps: 1500 }] };
    const costs = { landedCostCents: 1000 };
    const p = minPriceForRoi(0, jump, costs)!;
    expect(p).toBeLessThanOrEqual(1500);
    expect(profitAt(p, jump, costs).netProfitCents).toBeGreaterThanOrEqual(0);
    // A target only reachable above the jump lands in the upper segment, verified.
    const high = minPriceForRoi(5000, jump, costs)!;
    expect(profitAt(high, jump, costs).netProfitCents).toBeGreaterThanOrEqual(500);
    expect(profitAt(high - 1, jump, costs).netProfitCents).toBeLessThan(500);
  });
});

describe('pricing engine guardrails', () => {
  it('emergency stop and disabled repricing skip everything', () => {
    expect(priceListing(input({ emergencyStop: true })).reasons).toEqual(['emergency_stop']);
    expect(priceListing(input({ repricingEnabled: false })).action).toBe('skip');
  });

  it('never reprices a SKU with a missing cost (guardrail 2)', () => {
    const d = priceListing(input({ batches: [{ remainingUnits: 2, landedUnitCostCents: 0, costVerified: false, ageDays: 40 }] }));
    expect(d.action).toBe('skip');
    expect(d.reasons).toEqual(['missing_cost']);
  });

  it('floor follows the most expensive remaining batch and protects it (guardrails 1, 12)', () => {
    const d = priceListing(
      input({
        currentPriceCents: 1500,
        batches: [
          { remainingUnits: 4, landedUnitCostCents: 300, costVerified: true, ageDays: 140 },
          { remainingUnits: 2, landedUnitCostCents: 900, costVerified: true, ageDays: 20 },
        ],
        market: { featuredOfferPriceCents: 1000, lowestPriceCents: 900, weHoldFeaturedOffer: false, observedAt: minutesAgo(5) },
      }),
    );
    expect(d.stage).toBe('aggressive_clearance');
    expect(d.costBasisCents).toBe(900);
    expect(d.floorCents).toBe(minPriceForRoi(0, flat15, { landedCostCents: 900 })); // break-even, not −20%
    expect(d.newPriceCents! >= d.floorCents!).toBe(true);
  });

  it('adds the safety buffer when a cost is estimated', () => {
    const d = priceListing(input({ batches: [{ remainingUnits: 1, landedUnitCostCents: 1000, costVerified: false, ageDays: 10 }] }));
    expect(d.costBasisCents).toBe(1020);
  });

  it('never goes below the loss limit or the owner minimum (guardrails 3, 4)', () => {
    const old = [{ remainingUnits: 5, landedUnitCostCents: 1000, costVerified: true, ageDays: 170 }];
    const d = priceListing(input({ batches: old, currentPriceCents: 1200, market: { featuredOfferPriceCents: 500, lowestPriceCents: 400, weHoldFeaturedOffer: false, observedAt: minutesAgo(1) } }));
    expect(d.floorCents).toBe(minPriceForRoi(-3000, flat15, { landedCostCents: 1000 }));
    expect(d.newPriceCents! >= d.floorCents!).toBe(true);
    const owner = priceListing(input({ batches: old, currentPriceCents: 1200, ownerMinPriceCents: 1500 }));
    expect(owner.floorCents).toBe(1500);
    expect(owner.newPriceCents).toBe(1500); // raised to the owner minimum
  });

  it('raises a price that is below the floor right away, even in cooldown', () => {
    const d = priceListing(input({ currentPriceCents: 900, lastPriceChangeAt: minutesAgo(1) }));
    expect(d.action).toBe('change');
    expect(d.reasons[0]).toBe('below_floor');
    expect(d.newPriceCents).toBe(d.floorCents);
  });

  it('matches the featured offer in profit stages, within the floor', () => {
    const d = priceListing(input());
    expect(d.action).toBe('change');
    expect(d.reasons).toContain('match_featured_offer');
    expect(d.newPriceCents).toBe(1900);
  });

  it('does not cut on stale market data or without market data (guardrail 5)', () => {
    const stale = priceListing(input({ market: { featuredOfferPriceCents: 1500, lowestPriceCents: 1400, weHoldFeaturedOffer: false, observedAt: minutesAgo(600) } }));
    expect(stale.action).toBe('hold');
    expect(stale.reasons).toContain('stale_market_data');
    expect(priceListing(input({ market: null })).reasons).toEqual(['no_market_data']);
  });

  it('respects the cooldown', () => {
    const d = priceListing(input({ lastPriceChangeAt: minutesAgo(10) }));
    expect(d.action).toBe('hold');
    expect(d.reasons[0]).toBe('cooldown');
    expect(d.targetCents).toBe(1900);
  });

  it('limits each change to the step size', () => {
    const d = priceListing(input({ currentPriceCents: 3000, market: { featuredOfferPriceCents: 2000, lowestPriceCents: 1900, weHoldFeaturedOffer: false, observedAt: minutesAgo(1) } }));
    expect(d.newPriceCents).toBe(2700);
    expect(d.reasons).toContain('step_limited');
  });

  it('steps clearance prices down by at most the daily cut', () => {
    const d = priceListing(input({ batches: [{ remainingUnits: 2, landedUnitCostCents: 300, costVerified: true, ageDays: 100 }], market: null, currentPriceCents: 2000 }));
    expect(d.stage).toBe('controlled_clearance');
    expect(d.newPriceCents).toBe(1940);
    expect(d.reasons).toContain('clearance_step');
  });

  it('never cuts more than the clearance step, even when the featured offer is far lower', () => {
    const d = priceListing(input({
      batches: [{ remainingUnits: 4, landedUnitCostCents: 250, costVerified: true, ageDays: 95 }],
      currentPriceCents: 899,
      market: { featuredOfferPriceCents: 749, lowestPriceCents: 599, weHoldFeaturedOffer: false, observedAt: minutesAgo(1) },
    }));
    expect(d.newPriceCents).toBe(899 - 26); // 3% of 899 = 26.97 → 26
  });

  it('stops at the featured offer when it is within one clearance step', () => {
    const d = priceListing(input({
      batches: [{ remainingUnits: 4, landedUnitCostCents: 250, costVerified: true, ageDays: 95 }],
      currentPriceCents: 1000,
      market: { featuredOfferPriceCents: 990, lowestPriceCents: 950, weHoldFeaturedOffer: false, observedAt: minutesAgo(1) },
    }));
    expect(d.newPriceCents).toBe(990);
  });

  it('takes at most one clearance step per day', () => {
    const old = [{ remainingUnits: 2, landedUnitCostCents: 300, costVerified: true, ageDays: 100 }];
    const recent = priceListing(input({ batches: old, market: null, lastPriceChangeAt: minutesAgo(180) }));
    expect(recent.action).toBe('hold');
    expect(recent.reasons[0]).toBe('clearance_daily_limit');
    const nextDay = priceListing(input({ batches: old, market: null, lastPriceChangeAt: minutesAgo(25 * 60) }));
    expect(nextDay.action).toBe('change');
  });

  it('holds liquidation-review stock for the owner', () => {
    const d = priceListing(input({ batches: [{ remainingUnits: 2, landedUnitCostCents: 300, costVerified: true, ageDays: 200 }] }));
    expect(d.action).toBe('hold');
    expect(d.reasons).toContain('liquidation_review');
  });

  it('holds when already at the featured offer', () => {
    const d = priceListing(input({ currentPriceCents: 1900, market: { featuredOfferPriceCents: 1900, lowestPriceCents: 1800, weHoldFeaturedOffer: true, observedAt: minutesAgo(1) } }));
    expect(d.action).toBe('hold');
    expect(d.reasons).toEqual(['at_target', 'held_featured_offer']);
  });

  it('flags an owner maximum below the floor and keeps the floor', () => {
    const d = priceListing(input({ ownerMaxPriceCents: 800 }));
    expect(d.ceilingCents).toBe(d.floorCents);
    expect(d.reasons).toContain('owner_max_below_floor');
  });

  it('is deterministic', () => {
    expect(priceListing(input())).toEqual(priceListing(input()));
    expect(DEFAULT_PRICING_SETTINGS.maxLossBps).toBe(3000);
  });
});
