import {
  evaluateListing,
  type BatchRow,
  type FeeEstimateRow,
  type ListingEvaluation,
  type ListingPricingRow,
  type ListingReason,
  type PricingSettings,
  type PricingSnapshotRow,
} from '@repricer/core';

/**
 * Web preview of the pricing engine. The mapping from rows to engine inputs
 * lives in @repricer/core (shared with the scheduled job); this file only adds
 * the preview's choices and the plain-English reason text.
 */
export { feeModelFrom, lifecycleFrom, settingsFrom } from '@repricer/core';
export type PreviewBatch = BatchRow;
export type PreviewReason = ListingReason;

export interface PreviewResult extends ListingEvaluation {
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

/**
 * Evaluates a listing as of its latest market snapshot (the moment the job
 * would run it) and as if repricing were on; the row shows the real switch.
 */
export function previewListing(
  listing: ListingPricingRow,
  batches: readonly BatchRow[],
  fee: FeeEstimateRow | undefined,
  market: PricingSnapshotRow | undefined,
  settings: PricingSettings,
  emergencyStop: boolean,
  now: Date,
): PreviewResult {
  const asOf = market ? new Date(market.captured_at) : now;
  const r = evaluateListing(listing, batches, fee, market, { settings, emergencyStop, asOf, assumeRepricingEnabled: true });
  return { ...r, marketAt: market?.captured_at ?? null };
}
