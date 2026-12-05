-- Phase 2: cost import (CSV). Security M-2.
-- * Landed cost per unit is computed by the database on every insert/update,
--   so a client can never store a cost that does not match its parts.
-- * Imports run in one transaction through public.import_cost_batches
--   (SECURITY INVOKER: RLS still applies, and the function re-checks the role).
-- * Every import is recorded and can be undone with public.undo_cost_import.

-- ---------- Import log ----------
create table public.cost_imports (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  file_name text not null check (length(file_name) between 1 and 200),
  inserted_count integer not null default 0 check (inserted_count >= 0),
  filled_count integer not null default 0 check (filled_count >= 0),
  -- Batches that existed with an unknown cost and were filled by this import (reset on undo).
  filled_batch_ids uuid[] not null default '{}',
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  undone_at timestamptz,
  undone_by uuid references auth.users(id)
);
create index cost_imports_org_idx on public.cost_imports(org_id, created_at desc);
create index cost_imports_created_by_idx on public.cost_imports(created_by);
create index cost_imports_undone_by_idx on public.cost_imports(undone_by);

alter table public.cost_imports enable row level security;
create policy cost_imports_read on public.cost_imports for select to authenticated using (private.is_member(org_id));
create policy cost_imports_insert on public.cost_imports for insert to authenticated
  with check (private.has_role(org_id, array['owner','admin']::public.member_role[]));
create policy cost_imports_update on public.cost_imports for update to authenticated
  using (private.has_role(org_id, array['owner','admin']::public.member_role[]))
  with check (private.has_role(org_id, array['owner','admin']::public.member_role[]));
create trigger cost_imports_audit after insert or update or delete on public.cost_imports
  for each row execute function private.audit_row();

alter table public.inventory_batches add column import_id uuid references public.cost_imports(id) on delete set null;
create index inventory_batches_import_idx on public.inventory_batches(import_id);

-- ---------- Landed cost is always computed server-side ----------
create or replace function private.compute_batch_costs()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_total bigint;
  v_protection integer;
begin
  v_total := new.purchase_total_cents + new.sales_tax_cents + new.shipping_cents + new.prep_cents
           + new.labeling_cents + new.inbound_freight_cents + new.other_cents - new.discounts_cents;
  if v_total < 0 then
    raise exception 'discounts exceed the total cost' using errcode = '22023';
  end if;
  -- Same rule as packages/core landedCost: divide and round UP to the cent.
  new.landed_unit_cost_cents := (v_total + new.quantity_purchased - 1) / new.quantity_purchased;
  if new.protection_expires_on is null then
    select coalesce(protection_days, 90) into v_protection from public.application_settings where org_id = new.org_id;
    new.protection_expires_on := coalesce(new.available_on, new.acquired_on) + coalesce(v_protection, 90);
  end if;
  return new;
end;
$$;

create trigger inventory_batches_compute_costs
  before insert or update of purchase_total_cents, sales_tax_cents, shipping_cents, prep_cents, labeling_cents,
    inbound_freight_cents, other_cents, discounts_cents, quantity_purchased, landed_unit_cost_cents
  on public.inventory_batches
  for each row execute function private.compute_batch_costs();

-- ---------- Import (all rows or none) ----------
-- p_rows: [{ sku, quantity, remaining, purchase_total_cents, sales_tax_cents, shipping_cents, prep_cents,
--            labeling_cents, inbound_freight_cents, other_cents, discounts_cents, purchase_date, supplier, notes }]
create or replace function public.import_cost_batches(p_org_id uuid, p_file_name text, p_rows jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_import uuid;
  v_row jsonb;
  v_listing uuid;
  v_count integer;
  v_supplier uuid;
  v_placeholder uuid;
  v_qty integer;
  v_remaining integer;
  v_date date;
  v_inserted integer := 0;
  v_filled uuid[] := '{}';
begin
  if not private.has_role(p_org_id, array['owner','admin']::public.member_role[]) then
    raise exception 'only an owner or admin can import costs' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'no rows to import' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'more than 5000 rows' using errcode = '22023';
  end if;

  insert into public.cost_imports (org_id, file_name) values (p_org_id, left(coalesce(nullif(trim(p_file_name), ''), 'import.csv'), 200))
    returning id into v_import;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    select count(*), min(id::text)::uuid into v_count, v_listing
      from public.listings where org_id = p_org_id and seller_sku = v_row->>'sku';
    if v_count = 0 then
      raise exception 'unknown SKU: %', left(v_row->>'sku', 40) using errcode = '22023';
    elsif v_count > 1 then
      raise exception 'SKU % exists on more than one seller account', left(v_row->>'sku', 40) using errcode = '22023';
    end if;

    v_qty := (v_row->>'quantity')::integer;
    v_remaining := coalesce((v_row->>'remaining')::integer, v_qty);
    v_date := coalesce((v_row->>'purchase_date')::date, current_date);
    if v_qty <= 0 or v_remaining < 0 or v_remaining > v_qty then
      raise exception 'SKU %: invalid quantities', left(v_row->>'sku', 40) using errcode = '22023';
    end if;
    if v_date > current_date then
      raise exception 'SKU %: purchase date is in the future', left(v_row->>'sku', 40) using errcode = '22023';
    end if;
    if coalesce((v_row->>'purchase_total_cents')::bigint, 0) <= 0 then
      raise exception 'SKU %: cost must be above zero', left(v_row->>'sku', 40) using errcode = '22023';
    end if;

    v_supplier := null;
    if nullif(trim(v_row->>'supplier'), '') is not null then
      insert into public.suppliers (org_id, name) values (p_org_id, left(trim(v_row->>'supplier'), 200))
        on conflict (org_id, name) do nothing;
      select id into v_supplier from public.suppliers where org_id = p_org_id and name = left(trim(v_row->>'supplier'), 200);
    end if;

    -- A batch already on hand with an unknown cost is filled instead of adding a second batch.
    select id into v_placeholder from public.inventory_batches
      where listing_id = v_listing and org_id = p_org_id and not cost_verified and purchase_total_cents = 0
        and quantity_remaining > 0 and not (id = any(v_filled))
      order by acquired_on limit 1;

    if v_placeholder is not null then
      if exists (select 1 from public.inventory_batches where id = v_placeholder and quantity_remaining > v_qty) then
        raise exception 'SKU %: % in stock but the file says % bought; fix the quantity', left(v_row->>'sku', 40),
          (select quantity_remaining from public.inventory_batches where id = v_placeholder), v_qty using errcode = '22023';
      end if;
      update public.inventory_batches set
        source = 'csv', import_id = v_import, supplier_id = coalesce(v_supplier, supplier_id),
        acquired_on = v_date,
        quantity_purchased = v_qty,
        purchase_total_cents = (v_row->>'purchase_total_cents')::bigint,
        sales_tax_cents = coalesce((v_row->>'sales_tax_cents')::bigint, 0),
        shipping_cents = coalesce((v_row->>'shipping_cents')::bigint, 0),
        prep_cents = coalesce((v_row->>'prep_cents')::bigint, 0),
        labeling_cents = coalesce((v_row->>'labeling_cents')::bigint, 0),
        inbound_freight_cents = coalesce((v_row->>'inbound_freight_cents')::bigint, 0),
        other_cents = coalesce((v_row->>'other_cents')::bigint, 0),
        discounts_cents = coalesce((v_row->>'discounts_cents')::bigint, 0),
        cost_verified = true,
        notes = coalesce(left(nullif(v_row->>'notes', ''), 500), notes)
      where id = v_placeholder;
      v_filled := v_filled || v_placeholder;
    else
      insert into public.inventory_batches (
        org_id, listing_id, supplier_id, source, import_id, acquired_on, available_on,
        quantity_purchased, quantity_remaining, purchase_total_cents, sales_tax_cents, shipping_cents, prep_cents,
        labeling_cents, inbound_freight_cents, other_cents, discounts_cents, landed_unit_cost_cents, cost_verified, notes)
      values (
        p_org_id, v_listing, v_supplier, 'csv', v_import, v_date, v_date,
        v_qty, v_remaining, (v_row->>'purchase_total_cents')::bigint,
        coalesce((v_row->>'sales_tax_cents')::bigint, 0), coalesce((v_row->>'shipping_cents')::bigint, 0),
        coalesce((v_row->>'prep_cents')::bigint, 0), coalesce((v_row->>'labeling_cents')::bigint, 0),
        coalesce((v_row->>'inbound_freight_cents')::bigint, 0), coalesce((v_row->>'other_cents')::bigint, 0),
        coalesce((v_row->>'discounts_cents')::bigint, 0), 0, true, left(nullif(v_row->>'notes', ''), 500));
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  update public.cost_imports set inserted_count = v_inserted, filled_count = coalesce(array_length(v_filled, 1), 0),
    filled_batch_ids = v_filled where id = v_import;
  return jsonb_build_object('import_id', v_import, 'inserted', v_inserted, 'filled', coalesce(array_length(v_filled, 1), 0));
end;
$$;

-- ---------- Undo ----------
create or replace function public.undo_cost_import(p_import_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_imp public.cost_imports;
  v_deleted integer;
  v_reset integer;
begin
  select * into v_imp from public.cost_imports where id = p_import_id;
  if v_imp.id is null then raise exception 'import not found' using errcode = '22023'; end if;
  if not private.has_role(v_imp.org_id, array['owner','admin']::public.member_role[]) then
    raise exception 'only an owner or admin can undo an import' using errcode = '42501';
  end if;
  if v_imp.undone_at is not null then raise exception 'this import was already undone' using errcode = '22023'; end if;

  delete from public.inventory_batches
    where import_id = p_import_id and org_id = v_imp.org_id and not (id = any(v_imp.filled_batch_ids));
  get diagnostics v_deleted = row_count;

  -- Filled batches go back to "cost unknown" (units stay; the cost is removed).
  update public.inventory_batches set
    purchase_total_cents = 0, sales_tax_cents = 0, shipping_cents = 0, prep_cents = 0, labeling_cents = 0,
    inbound_freight_cents = 0, other_cents = 0, discounts_cents = 0, cost_verified = false, import_id = null
    where id = any(v_imp.filled_batch_ids) and org_id = v_imp.org_id and import_id = p_import_id;
  get diagnostics v_reset = row_count;

  update public.cost_imports set undone_at = now(), undone_by = auth.uid() where id = p_import_id;
  return jsonb_build_object('deleted', v_deleted, 'reset', v_reset);
end;
$$;

revoke all on function public.import_cost_batches(uuid, text, jsonb) from public, anon;
revoke all on function public.undo_cost_import(uuid) from public, anon;
grant execute on function public.import_cost_batches(uuid, text, jsonb) to authenticated;
grant execute on function public.undo_cost_import(uuid) to authenticated;
