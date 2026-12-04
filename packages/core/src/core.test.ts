import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LIFECYCLE_RULES,
  DEFAULT_REMOVAL_SETTINGS,
  ageInDays,
  divideRoundUp,
  dollarsToCents,
  isProtected,
  landedCost,
  removalEligibility,
  stageForAge,
  validateLifecycleRules,
} from './index.js';

const d = (iso: string) => new Date(`${iso}T12:00:00Z`);

describe('money', () => {
  it('parses dollars to integer cents', () => {
    expect(dollarsToCents('12.34')).toBe(1234);
    expect(dollarsToCents('$5')).toBe(500);
    expect(dollarsToCents(0.1)).toBe(10);
    expect(dollarsToCents('-3.5')).toBe(-350);
  });
  it('rejects more than two decimals and junk', () => {
    expect(() => dollarsToCents('1.234')).toThrow();
    expect(() => dollarsToCents('abc')).toThrow();
  });
  it('rounds division up so minimums are never understated', () => {
    expect(divideRoundUp(1000, 3)).toBe(334);
    expect(divideRoundUp(900, 3)).toBe(300);
  });
});

describe('landed cost', () => {
  it('adds all costs, subtracts discounts and rounds per unit up', () => {
    const result = landedCost({
      quantity: 3,
      purchasePriceTotal: 4500,
      salesTax: 270,
      shipping: 300,
      prep: 90,
      discounts: 159,
    });
    expect(result.totalCents).toBe(5001);
    expect(result.perUnitCents).toBe(1667);
  });
  it('rejects zero quantity, fractional cents and negative inputs', () => {
    expect(() => landedCost({ quantity: 0, purchasePriceTotal: 100 })).toThrow();
    expect(() => landedCost({ quantity: 1, purchasePriceTotal: 10.5 })).toThrow();
    expect(() => landedCost({ quantity: 1, purchasePriceTotal: 100, shipping: -1 })).toThrow();
    expect(() => landedCost({ quantity: 1, purchasePriceTotal: 100, discounts: 200 })).toThrow();
  });
});

describe('lifecycle', () => {
  it('default rules are contiguous and valid', () => {
    expect(() => validateLifecycleRules(DEFAULT_LIFECYCLE_RULES)).not.toThrow();
  });
  it('maps ages to stages at every boundary', () => {
    expect(stageForAge(0).stage).toBe('maximum_profitability');
    expect(stageForAge(30).stage).toBe('maximum_profitability');
    expect(stageForAge(31).stage).toBe('competitive_profitability');
    expect(stageForAge(90).stage).toBe('capital_protection');
    expect(stageForAge(91).stage).toBe('controlled_clearance');
    expect(stageForAge(180).stage).toBe('capital_recovery');
    expect(stageForAge(181).stage).toBe('liquidation_review');
    expect(stageForAge(5000).stage).toBe('liquidation_review');
  });
  it('rejects rules with gaps', () => {
    expect(() =>
      validateLifecycleRules([
        { stage: 'maximum_profitability', minAgeDays: 0, maxAgeDays: 30, minRoiBps: 3000 },
        { stage: 'competitive_profitability', minAgeDays: 40, maxAgeDays: null, minRoiBps: 0 },
      ]),
    ).toThrow();
  });
  it('computes age and the protection period', () => {
    expect(ageInDays(d('2026-01-01'), d('2026-01-31'))).toBe(30);
    expect(ageInDays(d('2026-02-01'), d('2026-01-01'))).toBe(0);
    expect(isProtected(d('2026-01-01'), 90, d('2026-03-31'))).toBe(true);
    expect(isProtected(d('2026-01-01'), 90, d('2026-04-01'))).toBe(false);
  });
});

describe('removal eligibility (suggestion only, never removes)', () => {
  const base = {
    availableUnits: 4,
    availableSince: d('2026-01-01'),
    lastSaleAt: null,
    hasProtectedBatch: false,
    snoozedUntil: null,
  };
  const asOf = d('2026-12-04');

  it('defaults to dispose and a 180-day window', () => {
    expect(DEFAULT_REMOVAL_SETTINGS.defaultRemovalType).toBe('dispose');
    expect(DEFAULT_REMOVAL_SETTINGS.noSaleWindowDays).toBe(180);
  });
  it('suggests items that never sold past the window', () => {
    const r = removalEligibility(base, DEFAULT_REMOVAL_SETTINGS, asOf);
    expect(r.eligible).toBe(true);
    expect(r.reason).toMatch(/never sold/);
  });
  it('skips recent sellers, snoozed items, protected batches and empty stock', () => {
    expect(removalEligibility({ ...base, lastSaleAt: d('2026-11-01') }, DEFAULT_REMOVAL_SETTINGS, asOf).eligible).toBe(false);
    expect(removalEligibility({ ...base, snoozedUntil: d('2026-12-20') }, DEFAULT_REMOVAL_SETTINGS, asOf).eligible).toBe(false);
    expect(removalEligibility({ ...base, hasProtectedBatch: true }, DEFAULT_REMOVAL_SETTINGS, asOf).eligible).toBe(false);
    expect(removalEligibility({ ...base, availableUnits: 0 }, DEFAULT_REMOVAL_SETTINGS, asOf).eligible).toBe(false);
  });
  it('respects a custom window and the protected-batch override', () => {
    const settings = { ...DEFAULT_REMOVAL_SETTINGS, noSaleWindowDays: 30, includeProtectedBatches: true };
    const r = removalEligibility({ ...base, lastSaleAt: d('2026-10-01'), hasProtectedBatch: true }, settings, asOf);
    expect(r.eligible).toBe(true);
    expect(r.daysWithoutSale).toBe(64);
  });
});
