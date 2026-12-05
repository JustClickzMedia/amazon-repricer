# Database schema

Supabase project `giaxwgyrtmycpmvtxkfc` (us-east-1). Migrations in `supabase/migrations`, applied in filename order.

## Conventions
- Every tenant table has `org_id` → `organizations`, with RLS enabled. Single tenant today, ready for SaaS.
- Money is `bigint` cents (`*_cents`); ratios are integer basis points (`*_bps`, 100 = 1%).
- Helper functions live in the `private` schema (SECURITY DEFINER, `search_path = ''`).

## Tables
| Table | Purpose | Written by |
| --- | --- | --- |
| organizations, org_members | Tenancy and roles (owner/admin/viewer) | server / invite trigger |
| seller_accounts | Amazon seller + marketplace | server |
| suppliers | Where stock was bought | owner |
| products | ASIN catalog data | server |
| listings | Seller SKU, condition, channel, price, owner min/max, execution mode | server; owner (settings fields) |
| inventory_batches | Purchase lots: quantities, cost parts, landed unit cost (computed by trigger), verified flag, protection date, `import_id` | owner / import |
| cost_imports | One row per cost import: file name, counts, batches it filled, who and when, undone at/by | `import_cost_batches` / `undo_cost_import` |
| inventory_snapshots | Available/reserved/inbound over time | server |
| sales_daily | Units and revenue per SKU per day | server |
| fee_estimates | Referral/fulfillment/other fees at a price | server |
| pricing_snapshots | Featured offer, lowest price, competitor counts | server |
| application_settings | Mode, emergency stop, protection, loss caps, removal settings | owner |
| lifecycle_rules | Age bands → stage + min ROI, global or scoped override | owner |
| repricing_recommendations | Proposed prices with reason, floor, ceiling and status | server; owner decides |
| price_change_history | Submitted changes, idempotency key (unique), verification | server |
| removal_candidates | Removal suggestions and owner decisions (type, qty, deny reason, snooze) | server; owner decides |
| job_runs | Job executions; unique index blocks overlapping runs | server |
| audit_logs | Append-only change log (trigger-written) | trigger only |
| private.member_invites | Emails that become members on sign-up | admin |

## View
`listing_overview` (security_invoker) joins each listing with its latest inventory, pricing and fees, batch totals (remaining units, capital tied up, average and max landed cost, verified flag, ages) and 7/30/60/90-day sales, plus estimated profit and ROI at the current price using the max landed cost.

## Guards (DB-enforced)
- `autonomous_requires_authorization` CHECK and `guard_settings` trigger: autonomous mode only by the owner, stamped.
- `removal_requires_owner_decision` CHECK and `guard_removal_decision` trigger: client can only do pending → approved/denied; decider and time are stamped; the decision is final; Deny sets `snoozed_until`.
- `removal_candidates_one_open_idx`: at most one pending suggestion per listing.
- `price_change_history.idempotency_key` unique (no duplicate submissions).
- `job_runs_one_running_idx`: no overlapping job runs.

## Cost import (migration `20261205000200_cost_import.sql`)
- Trigger `inventory_batches_compute_costs` (BEFORE INSERT/UPDATE of any cost part or quantity): `landed_unit_cost_cents = ceil(total ÷ quantity_purchased)` where total = purchase + tax + shipping + prep + labeling + inbound freight + other − discounts (same rule as `packages/core` `landedCost`); rejects discounts above the total; fills `protection_expires_on` from the org's protection days when empty.
- `public.import_cost_batches(org_id, file_name, rows jsonb)`: SECURITY INVOKER, owner/admin only, one transaction. Each row's SKU must match exactly one listing. An existing batch with unknown cost (cost 0, not verified, units on hand) is filled; otherwise a new verified batch is inserted. Suppliers are created by name.
- `public.undo_cost_import(import_id)`: deletes the batches the import inserted and resets the ones it filled to "cost unknown"; can run once.

## Scheduling (migration `20261205000100_reprice_schedule.sql`)
- Extensions `pg_cron` (pg_catalog) and `pg_net` (extensions).
- `private.trigger_reprice_job()`: reads `reprice_job_url` and `cron_secret` from Vault and POSTs to the API with a bearer token; returns null (does nothing) until both exist or if the URL is not HTTPS. Not callable by users.
- `cron.job` `reprice-every-15-min`: `*/15 * * * *` → `select private.trigger_reprice_job()`.
- The job stores only actionable results in `repricing_recommendations` (`pending` price changes, `blocked` items needing the owner); identical open rows are kept, changed ones are set to `expired`.

## Entity relationships
organizations 1─* seller_accounts 1─* listings *─1 products; listings 1─* inventory_batches *─1 suppliers; listings 1─* {inventory_snapshots, sales_daily, fee_estimates, pricing_snapshots, repricing_recommendations, price_change_history, removal_candidates}; repricing_recommendations 1─* price_change_history.
