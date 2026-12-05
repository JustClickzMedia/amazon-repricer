-- RLS regression suite. Run after every migration (docs/SECURITY-ARCHITECTURE.md, standing practice).
-- It creates throwaway users inside a transaction, checks every role against the
-- guarded tables, then raises an exception so NOTHING is committed.
-- Run with the Supabase SQL editor, `psql`, or the MCP execute_sql tool, against a
-- database that has the simulated seed (supabase/seed.sql) loaded.
--
-- Expected output (the error message IS the report):
--   RLS_SUITE PASS  ... every check listed
-- Any "FAIL" means a policy regressed.

do $$
declare
  v_owner uuid := gen_random_uuid();
  v_outsider uuid := gen_random_uuid();
  v_org uuid;
  v_cand uuid;
  v_res jsonb;
  v_batch uuid;
  n int;
  ok boolean;
  fails text := '';
  passes text := '';
begin
  select id into v_org from public.organizations where name = 'Elliottz LLC (simulated)';
  if v_org is null then raise exception 'load supabase/seed.sql first'; end if;

  insert into private.member_invites (org_id, email, role) values (v_org, 'rls-test-owner@example.test', 'owner');
  insert into auth.users (id, email, aud, role) values (v_owner, 'rls-test-owner@example.test', 'authenticated', 'authenticated');
  insert into auth.users (id, email, aud, role) values (v_outsider, 'rls-test-outsider@example.test', 'authenticated', 'authenticated');

  select count(*) = 1 into ok from public.org_members where user_id = v_owner and role = 'owner';
  if ok then passes := passes || 'invite_claimed '; else fails := fails || 'invite_claimed '; end if;
  select id into v_cand from public.removal_candidates where org_id = v_org and status = 'pending' limit 1;

  -- Outsider: authenticated but not a member.
  perform set_config('request.jwt.claims', json_build_object('sub', v_outsider, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.listings;
  if n = 0 then passes := passes || 'outsider_no_listings '; else fails := fails || 'outsider_no_listings '; end if;
  select count(*) into n from public.audit_logs;
  if n = 0 then passes := passes || 'outsider_no_audit '; else fails := fails || 'outsider_no_audit '; end if;
  update public.removal_candidates set status = 'approved' where id = v_cand;
  get diagnostics n = row_count;
  if n = 0 then passes := passes || 'outsider_cannot_approve '; else fails := fails || 'outsider_cannot_approve '; end if;
  begin
    perform public.import_cost_batches(v_org, 'x.csv', '[{"sku":"SIM-0001","quantity":1,"purchase_total_cents":100}]'::jsonb);
    fails := fails || 'outsider_cannot_import ';
  exception when others then passes := passes || 'outsider_cannot_import ';
  end;
  execute 'reset role';

  -- Owner.
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) > 0 into ok from public.listings;
  if ok then passes := passes || 'owner_reads_listings '; else fails := fails || 'owner_reads_listings '; end if;
  begin
    update public.removal_candidates set status = 'submitted' where id = v_cand;
    fails := fails || 'owner_cannot_set_submitted ';
  exception when others then passes := passes || 'owner_cannot_set_submitted ';
  end;
  update public.removal_candidates set status = 'approved', removal_type = 'return_to_owner' where id = v_cand;
  select decided_by = v_owner and decided_at is not null into ok from public.removal_candidates where id = v_cand;
  if ok then passes := passes || 'approval_stamped '; else fails := fails || 'approval_stamped '; end if;
  begin
    update public.removal_candidates set status = 'denied' where id = v_cand;
    fails := fails || 'decision_is_final ';
  exception when others then passes := passes || 'decision_is_final ';
  end;
  begin
    delete from public.audit_logs where org_id = v_org;
    fails := fails || 'audit_append_only ';
  exception when others then passes := passes || 'audit_append_only ';
  end;
  begin
    insert into public.sales_daily (org_id, listing_id, sale_date, units, revenue_cents)
      select org_id, id, current_date + 1, 1, 100 from public.listings limit 1;
    fails := fails || 'synced_tables_server_only ';
  exception when others then passes := passes || 'synced_tables_server_only ';
  end;
  begin
    insert into public.repricing_recommendations (org_id, listing_id, recommended_price_cents, reason)
      select org_id, id, 999, 'test' from public.listings limit 1;
    fails := fails || 'recommendations_server_only ';
  exception when others then passes := passes || 'recommendations_server_only ';
  end;
  begin
    perform private.trigger_reprice_job();
    fails := fails || 'cron_trigger_not_callable ';
  exception when others then passes := passes || 'cron_trigger_not_callable ';
  end;
  -- Cost import: fills the unknown-cost batch (SIM-0010) and adds a new batch (SIM-0001).
  v_res := public.import_cost_batches(v_org, 'costs.csv',
    '[{"sku":"SIM-0010","quantity":2,"purchase_total_cents":1500,"shipping_cents":101,"supplier":"Test Supplier"},
      {"sku":"SIM-0001","quantity":3,"remaining":2,"purchase_total_cents":1000,"purchase_date":"2026-11-30"}]'::jsonb);
  if (v_res->>'inserted')::int = 1 and (v_res->>'filled')::int = 1 then passes := passes || 'import_fill_and_insert ';
  else fails := fails || 'import_fill_and_insert '; end if;
  select bool_and(b.cost_verified and b.landed_unit_cost_cents = 801) into ok
    from public.inventory_batches b join public.listings l on l.id = b.listing_id
    where l.seller_sku = 'SIM-0010' and b.import_id = (v_res->>'import_id')::uuid;
  if ok then passes := passes || 'import_landed_cost_server_side '; else fails := fails || 'import_landed_cost_server_side '; end if;
  begin
    perform public.import_cost_batches(v_org, 'bad.csv',
      '[{"sku":"SIM-0002","quantity":1,"purchase_total_cents":500},{"sku":"NOPE-404","quantity":1,"purchase_total_cents":500}]'::jsonb);
    fails := fails || 'import_all_or_nothing ';
  exception when others then
    select count(*) = 0 into ok from public.inventory_batches b join public.listings l on l.id = b.listing_id
      where l.seller_sku = 'SIM-0002' and b.purchase_total_cents = 500;
    if ok then passes := passes || 'import_all_or_nothing '; else fails := fails || 'import_all_or_nothing '; end if;
  end;
  insert into public.inventory_batches (org_id, listing_id, acquired_on, quantity_purchased, quantity_remaining, purchase_total_cents, landed_unit_cost_cents)
    select org_id, id, current_date, 4, 4, 1000, 1 from public.listings where seller_sku = 'SIM-0003' returning id into v_batch;
  select landed_unit_cost_cents = 250 into ok from public.inventory_batches where id = v_batch;
  if ok then passes := passes || 'landed_cost_not_client_set '; else fails := fails || 'landed_cost_not_client_set '; end if;
  v_res := public.undo_cost_import((v_res->>'import_id')::uuid);
  select count(*) = 0 into ok from public.inventory_batches b join public.listings l on l.id = b.listing_id
    where l.seller_sku = 'SIM-0010' and b.cost_verified;
  if (v_res->>'deleted')::int = 1 and (v_res->>'reset')::int = 1 and ok then passes := passes || 'import_undo ';
  else fails := fails || 'import_undo '; end if;
  update public.application_settings set operating_mode = 'autonomous' where org_id = v_org;
  select autonomous_authorized_by = v_owner and autonomous_authorized_at is not null into ok
    from public.application_settings where org_id = v_org;
  if ok then passes := passes || 'autonomous_stamped '; else fails := fails || 'autonomous_stamped '; end if;
  execute 'reset role';

  -- Anonymous.
  execute 'set local role anon';
  begin
    select count(*) into n from public.listings;
    fails := fails || 'anon_denied ';
  exception when others then passes := passes || 'anon_denied ';
  end;
  execute 'reset role';

  -- Server (service role) path used by the scheduled job: insert, de-duplicate, expire.
  insert into public.repricing_recommendations (org_id, listing_id, status, recommended_price_cents, current_price_cents, reason, origin)
    select org_id, id, 'pending', 1899, price_cents, 'match_featured_offer', 'system' from public.listings where org_id = v_org limit 1;
  insert into public.repricing_recommendations (org_id, listing_id, status, recommended_price_cents, current_price_cents, reason, blocked_reason, origin)
    select org_id, id, 'blocked', price_cents, price_cents, 'missing_cost', 'missing_cost', 'system' from public.listings where org_id = v_org limit 1;
  update public.repricing_recommendations set status = 'expired' where org_id = v_org and origin = 'system' and status in ('pending', 'blocked');
  get diagnostics n = row_count;
  if n = 2 then passes := passes || 'job_write_pattern '; else fails := fails || 'job_write_pattern '; end if;
  insert into public.job_runs (job_name, org_id) values ('reprice', v_org);
  begin
    insert into public.job_runs (job_name, org_id) values ('reprice', v_org);
    fails := fails || 'job_no_overlap ';
  exception when unique_violation then passes := passes || 'job_no_overlap ';
  end;
  select private.trigger_reprice_job() is null into ok;
  if ok then passes := passes || 'cron_noop_until_configured '; else fails := fails || 'cron_noop_until_configured '; end if;
  select count(*) = 1 into ok from cron.job where jobname = 'reprice-every-15-min' and schedule = '*/15 * * * *';
  if ok then passes := passes || 'cron_scheduled '; else fails := fails || 'cron_scheduled '; end if;

  if fails = '' then
    raise exception 'RLS_SUITE PASS (rolled back): %', passes;
  else
    raise exception 'RLS_SUITE FAIL: % | passed: %', fails, passes;
  end if;
end $$;
