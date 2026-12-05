import { DEFAULT_LIFECYCLE_RULES, DEFAULT_PRICING_SETTINGS } from '@repricer/core';
import { feeModelFrom, lifecycleFrom, previewListing, settingsFrom } from './pricing-preview';

const listing = { id: 'l1', price_cents: 2000, owner_min_price_cents: null, owner_max_price_cents: null, repricing_enabled: false, last_price_change_at: null };
const fee = { listing_id: 'l1', at_price_cents: 2000, referral_fee_cents: 300, fulfillment_fee_cents: 322, other_fees_cents: 0, estimated_at: '2026-12-04T00:00:00Z' };
const market = { listing_id: 'l1', captured_at: '2026-12-04T12:00:00Z', featured_offer_price_cents: 1900, lowest_price_cents: 1800, we_hold_featured_offer: false };
const batch = { listing_id: 'l1', quantity_remaining: 2, landed_unit_cost_cents: 500, cost_verified: true, available_on: '2026-11-20', acquired_on: '2026-11-13' };
const now = new Date('2026-12-05T12:00:00Z');

describe('pricing preview mapping', () => {
  it('derives a flat referral rate and fixed fees from the fee estimate', () => {
    const m = feeModelFrom(fee);
    expect(m.referralTiers[0].rateBps).toBe(1500);
    expect(m.fixedFeesCents).toBe(322);
  });

  it('falls back to default lifecycle rules when stored rules are missing or invalid', () => {
    expect(lifecycleFrom([])).toBe(DEFAULT_LIFECYCLE_RULES);
    expect(lifecycleFrom([{ stage: 'maximum_profitability', scope: 'global', min_age_days: 5, max_age_days: null, min_roi_bps: 0 }])).toBe(DEFAULT_LIFECYCLE_RULES);
  });

  it('maps account settings onto engine settings', () => {
    const s = settingsFrom({ protection_days: 60, max_loss_bps: 2000, max_cut_per_review_bps: 500, price_change_cooldown_minutes: 30 } as never, []);
    expect(s.protectionDays).toBe(60);
    expect(s.maxLossBps).toBe(2000);
    expect(s.maxClearanceCutBps).toBe(500);
    expect(s.cooldownMinutes).toBe(30);
    expect(s.maxStepBps).toBe(DEFAULT_PRICING_SETTINGS.maxStepBps);
  });

  it('runs the engine as of the market snapshot and reports the real repricing switch', () => {
    const r = previewListing(listing, [batch], fee, market, DEFAULT_PRICING_SETTINGS, false, now);
    expect(r.repricingEnabled).toBe(false);
    expect(r.decision.action).toBe('change');
    expect(r.decision.newPriceCents).toBe(1900);
  });

  it('skips without a fee estimate or when the emergency stop is on', () => {
    expect(previewListing(listing, [batch], undefined, market, DEFAULT_PRICING_SETTINGS, false, now).reasons).toEqual(['no_fee_estimate']);
    expect(previewListing(listing, [batch], fee, market, DEFAULT_PRICING_SETTINGS, true, now).reasons).toEqual(['emergency_stop']);
  });
});
