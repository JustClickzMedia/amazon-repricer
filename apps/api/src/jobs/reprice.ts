import {
  evaluateListing,
  planRecommendations,
  settingsFrom,
  type BatchRow,
  type FeeEstimateRow,
  type LifecycleRuleRow,
  type ListingPricingRow,
  type NewRecommendation,
  type OpenRecommendation,
  type PricingSnapshotRow,
  type RecommendationPlan,
  type SettingsRow,
} from '@repricer/core';

/**
 * Scheduled repricing job (D-017). For each organization it runs the
 * deterministic engine on stored data and records recommendations. It never
 * calls Amazon: executing approved or autonomous changes is Phase 4 and also
 * needs SPAPI_LIVE_WRITES_ENABLED plus the owner's authorization.
 */

export interface OrgInputs {
  settings: SettingsRow | null;
  rules: LifecycleRuleRow[];
  listings: ListingPricingRow[];
  batches: BatchRow[];
  fees: FeeEstimateRow[];
  market: PricingSnapshotRow[];
  open: OpenRecommendation[];
}

/** Storage the job needs. Implemented with Supabase in production and in memory in tests. */
export interface RepriceStore {
  listOrgIds(): Promise<string[]>;
  /** Marks runs of this job stuck in 'running' for longer than maxAgeMinutes as failed. */
  failStaleRuns(jobName: string, maxAgeMinutes: number): Promise<void>;
  /** Starts a run; returns null if one is already running for this org (unique index). */
  startRun(jobName: string, orgId: string): Promise<number | null>;
  finishRun(runId: number, status: 'succeeded' | 'failed' | 'skipped', detail: Record<string, unknown>): Promise<void>;
  loadOrgInputs(orgId: string): Promise<OrgInputs>;
  applyPlan(orgId: string, insert: NewRecommendation[], expire: string[]): Promise<void>;
}

export const REPRICE_JOB = 'reprice';

export interface OrgResult {
  orgId: string;
  status: 'succeeded' | 'failed' | 'skipped';
  mode?: string;
  counts?: RecommendationPlan['counts'] & { inserted: number; expired: number };
  note?: string;
}

/** Newest row per listing (input sorted newest first is not assumed). */
function latest<T extends { listing_id: string }>(rows: readonly T[], at: (r: T) => string): Map<string, T> {
  const m = new Map<string, T>();
  for (const r of rows) {
    const cur = m.get(r.listing_id);
    if (!cur || at(r) > at(cur)) m.set(r.listing_id, r);
  }
  return m;
}

export function planForOrg(inputs: OrgInputs, now: Date): RecommendationPlan {
  const settings = settingsFrom(inputs.settings, inputs.rules);
  const fees = latest(inputs.fees, (r) => r.estimated_at);
  const market = latest(inputs.market, (r) => r.captured_at);
  const batchesBy = new Map<string, BatchRow[]>();
  for (const b of inputs.batches) batchesBy.set(b.listing_id, [...(batchesBy.get(b.listing_id) ?? []), b]);
  const emergencyStop = inputs.settings?.emergency_stop ?? true; // no settings row: treat as stopped
  const evaluations = inputs.listings.map((l) =>
    evaluateListing(l, batchesBy.get(l.id) ?? [], fees.get(l.id), market.get(l.id), { settings, emergencyStop, asOf: now }),
  );
  return planRecommendations(evaluations, inputs.open);
}

export async function runRepriceJob(store: RepriceStore, now: Date = new Date()): Promise<OrgResult[]> {
  await store.failStaleRuns(REPRICE_JOB, 30);
  const results: OrgResult[] = [];
  for (const orgId of await store.listOrgIds()) {
    const runId = await store.startRun(REPRICE_JOB, orgId);
    if (runId === null) {
      results.push({ orgId, status: 'skipped', note: 'already running' });
      continue;
    }
    try {
      const inputs = await store.loadOrgInputs(orgId);
      const mode = inputs.settings?.operating_mode ?? 'monitoring';
      const plan = planForOrg(inputs, now);
      await store.applyPlan(orgId, plan.insert, plan.expire);
      const counts = { ...plan.counts, inserted: plan.insert.length, expired: plan.expire.length };
      const emergencyStop = inputs.settings?.emergency_stop ?? true;
      await store.finishRun(runId, 'succeeded', { mode, emergency_stop: emergencyStop, ...counts, amazon_writes: 0 });
      results.push({ orgId, status: 'succeeded', mode, counts });
    } catch (err) {
      // Log the message only; never row data or secrets.
      const message = err instanceof Error ? err.message : 'unknown error';
      console.error('reprice job failed', { orgId, message });
      await store.finishRun(runId, 'failed', { error: message.slice(0, 500) }).catch(() => undefined);
      results.push({ orgId, status: 'failed' });
    }
  }
  return results;
}
