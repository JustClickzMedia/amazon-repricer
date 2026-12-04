-- Simulated development data. Every row is marked simulated; no real Amazon data.
-- ASINs start with "SIM" so they can never collide with real catalog items.
-- Safe to re-run: it removes the simulated org first.

do $$
declare
  v_org uuid;
  v_acct uuid;
  v_sup_thrift uuid;
  v_sup_ross uuid;
  v_sup_online uuid;
  v_prod uuid;
  v_list uuid;
  r record;
  i int;
  v_today date := current_date;
begin
  delete from public.organizations where name = 'Elliottz LLC (simulated)';

  insert into public.organizations (name) values ('Elliottz LLC (simulated)') returning id into v_org;
  insert into private.member_invites (org_id, email, role) values (v_org, 'kennethseller07@gmail.com', 'owner');
  -- If the owner already signed up, attach them now.
  insert into public.org_members (org_id, user_id, role)
    select v_org, u.id, 'owner' from auth.users u where lower(u.email) = 'kennethseller07@gmail.com'
    on conflict do nothing;

  insert into public.application_settings (org_id) values (v_org);

  insert into public.lifecycle_rules (org_id, stage, min_age_days, max_age_days, min_roi_bps) values
    (v_org, 'maximum_profitability', 0, 30, 3000),
    (v_org, 'competitive_profitability', 31, 60, 1500),
    (v_org, 'capital_protection', 61, 90, 0),
    (v_org, 'controlled_clearance', 91, 120, -1000),
    (v_org, 'aggressive_clearance', 121, 150, -2000),
    (v_org, 'capital_recovery', 151, 180, -3000),
    (v_org, 'liquidation_review', 181, null, null);

  insert into public.seller_accounts (org_id, display_name, amazon_seller_id, is_simulated)
    values (v_org, 'Elliottz (simulated)', 'SIMSELLER01', true) returning id into v_acct;

  insert into public.suppliers (org_id, name) values (v_org, 'Library book sale') returning id into v_sup_thrift;
  insert into public.suppliers (org_id, name) values (v_org, 'Ross Dress for Less') returning id into v_sup_ross;
  insert into public.suppliers (org_id, name) values (v_org, 'Online arbitrage') returning id into v_sup_online;

  -- title, brand, category, condition, price, landed cost/unit, age days, units, days since last sale (null = never),
  -- featured offer price, competitors, supplier key, cost known
  for r in
    select * from (values
      ('Practical Guide to Backyard Beekeeping (paperback)', null, 'Books', 'used_very_good', 1899, 350, 12, 2, 3, 1849, 9, 't', true),
      ('Introduction to Organic Chemistry, 4th ed.', null, 'Books', 'used_good', 4295, 800, 25, 1, 9, 4199, 14, 't', true),
      ('The Quiet River: A Novel', null, 'Books', 'used_like_new', 1250, 200, 40, 3, 15, 1199, 22, 't', true),
      ('Field Guide to Eastern Birds', null, 'Books', 'used_good', 1575, 300, 70, 2, 48, 1499, 11, 't', true),
      ('Small Business Tax Handbook 2025', null, 'Books', 'used_acceptable', 899, 250, 95, 4, 92, 749, 31, 't', true),
      ('Watercolor Basics Workbook', null, 'Books', 'used_very_good', 1399, 300, 130, 2, 128, 1150, 8, 't', true),
      ('History of the Chesapeake Bay', null, 'Books', 'used_good', 2250, 400, 175, 1, null, 1999, 6, 't', true),
      ('Beginner Woodworking Projects', null, 'Books', 'used_good', 1099, 250, 205, 3, null, 899, 17, 't', true),
      ('Collected Short Stories, Vol. 2', null, 'Books', 'used_acceptable', 795, 200, 240, 5, 230, 650, 40, 't', true),
      ('Nursing Pharmacology Review', null, 'Books', 'used_like_new', 3899, 600, 8, 1, null, 3799, 12, 't', false),
      ('Stainless Steel Insulated Tumbler 30 oz', 'Simco', 'Kitchen', 'new', 2499, 1150, 18, 6, 2, 2449, 5, 'r', true),
      ('Bamboo Cutting Board Set (3 pc)', 'Simco', 'Kitchen', 'new', 2899, 1600, 45, 4, 6, 2799, 7, 'r', true),
      ('Kids Waterproof Rain Jacket', 'TrailKid', 'Clothing', 'new', 3499, 1400, 65, 5, 21, 3299, 4, 'r', true),
      ('LED Desk Lamp with USB Port', 'Brightly', 'Home', 'new', 3299, 1800, 100, 3, 60, 2999, 9, 'o', true),
      ('Yoga Mat 6mm Non-Slip', 'FlexFit', 'Sports', 'new', 2799, 1700, 140, 8, 135, 2399, 15, 'r', true),
      ('Holiday Ornament Set (24 pc)', 'Festiva', 'Seasonal', 'new', 1999, 900, 200, 10, null, 1499, 6, 'o', true),
      ('Ceramic Plant Pot 8 in', 'GreenNook', 'Garden', 'new', 1899, 1100, 260, 7, 250, 1399, 10, 'r', true),
      ('Wireless Earbuds Case Cover', 'Gadgetry', 'Electronics', 'new', 999, 450, 30, 12, 1, 949, 25, 'o', true)
    ) as t(title, brand, category, cond, price, cost, age, units, since_sale, foffer, comps, sup, cost_known)
  loop
    i := coalesce(i, 0) + 1;
    insert into public.products (org_id, asin, title, brand, category)
      values (v_org, 'SIM' || lpad(i::text, 7, '0'), r.title, r.brand, r.category)
      returning id into v_prod;

    insert into public.listings (org_id, seller_account_id, product_id, seller_sku, condition, fulfillment, price_cents,
                                 available_since, last_sale_at, needs_review_reason)
      values (v_org, v_acct, v_prod, 'SIM-' || lpad(i::text, 4, '0'), r.cond::public.item_condition, 'FBA', r.price,
              v_today - r.age,
              case when r.since_sale is null then null else (v_today - r.since_sale)::timestamptz + interval '15 hours' end,
              case when r.cost_known then null else 'Missing verified acquisition cost' end)
      returning id into v_list;

    insert into public.inventory_batches (org_id, listing_id, supplier_id, source, acquired_on, available_on,
                                          quantity_purchased, quantity_remaining, purchase_total_cents,
                                          landed_unit_cost_cents, cost_verified, protection_expires_on)
      values (v_org, v_list,
              case r.sup when 't' then v_sup_thrift when 'r' then v_sup_ross else v_sup_online end,
              'simulated', v_today - r.age - 7, v_today - r.age, r.units + 2, r.units,
              case when r.cost_known then r.cost * (r.units + 2) else 0 end,
              case when r.cost_known then r.cost else 0 end,
              r.cost_known, v_today - r.age + 90);

    insert into public.inventory_snapshots (org_id, listing_id, available, reserved, inbound)
      values (v_org, v_list, r.units, case when i % 5 = 0 then 1 else 0 end, 0);

    insert into public.pricing_snapshots (org_id, listing_id, featured_offer_price_cents, lowest_price_cents,
                                          competitor_count, fba_offer_count, fbm_offer_count, amazon_retail_present,
                                          we_hold_featured_offer, source)
      values (v_org, v_list, r.foffer, greatest(r.foffer - 150, 100), r.comps, greatest(r.comps / 3, 1),
              r.comps - greatest(r.comps / 3, 1), false, r.price <= r.foffer, 'simulated');

    -- Simulated fees: 15% referral (books) or category default, plus a flat FBA fee.
    insert into public.fee_estimates (org_id, listing_id, at_price_cents, referral_fee_cents, fulfillment_fee_cents, is_simulated)
      values (v_org, v_list, r.price, ceil(r.price * 0.15)::bigint,
              case when r.category = 'Books' then 322 else 412 end, true);

    -- Daily sales history for the last 90 days (deterministic pattern).
    if r.since_sale is not null then
      insert into public.sales_daily (org_id, listing_id, sale_date, units, revenue_cents)
        select v_org, v_list, d::date, 1, r.price
        from generate_series(v_today - 90, v_today - r.since_sale, interval '1 day') as d
        where (extract(doy from d)::int + i) % greatest(3, r.since_sale / 4 + 3) = 0
           or d::date = v_today - r.since_sale;
    end if;
  end loop;

  -- A second, newer batch on SKU SIM-0012 (same SKU, different cost) to exercise batch protection.
  insert into public.inventory_batches (org_id, listing_id, supplier_id, source, acquired_on, available_on,
                                        quantity_purchased, quantity_remaining, purchase_total_cents,
                                        landed_unit_cost_cents, cost_verified, protection_expires_on, notes)
    select v_org, l.id, v_sup_ross, 'simulated', v_today - 3, v_today - 1, 4, 4, 4 * 2200, 2200, true,
           v_today - 1 + 90, 'Newer, higher-cost batch on the same SKU'
    from public.listings l where l.org_id = v_org and l.seller_sku = 'SIM-0012';
  update public.inventory_snapshots x set available = x.available + 4
    from public.listings l where l.id = x.listing_id and l.org_id = v_org and l.seller_sku = 'SIM-0012';

  -- Removal candidates: listings with no sale in 180+ days and no protected batch.
  insert into public.removal_candidates (org_id, listing_id, days_without_sale, available_units, removal_type, quantity,
                                         est_dispose_fee_cents, est_return_fee_cents, est_clearance_recovery_cents,
                                         capital_tied_cents, monthly_storage_cents, reason)
    select v_org, l.id,
           (v_today - coalesce(l.last_sale_at::date, l.available_since)),
           s.available, 'dispose', s.available,
           s.available * 104, s.available * 178,
           s.available * greatest(l.price_cents * 60 / 100 - 450, 0),
           s.available * b.landed_unit_cost_cents,
           s.available * 35,
           case when l.last_sale_at is null
                then 'Never sold in ' || (v_today - l.available_since) || ' days since available'
                else 'No sale in ' || (v_today - l.last_sale_at::date) || ' days' end
    from public.listings l
    join lateral (select available from public.inventory_snapshots x where x.listing_id = l.id order by captured_at desc limit 1) s on true
    join lateral (select landed_unit_cost_cents from public.inventory_batches y where y.listing_id = l.id order by acquired_on limit 1) b on true
    where l.org_id = v_org
      and (v_today - coalesce(l.last_sale_at::date, l.available_since)) >= 180
      and s.available > 0;
end $$;
