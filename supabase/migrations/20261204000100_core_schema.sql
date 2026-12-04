-- Core schema for the Amazon inventory lifecycle repricer.
-- Conventions (see docs/DATABASE_SCHEMA.md):
--   * every tenant-owned table carries org_id and has RLS enabled
--   * money is bigint cents; ratios are integer basis points (bps, 100 bps = 1%)
--   * timestamps are timestamptz in UTC
--   * helper functions live in the non-public "private" schema

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------- Enums ----------
create type public.member_role as enum ('owner', 'admin', 'viewer');
create type public.fulfillment_channel as enum ('FBA', 'FBM');
create type public.item_condition as enum ('new', 'used_like_new', 'used_very_good', 'used_good', 'used_acceptable', 'collectible', 'refurbished');
create type public.operating_mode as enum ('monitoring', 'approval', 'autonomous');
create type public.execution_mode as enum ('paused', 'app_direct', 'amazon_executed');
create type public.lifecycle_stage as enum ('maximum_profitability', 'competitive_profitability', 'capital_protection', 'controlled_clearance', 'aggressive_clearance', 'capital_recovery', 'liquidation_review');
create type public.rule_scope as enum ('global', 'brand', 'category', 'supplier', 'fulfillment', 'seasonal', 'listing');
create type public.cost_source as enum ('manual', 'inventorylab', 'csv', 'excel', 'simulated');
create type public.recommendation_status as enum ('pending', 'approved', 'rejected', 'blocked', 'executed', 'failed', 'expired');
create type public.removal_type as enum ('dispose', 'return_to_owner');
create type public.removal_status as enum ('pending', 'approved', 'denied', 'submitted', 'completed', 'failed', 'expired');
create type public.actor_type as enum ('user', 'system', 'ai');
create type public.job_status as enum ('running', 'succeeded', 'failed', 'skipped');

-- ---------- Tenancy ----------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 200),
  created_at timestamptz not null default now()
);

create table public.org_members (
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null default 'viewer',
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index org_members_user_idx on public.org_members(user_id);

create table public.seller_accounts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  display_name text not null,
  amazon_seller_id text,
  marketplace_id text not null default 'ATVPDKIKX0DER',
  region text not null default 'na' check (region in ('na', 'eu', 'fe')),
  is_simulated boolean not null default false,
  created_at timestamptz not null default now(),
  unique (org_id, amazon_seller_id, marketplace_id)
);
create index seller_accounts_org_idx on public.seller_accounts(org_id);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(name) between 1 and 200),
  created_at timestamptz not null default now(),
  unique (org_id, name)
);

-- ---------- Catalog and listings ----------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  asin text not null check (asin ~ '^[A-Z0-9]{10}$'),
  title text not null,
  brand text,
  category text,
  upc text,
  image_url text,
  seasonal_class text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, asin)
);

create table public.listings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  seller_account_id uuid not null references public.seller_accounts(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  seller_sku text not null check (length(seller_sku) between 1 and 40),
  condition public.item_condition not null default 'new',
  fulfillment public.fulfillment_channel not null default 'FBA',
  price_cents bigint check (price_cents > 0),
  owner_min_price_cents bigint check (owner_min_price_cents > 0),
  owner_max_price_cents bigint check (owner_max_price_cents > 0),
  repricing_enabled boolean not null default false,
  execution_mode public.execution_mode not null default 'paused',
  protection_days_override integer check (protection_days_override between 0 and 3650),
  max_loss_bps_override integer check (max_loss_bps_override between 0 and 10000),
  current_stage public.lifecycle_stage,
  available_since date,
  last_sale_at timestamptz,
  last_price_change_at timestamptz,
  paused_until timestamptz,
  needs_review_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (seller_account_id, seller_sku),
  check (owner_min_price_cents is null or owner_max_price_cents is null or owner_min_price_cents <= owner_max_price_cents)
);
create index listings_org_idx on public.listings(org_id);
create index listings_product_idx on public.listings(product_id);

-- ---------- Acquisition batches (owner-supplied costs) ----------
create table public.inventory_batches (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  supplier_id uuid references public.suppliers(id) on delete set null,
  source public.cost_source not null default 'manual',
  acquired_on date not null,
  available_on date,
  quantity_purchased integer not null check (quantity_purchased > 0),
  quantity_remaining integer not null check (quantity_remaining >= 0),
  purchase_total_cents bigint not null check (purchase_total_cents >= 0),
  sales_tax_cents bigint not null default 0 check (sales_tax_cents >= 0),
  shipping_cents bigint not null default 0 check (shipping_cents >= 0),
  prep_cents bigint not null default 0 check (prep_cents >= 0),
  labeling_cents bigint not null default 0 check (labeling_cents >= 0),
  inbound_freight_cents bigint not null default 0 check (inbound_freight_cents >= 0),
  other_cents bigint not null default 0 check (other_cents >= 0),
  discounts_cents bigint not null default 0 check (discounts_cents >= 0),
  -- Landed cost per unit, rounded up (computed by packages/core landedCost; stored for queries).
  landed_unit_cost_cents bigint not null check (landed_unit_cost_cents >= 0),
  cost_verified boolean not null default false,
  protection_expires_on date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (quantity_remaining <= quantity_purchased)
);
create index inventory_batches_listing_idx on public.inventory_batches(listing_id);
create index inventory_batches_org_idx on public.inventory_batches(org_id);

-- ---------- Synced market and inventory data ----------
create table public.inventory_snapshots (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.organizations(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  captured_at timestamptz not null default now(),
  available integer not null default 0 check (available >= 0),
  reserved integer not null default 0 check (reserved >= 0),
  inbound integer not null default 0 check (inbound >= 0),
  unfulfillable integer not null default 0 check (unfulfillable >= 0)
);
create index inventory_snapshots_listing_time_idx on public.inventory_snapshots(listing_id, captured_at desc);

create table public.sales_daily (
  org_id uuid not null references public.organizations(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  sale_date date not null,
  units integer not null check (units >= 0),
  revenue_cents bigint not null check (revenue_cents >= 0),
  primary key (listing_id, sale_date)
);
create index sales_daily_org_date_idx on public.sales_daily(org_id, sale_date desc);

create table public.fee_estimates (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.organizations(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  at_price_cents bigint not null check (at_price_cents > 0),
  referral_fee_cents bigint not null check (referral_fee_cents >= 0),
  fulfillment_fee_cents bigint not null default 0 check (fulfillment_fee_cents >= 0),
  other_fees_cents bigint not null default 0 check (other_fees_cents >= 0),
  total_fees_cents bigint generated always as (referral_fee_cents + fulfillment_fee_cents + other_fees_cents) stored,
  is_simulated boolean not null default false,
  estimated_at timestamptz not null default now()
);
create index fee_estimates_listing_time_idx on public.fee_estimates(listing_id, estimated_at desc);

create table public.pricing_snapshots (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.organizations(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  captured_at timestamptz not null default now(),
  featured_offer_price_cents bigint check (featured_offer_price_cents > 0),
  lowest_price_cents bigint check (lowest_price_cents > 0),
  competitor_count integer check (competitor_count >= 0),
  fba_offer_count integer check (fba_offer_count >= 0),
  fbm_offer_count integer check (fbm_offer_count >= 0),
  amazon_retail_present boolean,
  we_hold_featured_offer boolean,
  source text not null default 'simulated',
  raw jsonb
);
create index pricing_snapshots_listing_time_idx on public.pricing_snapshots(listing_id, captured_at desc);

-- ---------- Configuration ----------
create table public.application_settings (
  org_id uuid primary key references public.organizations(id) on delete cascade,
  operating_mode public.operating_mode not null default 'monitoring',
  autonomous_authorized_at timestamptz,
  autonomous_authorized_by uuid references auth.users(id),
  emergency_stop boolean not null default false,
  protection_days integer not null default 90 check (protection_days between 0 and 3650),
  max_loss_bps integer not null default 3000 check (max_loss_bps between 0 and 10000),
  max_cut_per_review_bps integer not null default 300 check (max_cut_per_review_bps between 0 and 5000),
  price_change_cooldown_minutes integer not null default 60 check (price_change_cooldown_minutes >= 0),
  safety_buffer_bps integer not null default 200 check (safety_buffer_bps between 0 and 5000),
  removal_no_sale_window_days integer not null default 180 check (removal_no_sale_window_days between 1 and 3650),
  removal_deny_snooze_days integer not null default 30 check (removal_deny_snooze_days between 1 and 365),
  removal_include_protected boolean not null default false,
  removal_default_type public.removal_type not null default 'dispose',
  removal_return_address jsonb,
  report_hour_local integer not null default 7 check (report_hour_local between 0 and 23),
  report_timezone text not null default 'America/New_York',
  updated_at timestamptz not null default now(),
  -- Guardrail 7: autonomous pricing only after explicit owner authorization.
  constraint autonomous_requires_authorization check (
    operating_mode <> 'autonomous' or (autonomous_authorized_at is not null and autonomous_authorized_by is not null)
  )
);

create table public.lifecycle_rules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  scope public.rule_scope not null default 'global',
  scope_value text,
  stage public.lifecycle_stage not null,
  min_age_days integer not null check (min_age_days >= 0),
  max_age_days integer check (max_age_days is null or max_age_days >= min_age_days),
  min_roi_bps integer check (min_roi_bps between -10000 and 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((scope = 'global') = (scope_value is null)),
  unique nulls not distinct (org_id, scope, scope_value, stage)
);

-- ---------- Decisions and actions ----------
create table public.repricing_recommendations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  stage public.lifecycle_stage,
  current_price_cents bigint check (current_price_cents > 0),
  recommended_price_cents bigint not null check (recommended_price_cents > 0),
  floor_price_cents bigint check (floor_price_cents > 0),
  ceiling_price_cents bigint check (ceiling_price_cents > 0),
  estimated_profit_cents bigint,
  estimated_roi_bps integer,
  reason text not null,
  blocked_reason text,
  origin public.actor_type not null default 'system',
  status public.recommendation_status not null default 'pending',
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (status in ('pending', 'blocked', 'expired') or decided_at is not null or origin = 'system')
);
create index repricing_recommendations_org_status_idx on public.repricing_recommendations(org_id, status, created_at desc);

create table public.price_change_history (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  recommendation_id uuid references public.repricing_recommendations(id) on delete set null,
  old_price_cents bigint,
  new_price_cents bigint not null check (new_price_cents > 0),
  -- Guardrail 8: one submission per idempotency key.
  idempotency_key text not null unique,
  submitted_at timestamptz,
  amazon_status text,
  verified_price_cents bigint,
  verified_at timestamptz,
  is_simulated boolean not null default false,
  created_at timestamptz not null default now()
);
create index price_change_history_listing_idx on public.price_change_history(listing_id, created_at desc);

-- Removal review: suggestions only. Nothing is removed until the owner approves (guardrail 16).
create table public.removal_candidates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  detected_at timestamptz not null default now(),
  days_without_sale integer not null check (days_without_sale >= 0),
  available_units integer not null check (available_units >= 0),
  removal_type public.removal_type not null default 'dispose',
  quantity integer not null check (quantity > 0),
  est_dispose_fee_cents bigint check (est_dispose_fee_cents >= 0),
  est_return_fee_cents bigint check (est_return_fee_cents >= 0),
  est_clearance_recovery_cents bigint,
  capital_tied_cents bigint,
  monthly_storage_cents bigint,
  reason text not null,
  status public.removal_status not null default 'pending',
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  deny_reason text,
  snoozed_until timestamptz,
  merchant_removal_order_id text unique,
  amazon_feed_id text,
  amazon_result text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (quantity <= available_units),
  -- Any decided or submitted state must carry the deciding owner and time.
  constraint removal_requires_owner_decision check (
    status in ('pending', 'expired') or (decided_by is not null and decided_at is not null)
  )
);
create index removal_candidates_org_status_idx on public.removal_candidates(org_id, status, detected_at desc);
-- At most one open suggestion per listing.
create unique index removal_candidates_one_open_idx on public.removal_candidates(listing_id) where status = 'pending';

-- ---------- Operations ----------
create table public.job_runs (
  id bigint generated always as identity primary key,
  org_id uuid references public.organizations(id) on delete cascade,
  job_name text not null,
  status public.job_status not null default 'running',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  detail jsonb
);
-- Prevents overlapping runs of the same job for the same org.
create unique index job_runs_one_running_idx on public.job_runs(job_name, coalesce(org_id, '00000000-0000-0000-0000-000000000000'::uuid)) where status = 'running';

-- Append-only audit trail (guardrail 10).
create table public.audit_logs (
  id bigint generated always as identity primary key,
  org_id uuid references public.organizations(id) on delete set null,
  actor_type public.actor_type not null,
  actor_user_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  before_data jsonb,
  after_data jsonb,
  reason text,
  created_at timestamptz not null default now()
);
create index audit_logs_org_time_idx on public.audit_logs(org_id, created_at desc);
