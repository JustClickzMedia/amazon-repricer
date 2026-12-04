-- Security layer: membership helpers, row-level security, guard triggers,
-- append-only audit log and owner bootstrap. See docs/SECURITY-ARCHITECTURE.md.

-- ---------- Helpers (private schema, SECURITY DEFINER, fixed search_path) ----------
grant usage on schema private to authenticated;

create or replace function private.is_member(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.org_members m
    where m.org_id = p_org and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.has_role(p_org uuid, p_roles public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.org_members m
    where m.org_id = p_org and m.user_id = (select auth.uid()) and m.role = any (p_roles)
  );
$$;

revoke all on function private.is_member(uuid) from public, anon;
revoke all on function private.has_role(uuid, public.member_role[]) from public, anon;
grant execute on function private.is_member(uuid) to authenticated;
grant execute on function private.has_role(uuid, public.member_role[]) to authenticated;

-- ---------- updated_at ----------
create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['products', 'listings', 'inventory_batches', 'application_settings', 'lifecycle_rules', 'removal_candidates'] loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function private.touch_updated_at()', t, t);
  end loop;
end $$;

-- ---------- Audit log (append-only) ----------
create or replace function private.audit_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_org uuid;
  v_id text;
begin
  if tg_op = 'DELETE' then
    v_org := old.org_id; v_id := to_jsonb(old) ->> coalesce(nullif(tg_argv[0], ''), 'id');
  else
    v_org := new.org_id; v_id := to_jsonb(new) ->> coalesce(nullif(tg_argv[0], ''), 'id');
  end if;
  insert into public.audit_logs (org_id, actor_type, actor_user_id, action, entity, entity_id, before_data, after_data)
  values (
    v_org,
    case when v_uid is null then 'system'::public.actor_type else 'user'::public.actor_type end,
    v_uid,
    lower(tg_op),
    tg_table_name,
    v_id,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['listings', 'inventory_batches', 'lifecycle_rules', 'repricing_recommendations', 'price_change_history', 'removal_candidates', 'suppliers'] loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function private.audit_row()', t, t);
  end loop;
end $$;
create trigger application_settings_audit after insert or update or delete on public.application_settings
  for each row execute function private.audit_row('org_id');
create trigger org_members_audit after insert or update or delete on public.org_members
  for each row execute function private.audit_row('user_id');

create or replace function private.forbid_audit_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'audit_logs is append-only';
end;
$$;
create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row execute function private.forbid_audit_change();
revoke update, delete, truncate on public.audit_logs from public, anon, authenticated, service_role;

-- ---------- Guard: application settings ----------
-- Guardrail 7: switching to autonomous mode is an explicit owner action that is stamped here.
create or replace function private.guard_settings()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is not null then
    if new.operating_mode = 'autonomous' and old.operating_mode <> 'autonomous' then
      if not private.has_role(new.org_id, array['owner']::public.member_role[]) then
        raise exception 'only the owner can enable autonomous mode';
      end if;
      new.autonomous_authorized_at := now();
      new.autonomous_authorized_by := v_uid;
    elsif new.operating_mode <> 'autonomous' then
      new.autonomous_authorized_at := null;
      new.autonomous_authorized_by := null;
    else
      new.autonomous_authorized_at := old.autonomous_authorized_at;
      new.autonomous_authorized_by := old.autonomous_authorized_by;
    end if;
  end if;
  return new;
end;
$$;
create trigger application_settings_guard before update on public.application_settings
  for each row execute function private.guard_settings();

-- ---------- Guard: removal decisions (guardrail 16) ----------
-- Signed-in users may only move a pending candidate to approved or denied, change
-- the removal type, lower the quantity and add a deny reason. The decider and time
-- are stamped here, not trusted from the client. Submission states are server-only.
create or replace function private.guard_removal_decision()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_snooze integer;
begin
  if v_uid is null then
    return new; -- server jobs (service role) manage submitted/completed/failed
  end if;
  if old.status <> 'pending' then
    raise exception 'only pending removal suggestions can be decided';
  end if;
  if new.status not in ('pending', 'approved', 'denied') then
    raise exception 'status % can only be set by the server', new.status;
  end if;
  if (new.listing_id, new.org_id, new.available_units, new.days_without_sale, new.merchant_removal_order_id, new.amazon_feed_id)
     is distinct from (old.listing_id, old.org_id, old.available_units, old.days_without_sale, old.merchant_removal_order_id, old.amazon_feed_id) then
    raise exception 'these removal fields are read-only';
  end if;
  if new.status in ('approved', 'denied') then
    new.decided_by := v_uid;
    new.decided_at := now();
  else
    new.decided_by := null;
    new.decided_at := null;
  end if;
  if new.status = 'denied' then
    select s.removal_deny_snooze_days into v_snooze from public.application_settings s where s.org_id = new.org_id;
    new.snoozed_until := now() + make_interval(days => coalesce(v_snooze, 30));
  end if;
  return new;
end;
$$;
create trigger removal_candidates_guard before update on public.removal_candidates
  for each row execute function private.guard_removal_decision();

-- ---------- Owner bootstrap ----------
-- Only invited emails become members. Public sign-up must also be disabled in
-- Supabase Auth settings (see docs/SECURITY-ARCHITECTURE.md, open item H-1).
create table private.member_invites (
  org_id uuid not null references public.organizations(id) on delete cascade,
  email text not null check (email = lower(email)),
  role public.member_role not null,
  created_at timestamptz not null default now(),
  primary key (org_id, email)
);

create or replace function private.claim_invites()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.org_members (org_id, user_id, role)
  select i.org_id, new.id, i.role from private.member_invites i where i.email = lower(new.email)
  on conflict do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created_claim_invites after insert on auth.users
  for each row execute function private.claim_invites();

-- ---------- Row-level security ----------
do $$
declare t text;
begin
  foreach t in array array[
    'organizations', 'org_members', 'seller_accounts', 'suppliers', 'products', 'listings',
    'inventory_batches', 'inventory_snapshots', 'sales_daily', 'fee_estimates', 'pricing_snapshots',
    'application_settings', 'lifecycle_rules', 'repricing_recommendations', 'price_change_history',
    'removal_candidates', 'job_runs', 'audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

create policy organizations_read on public.organizations for select to authenticated
  using (private.is_member(id));
create policy org_members_read on public.org_members for select to authenticated
  using (private.is_member(org_id));

-- Every member can read every tenant table in their org.
do $$
declare t text;
begin
  foreach t in array array[
    'seller_accounts', 'suppliers', 'products', 'listings', 'inventory_batches', 'inventory_snapshots',
    'sales_daily', 'fee_estimates', 'pricing_snapshots', 'application_settings', 'lifecycle_rules',
    'repricing_recommendations', 'price_change_history', 'removal_candidates', 'job_runs', 'audit_logs'
  ] loop
    execute format('create policy %I on public.%I for select to authenticated using (private.is_member(org_id))', t || '_read', t);
  end loop;
end $$;

-- Owner/admin can edit owner-supplied data. Synced tables (snapshots, sales, fees,
-- pricing, price history, job runs) and the audit log are written only by the server.
do $$
declare t text;
begin
  foreach t in array array['suppliers', 'inventory_batches', 'lifecycle_rules'] loop
    execute format($f$create policy %I on public.%I for insert to authenticated
      with check (private.has_role(org_id, array['owner','admin']::public.member_role[]))$f$, t || '_insert', t);
    execute format($f$create policy %I on public.%I for update to authenticated
      using (private.has_role(org_id, array['owner','admin']::public.member_role[]))
      with check (private.has_role(org_id, array['owner','admin']::public.member_role[]))$f$, t || '_update', t);
    execute format($f$create policy %I on public.%I for delete to authenticated
      using (private.has_role(org_id, array['owner','admin']::public.member_role[]))$f$, t || '_delete', t);
  end loop;
  foreach t in array array['listings', 'application_settings', 'repricing_recommendations', 'removal_candidates'] loop
    execute format($f$create policy %I on public.%I for update to authenticated
      using (private.has_role(org_id, array['owner','admin']::public.member_role[]))
      with check (private.has_role(org_id, array['owner','admin']::public.member_role[]))$f$, t || '_update', t);
  end loop;
end $$;

-- Least privilege for the anon role: no table access at all.
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
