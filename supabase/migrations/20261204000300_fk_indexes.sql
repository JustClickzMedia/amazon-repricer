-- Covering indexes for foreign keys flagged by the Supabase performance advisor.
create index application_settings_authorized_by_idx on public.application_settings(autonomous_authorized_by);
create index fee_estimates_org_idx on public.fee_estimates(org_id);
create index inventory_batches_supplier_idx on public.inventory_batches(supplier_id);
create index inventory_snapshots_org_idx on public.inventory_snapshots(org_id);
create index job_runs_org_idx on public.job_runs(org_id);
create index price_change_history_org_idx on public.price_change_history(org_id);
create index price_change_history_recommendation_idx on public.price_change_history(recommendation_id);
create index pricing_snapshots_org_idx on public.pricing_snapshots(org_id);
create index removal_candidates_decided_by_idx on public.removal_candidates(decided_by);
create index repricing_recommendations_decided_by_idx on public.repricing_recommendations(decided_by);
create index repricing_recommendations_listing_idx on public.repricing_recommendations(listing_id);
