import type { ListingEvaluation, ListingReason } from './inputs.js';

/**
 * Turns engine evaluations into changes to the repricing_recommendations table.
 * Only actionable results are stored: price changes (pending) and items the
 * engine cannot price until the owner fixes something (blocked). Holds and
 * switched-off listings are not stored. An open recommendation that is still
 * identical is left alone, so a run every 15 minutes does not churn rows or
 * the audit log.
 */

export type OpenStatus = 'pending' | 'blocked';

/** Reasons that need the owner to act; they become 'blocked' recommendations. */
export const BLOCKING_REASONS: readonly ListingReason[] = ['missing_cost', 'no_feasible_floor', 'no_fee_estimate', 'owner_max_below_floor'];

export interface OpenRecommendation {
  id: string;
  listing_id: string;
  status: OpenStatus;
  recommended_price_cents: number;
  reason: string;
}

export interface NewRecommendation {
  listing_id: string;
  status: OpenStatus;
  stage: string | null;
  current_price_cents: number | null;
  recommended_price_cents: number;
  floor_price_cents: number | null;
  ceiling_price_cents: number | null;
  estimated_profit_cents: number | null;
  estimated_roi_bps: number | null;
  reason: string;
  blocked_reason: string | null;
}

export interface RecommendationPlan {
  insert: NewRecommendation[];
  expire: string[];
  counts: { evaluated: number; change: number; hold: number; skip: number; blocked: number; unchanged: number };
}

function toNew(e: ListingEvaluation): NewRecommendation | null {
  const d = e.decision;
  const positive = (n: number | null) => (n !== null && n > 0 ? n : null);
  if (d.action === 'change' && d.newPriceCents !== null) {
    return {
      listing_id: e.listingId,
      status: 'pending',
      stage: d.stage,
      current_price_cents: positive(e.currentPriceCents),
      recommended_price_cents: d.newPriceCents,
      floor_price_cents: positive(d.floorCents),
      ceiling_price_cents: positive(d.ceilingCents),
      estimated_profit_cents: d.netProfitCents,
      estimated_roi_bps: d.roiBps,
      reason: e.reasons.join(','),
      blocked_reason: null,
    };
  }
  const blocking = e.reasons.find((r) => BLOCKING_REASONS.includes(r));
  if (blocking && e.currentPriceCents && e.currentPriceCents > 0) {
    return {
      listing_id: e.listingId,
      status: 'blocked',
      stage: d.stage,
      current_price_cents: e.currentPriceCents,
      recommended_price_cents: e.currentPriceCents,
      floor_price_cents: positive(d.floorCents),
      ceiling_price_cents: positive(d.ceilingCents),
      estimated_profit_cents: d.netProfitCents,
      estimated_roi_bps: d.roiBps,
      reason: e.reasons.join(','),
      blocked_reason: blocking,
    };
  }
  return null;
}

export function planRecommendations(evaluations: readonly ListingEvaluation[], open: readonly OpenRecommendation[]): RecommendationPlan {
  const openByListing = new Map<string, OpenRecommendation[]>();
  for (const o of open) openByListing.set(o.listing_id, [...(openByListing.get(o.listing_id) ?? []), o]);

  const plan: RecommendationPlan = {
    insert: [],
    expire: [],
    counts: { evaluated: evaluations.length, change: 0, hold: 0, skip: 0, blocked: 0, unchanged: 0 },
  };
  const seen = new Set<string>();
  for (const e of evaluations) {
    seen.add(e.listingId);
    plan.counts[e.decision.action] += 1;
    const next = toNew(e);
    if (next?.status === 'blocked') plan.counts.blocked += 1;
    const existing = openByListing.get(e.listingId) ?? [];
    const same = next
      ? existing.find((o) => o.status === next.status && o.recommended_price_cents === next.recommended_price_cents && o.reason === next.reason)
      : undefined;
    for (const o of existing) if (o !== same) plan.expire.push(o.id);
    if (same) plan.counts.unchanged += 1;
    else if (next) plan.insert.push(next);
  }
  // Open recommendations for listings that were not evaluated (deleted, no longer synced) expire too.
  for (const [listingId, recs] of openByListing) if (!seen.has(listingId)) plan.expire.push(...recs.map((r) => r.id));
  return plan;
}
