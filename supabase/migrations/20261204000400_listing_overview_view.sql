-- Read model for the Inventory, Dashboard and Removal Review screens.
-- security_invoker = true: the view runs with the caller's rights, so RLS on the
-- underlying tables still applies (a non-member sees no rows).
create view public.listing_overview with (security_invoker = true) as
select
  l.id,
  l.org_id,
  l.seller_sku,
  p.asin,
  p.title,
  p.brand,
  p.category,
  p.image_url,
  l.condition,
  l.fulfillment,
  l.price_cents,
  l.owner_min_price_cents,
  l.owner_max_price_cents,
  l.repricing_enabled,
  l.execution_mode,
  l.needs_review_reason,
  l.available_since,
  (current_date - l.available_since) as listing_age_days,
  l.last_sale_at,
  case when l.last_sale_at is null then null else (current_date - l.last_sale_at::date) end as days_since_last_sale,
  coalesce(inv.available, 0) as available,
  coalesce(inv.reserved, 0) as reserved,
  coalesce(inv.inbound, 0) as inbound,
  ps.featured_offer_price_cents,
  ps.lowest_price_cents,
  ps.competitor_count,
  ps.we_hold_featured_offer,
  ps.captured_at as pricing_captured_at,
  fe.total_fees_cents,
  b.remaining_units,
  b.capital_tied_cents,
  b.avg_landed_unit_cost_cents,
  b.max_landed_unit_cost_cents,
  b.all_costs_verified,
  b.oldest_batch_age_days,
  b.newest_batch_age_days,
  b.batch_count,
  coalesce(s.units_7, 0) as units_7d,
  coalesce(s.units_30, 0) as units_30d,
  coalesce(s.units_60, 0) as units_60d,
  coalesce(s.units_90, 0) as units_90d,
  -- Estimated (not realized) profit per unit at the current price, using the
  -- highest landed cost among remaining batches so newer stock is never under-protected.
  case when l.price_cents is not null and fe.total_fees_cents is not null and b.all_costs_verified
       then l.price_cents - fe.total_fees_cents - b.max_landed_unit_cost_cents end as est_profit_cents,
  case when l.price_cents is not null and fe.total_fees_cents is not null and b.all_costs_verified and b.max_landed_unit_cost_cents > 0
       then ((l.price_cents - fe.total_fees_cents - b.max_landed_unit_cost_cents) * 10000 / b.max_landed_unit_cost_cents)::integer end as est_roi_bps
from public.listings l
join public.products p on p.id = l.product_id
left join lateral (
  select x.available, x.reserved, x.inbound
  from public.inventory_snapshots x where x.listing_id = l.id
  order by x.captured_at desc limit 1
) inv on true
left join lateral (
  select y.featured_offer_price_cents, y.lowest_price_cents, y.competitor_count, y.we_hold_featured_offer, y.captured_at
  from public.pricing_snapshots y where y.listing_id = l.id
  order by y.captured_at desc limit 1
) ps on true
left join lateral (
  select z.total_fees_cents from public.fee_estimates z where z.listing_id = l.id
  order by z.estimated_at desc limit 1
) fe on true
left join lateral (
  select
    sum(ib.quantity_remaining)::integer as remaining_units,
    sum(ib.quantity_remaining * ib.landed_unit_cost_cents)::bigint as capital_tied_cents,
    case when sum(ib.quantity_remaining) > 0
         then ceil(sum(ib.quantity_remaining * ib.landed_unit_cost_cents)::numeric / sum(ib.quantity_remaining))::bigint end
      as avg_landed_unit_cost_cents,
    max(ib.landed_unit_cost_cents) filter (where ib.quantity_remaining > 0) as max_landed_unit_cost_cents,
    bool_and(ib.cost_verified) filter (where ib.quantity_remaining > 0) as all_costs_verified,
    max(current_date - coalesce(ib.available_on, ib.acquired_on)) filter (where ib.quantity_remaining > 0) as oldest_batch_age_days,
    min(current_date - coalesce(ib.available_on, ib.acquired_on)) filter (where ib.quantity_remaining > 0) as newest_batch_age_days,
    count(*)::integer as batch_count
  from public.inventory_batches ib where ib.listing_id = l.id
) b on true
left join lateral (
  select
    sum(sd.units) filter (where sd.sale_date > current_date - 7)::integer as units_7,
    sum(sd.units) filter (where sd.sale_date > current_date - 30)::integer as units_30,
    sum(sd.units) filter (where sd.sale_date > current_date - 60)::integer as units_60,
    sum(sd.units) filter (where sd.sale_date > current_date - 90)::integer as units_90
  from public.sales_daily sd where sd.listing_id = l.id
) s on true;

grant select on public.listing_overview to authenticated;
revoke all on public.listing_overview from anon;
