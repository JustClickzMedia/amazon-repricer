// Deterministic stand-in data for the accessibility scan. Shapes match the
// Supabase responses the web app reads; values mirror supabase/seed.sql.
const seed = [
  ['Practical Guide to Backyard Beekeeping (paperback)', null, 'Books', 'used_very_good', 1899, 350, 12, 2, 3, 1849, 9, true],
  ['Introduction to Organic Chemistry, 4th ed.', null, 'Books', 'used_good', 4295, 800, 25, 1, 9, 4199, 14, true],
  ['Small Business Tax Handbook 2025', null, 'Books', 'used_acceptable', 899, 250, 95, 4, 92, 749, 31, true],
  ['Beginner Woodworking Projects', null, 'Books', 'used_good', 1099, 250, 205, 3, null, 899, 17, true],
  ['Collected Short Stories, Vol. 2', null, 'Books', 'used_acceptable', 795, 200, 240, 5, 230, 650, 40, true],
  ['Nursing Pharmacology Review', null, 'Books', 'used_like_new', 3899, 600, 8, 1, null, 3799, 12, false],
  ['Bamboo Cutting Board Set (3 pc)', 'Simco', 'Kitchen', 'new', 2899, 2200, 45, 8, 6, 2799, 7, true],
  ['Holiday Ornament Set (24 pc)', 'Festiva', 'Seasonal', 'new', 1999, 900, 200, 10, null, 1499, 6, true],
  ['Ceramic Plant Pot 8 in', 'GreenNook', 'Garden', 'new', 1899, 1100, 260, 7, 250, 1399, 10, true],
  ['Wireless Earbuds Case Cover', 'Gadgetry', 'Electronics', 'new', 999, 450, 30, 12, 1, 949, 25, true],
];

const day = (offset) => new Date(Date.UTC(2026, 11, 4) - offset * 86_400_000).toISOString().slice(0, 10);

export const listings = [];
export const batches = [];
export const candidates = [];
export const feeRows = [];
export const market = [];
export const listingRows = [];

seed.forEach(([title, brand, category, condition, price, cost, age, units, since, featured, sellers, known], idx) => {
  const i = idx + 1;
  const id = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
  const fees = Math.ceil((price * 15) / 100) + (category === 'Books' ? 322 : 412);
  const profit = known ? price - fees - cost : null;
  const sku = `SIM-${String(i).padStart(4, '0')}`;
  listings.push({
    id, seller_sku: sku, asin: `SIM${String(i).padStart(7, '0')}`, title, brand, category, condition, fulfillment: 'FBA',
    price_cents: price, repricing_enabled: false, execution_mode: 'paused',
    needs_review_reason: known ? null : 'Missing verified acquisition cost',
    listing_age_days: age, last_sale_at: null, days_since_last_sale: since, available: units, reserved: 0, inbound: 0,
    featured_offer_price_cents: featured, lowest_price_cents: featured - 150, competitor_count: sellers, we_hold_featured_offer: false,
    total_fees_cents: fees, remaining_units: units, capital_tied_cents: known ? units * cost : 0,
    avg_landed_unit_cost_cents: cost, max_landed_unit_cost_cents: known ? cost : 0, all_costs_verified: known,
    oldest_batch_age_days: age, newest_batch_age_days: age, batch_count: 1,
    units_7d: 0, units_30d: since !== null && since < 30 ? 4 : 0, units_60d: 0, units_90d: 0,
    est_profit_cents: profit, est_roi_bps: known ? Math.trunc((profit * 10000) / cost) : null,
  });
  feeRows.push({ listing_id: id, at_price_cents: price, referral_fee_cents: Math.ceil((price * 15) / 100), fulfillment_fee_cents: category === 'Books' ? 322 : 412, other_fees_cents: 0, estimated_at: '2026-12-04T19:33:31Z' });
  market.push({ listing_id: id, captured_at: '2026-12-04T19:33:31Z', featured_offer_price_cents: featured, lowest_price_cents: featured - 150, we_hold_featured_offer: false });
  listingRows.push({ id, seller_sku: sku, price_cents: price, owner_min_price_cents: null, owner_max_price_cents: null, repricing_enabled: false, last_price_change_at: null });
  batches.push({
    id: `10000000-0000-4000-8000-${String(i).padStart(12, '0')}`, listing_id: id, source: 'simulated',
    acquired_on: day(age + 7), available_on: day(age), quantity_purchased: units + 2, quantity_remaining: units,
    landed_unit_cost_cents: known ? cost : 0, cost_verified: known, protection_expires_on: day(age - 90), notes: null,
    supplier: { name: category === 'Books' ? 'Library book sale' : 'Ross Dress for Less' },
    listing: { seller_sku: sku, product: { title } },
  });
  const without = since ?? age;
  if (without >= 180) {
    candidates.push({
      id: `20000000-0000-4000-8000-${String(i).padStart(12, '0')}`, listing_id: id, detected_at: '2026-12-04T19:33:31Z',
      days_without_sale: without, available_units: units, removal_type: 'dispose', quantity: units,
      est_dispose_fee_cents: units * 104, est_return_fee_cents: units * 178,
      est_clearance_recovery_cents: units * Math.max(Math.trunc((price * 60) / 100) - 450, 0),
      capital_tied_cents: units * cost, monthly_storage_cents: units * 35,
      reason: since !== null ? `No sale in ${without} days` : `Never sold in ${without} days since available`,
      status: 'pending', decided_at: null, deny_reason: null, snoozed_until: null,
    });
  }
});

export const settings = {
  org_id: 'org-a11y', operating_mode: 'monitoring', emergency_stop: false, protection_days: 90, max_loss_bps: 3000,
  max_cut_per_review_bps: 300, price_change_cooldown_minutes: 60, removal_no_sale_window_days: 180,
  removal_deny_snooze_days: 30, removal_include_protected: false, removal_default_type: 'dispose',
};

export const audit = Array.from({ length: 12 }, (_, n) => ({
  id: n + 1, actor_type: n % 3 ? 'system' : 'user', action: n % 2 ? 'update' : 'insert',
  entity: ['listings', 'inventory_batches', 'application_settings', 'removal_candidates'][n % 4],
  entity_id: `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`, reason: null, created_at: '2026-12-04T19:33:31Z',
}));
