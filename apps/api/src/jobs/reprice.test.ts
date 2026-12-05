import { describe, expect, it } from 'vitest';
import type { NewRecommendation, OpenRecommendation } from '@repricer/core';
import { createApp } from '../app.js';
import { loadEnv } from '../env.js';
import { runRepriceJob, type OrgInputs, type RepriceStore } from './reprice.js';

const now = new Date('2026-12-05T15:00:00Z');
const fresh = '2026-12-05T14:50:00Z';
const SECRET = 'x'.repeat(40);

function inputs(over: Partial<OrgInputs> = {}): OrgInputs {
  return {
    settings: { emergency_stop: false, operating_mode: 'monitoring' },
    rules: [],
    listings: [
      { id: 'a', price_cents: 2000, owner_min_price_cents: null, owner_max_price_cents: null, repricing_enabled: true, last_price_change_at: null },
      { id: 'b', price_cents: 3000, owner_min_price_cents: null, owner_max_price_cents: null, repricing_enabled: true, last_price_change_at: null },
      { id: 'c', price_cents: 1500, owner_min_price_cents: null, owner_max_price_cents: null, repricing_enabled: false, last_price_change_at: null },
    ],
    batches: [
      { listing_id: 'a', quantity_remaining: 2, landed_unit_cost_cents: 500, cost_verified: true, available_on: '2026-11-25', acquired_on: '2026-11-20' },
      { listing_id: 'b', quantity_remaining: 1, landed_unit_cost_cents: 0, cost_verified: false, available_on: '2026-11-25', acquired_on: '2026-11-20' },
      { listing_id: 'c', quantity_remaining: 1, landed_unit_cost_cents: 400, cost_verified: true, available_on: '2026-11-25', acquired_on: '2026-11-20' },
    ],
    fees: ['a', 'b', 'c'].map((id) => ({ listing_id: id, at_price_cents: 2000, referral_fee_cents: 300, fulfillment_fee_cents: 322, other_fees_cents: 0, estimated_at: fresh })),
    market: ['a', 'b', 'c'].map((id) => ({ listing_id: id, captured_at: fresh, featured_offer_price_cents: 1900, lowest_price_cents: 1800, we_hold_featured_offer: false })),
    open: [],
    ...over,
  };
}

class MemoryStore implements RepriceStore {
  runs: Array<{ id: number; org: string; status: string; detail?: Record<string, unknown> }> = [];
  open: OpenRecommendation[] = [];
  inserted: NewRecommendation[] = [];
  expired: string[] = [];
  constructor(private data: OrgInputs, private busy = false) {}
  async listOrgIds() { return ['org-1']; }
  async failStaleRuns() {}
  async startRun(_job: string, org: string) {
    if (this.busy) return null;
    const id = this.runs.length + 1;
    this.runs.push({ id, org, status: 'running' });
    return id;
  }
  async finishRun(id: number, status: string, detail: Record<string, unknown>) {
    Object.assign(this.runs.find((r) => r.id === id)!, { status, detail });
  }
  async loadOrgInputs() { return { ...this.data, open: this.open }; }
  async applyPlan(_org: string, insert: NewRecommendation[], expire: string[]) {
    this.expired.push(...expire);
    this.open = this.open.filter((o) => !expire.includes(o.id));
    insert.forEach((r, i) => {
      this.inserted.push(r);
      this.open.push({ id: `r${this.inserted.length}-${i}`, listing_id: r.listing_id, status: r.status, recommended_price_cents: r.recommended_price_cents, reason: r.reason });
    });
  }
}

describe('reprice job', () => {
  it('records a pending change and a blocked missing-cost item; ignores switched-off listings', async () => {
    const store = new MemoryStore(inputs());
    const [r] = await runRepriceJob(store, now);
    expect(r!.status).toBe('succeeded');
    expect(store.inserted.map((x) => [x.listing_id, x.status, x.recommended_price_cents])).toEqual([
      ['a', 'pending', 1900],
      ['b', 'blocked', 3000],
    ]);
    expect(store.inserted[1]!.blocked_reason).toBe('missing_cost');
    expect(store.runs[0]!.status).toBe('succeeded');
    expect(store.runs[0]!.detail).toMatchObject({ mode: 'monitoring', amazon_writes: 0, inserted: 2 });
  });

  it('does not churn: a second identical run inserts and expires nothing', async () => {
    const store = new MemoryStore(inputs());
    await runRepriceJob(store, now);
    await runRepriceJob(store, now);
    expect(store.inserted).toHaveLength(2);
    expect(store.expired).toHaveLength(0);
    expect(store.runs[1]!.detail).toMatchObject({ unchanged: 2, inserted: 0, expired: 0 });
  });

  it('replaces a recommendation when the market moves', async () => {
    const store = new MemoryStore(inputs());
    await runRepriceJob(store, now);
    (store as unknown as { data: OrgInputs }).data.market[0] = { ...inputs().market[0]!, featured_offer_price_cents: 1950 };
    await runRepriceJob(store, now);
    expect(store.expired).toHaveLength(1);
    expect(store.inserted.at(-1)).toMatchObject({ listing_id: 'a', recommended_price_cents: 1950 });
  });

  it('emergency stop: records nothing and expires open recommendations', async () => {
    const store = new MemoryStore(inputs());
    await runRepriceJob(store, now);
    (store as unknown as { data: OrgInputs }).data.settings = { emergency_stop: true, operating_mode: 'monitoring' };
    await runRepriceJob(store, now);
    expect(store.inserted).toHaveLength(2);
    expect(store.expired).toHaveLength(2);
  });

  it('treats a missing settings row as stopped', async () => {
    const store = new MemoryStore(inputs({ settings: null }));
    await runRepriceJob(store, now);
    expect(store.inserted).toHaveLength(0);
  });

  it('skips an organization whose previous run is still going', async () => {
    const store = new MemoryStore(inputs(), true);
    const [r] = await runRepriceJob(store, now);
    expect(r!.status).toBe('skipped');
  });

  it('does not cut on stale market data', async () => {
    const stale = inputs().market.map((m) => ({ ...m, captured_at: '2026-12-04T10:00:00Z' }));
    const store = new MemoryStore(inputs({ market: stale }));
    await runRepriceJob(store, now);
    expect(store.inserted.map((x) => x.listing_id)).toEqual(['b']);
  });
});

describe('POST /jobs/reprice', () => {
  const env = loadEnv({ NODE_ENV: 'test', CRON_SECRET: SECRET });

  it('refuses without the secret configured', async () => {
    const res = await createApp(loadEnv({ NODE_ENV: 'test' })).request('/jobs/reprice', { method: 'POST' });
    expect(res.status).toBe(503);
  });

  it('refuses a missing or wrong token', async () => {
    const app = createApp(env, { repriceStore: new MemoryStore(inputs()) });
    expect((await app.request('/jobs/reprice', { method: 'POST' })).status).toBe(401);
    const wrong = await app.request('/jobs/reprice', { method: 'POST', headers: { Authorization: `Bearer ${'y'.repeat(40)}` } });
    expect(wrong.status).toBe(401);
  });

  it('runs with the right token and returns counts only', async () => {
    const app = createApp(env, { repriceStore: new MemoryStore(inputs()) });
    const res = await app.request('/jobs/reprice', { method: 'POST', headers: { Authorization: `Bearer ${SECRET}` } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; orgs: Array<Record<string, unknown>> };
    expect(body.ok).toBe(true);
    expect(body.orgs[0]).not.toHaveProperty('orgId');
    expect(JSON.stringify(body)).not.toContain('listing');
  });

  it('is not reachable with GET', async () => {
    const app = createApp(env, { repriceStore: new MemoryStore(inputs()) });
    const res = await app.request('/jobs/reprice', { headers: { Authorization: `Bearer ${SECRET}` } });
    expect(res.status).toBe(404);
  });
});
