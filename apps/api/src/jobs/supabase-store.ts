import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { NewRecommendation } from '@repricer/core';
import type { OrgInputs, RepriceStore } from './reprice.js';

/**
 * Supabase implementation of the job store. Uses the server-only secret key
 * (bypasses RLS), so every query filters by org_id explicitly. Justified use
 * of the secret key: background jobs act for every organization without a
 * signed-in user (security doc, Secrets).
 */
export function createSupabaseStore(url: string, secretKey: string): RepriceStore {
  const db: SupabaseClient = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const check = <T>(label: string, r: { data: T | null; error: { message: string; code?: string } | null }): T => {
    if (r.error) throw new Error(`${label}: ${r.error.message}`);
    return (r.data ?? []) as T;
  };

  return {
    async listOrgIds() {
      const rows = check<{ org_id: string }[]>('list organizations', await db.from('application_settings').select('org_id'));
      return rows.map((r) => r.org_id);
    },

    async failStaleRuns(jobName, maxAgeMinutes) {
      const cutoff = new Date(Date.now() - maxAgeMinutes * 60_000).toISOString();
      check('fail stale runs', await db.from('job_runs')
        .update({ status: 'failed', finished_at: new Date().toISOString(), detail: { error: 'timed out' } })
        .eq('job_name', jobName).eq('status', 'running').lt('started_at', cutoff));
    },

    async startRun(jobName, orgId) {
      const r = await db.from('job_runs').insert({ job_name: jobName, org_id: orgId, status: 'running' }).select('id').single();
      if (r.error) {
        if (r.error.code === '23505') return null; // unique index: a run is already in progress
        throw new Error(`start run: ${r.error.message}`);
      }
      return (r.data as { id: number }).id;
    },

    async finishRun(runId, status, detail) {
      check('finish run', await db.from('job_runs').update({ status, finished_at: new Date().toISOString(), detail }).eq('id', runId));
    },

    async loadOrgInputs(orgId): Promise<OrgInputs> {
      const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
      const [settings, rules, listings, batches, fees, market, open] = await Promise.all([
        db.from('application_settings')
          .select('emergency_stop, operating_mode, protection_days, max_loss_bps, max_cut_per_review_bps, price_change_cooldown_minutes, safety_buffer_bps')
          .eq('org_id', orgId).maybeSingle(),
        db.from('lifecycle_rules').select('stage, scope, min_age_days, max_age_days, min_roi_bps').eq('org_id', orgId).eq('scope', 'global'),
        db.from('listings')
          .select('id, price_cents, owner_min_price_cents, owner_max_price_cents, repricing_enabled, last_price_change_at')
          .eq('org_id', orgId),
        db.from('inventory_batches')
          .select('listing_id, quantity_remaining, landed_unit_cost_cents, cost_verified, available_on, acquired_on')
          .eq('org_id', orgId).gt('quantity_remaining', 0),
        db.from('fee_estimates')
          .select('listing_id, at_price_cents, referral_fee_cents, fulfillment_fee_cents, other_fees_cents, estimated_at')
          .eq('org_id', orgId).gte('estimated_at', since),
        db.from('pricing_snapshots')
          .select('listing_id, captured_at, featured_offer_price_cents, lowest_price_cents, we_hold_featured_offer')
          .eq('org_id', orgId).gte('captured_at', since),
        db.from('repricing_recommendations')
          .select('id, listing_id, status, recommended_price_cents, reason')
          .eq('org_id', orgId).eq('origin', 'system').in('status', ['pending', 'blocked']),
      ]);
      if (settings.error) throw new Error(`load settings: ${settings.error.message}`);
      return {
        settings: settings.data as OrgInputs['settings'],
        rules: check('load lifecycle rules', rules),
        listings: check('load listings', listings),
        batches: check('load batches', batches),
        fees: check('load fee estimates', fees),
        market: check('load market prices', market),
        open: check('load open recommendations', open),
      };
    },

    async applyPlan(orgId, insert: NewRecommendation[], expire: string[]) {
      if (expire.length) {
        check('expire recommendations', await db.from('repricing_recommendations')
          .update({ status: 'expired' }).eq('org_id', orgId).in('id', expire).in('status', ['pending', 'blocked']));
      }
      if (insert.length) {
        check('insert recommendations', await db.from('repricing_recommendations')
          .insert(insert.map((r) => ({ ...r, org_id: orgId, origin: 'system' }))));
      }
    },
  };
}
