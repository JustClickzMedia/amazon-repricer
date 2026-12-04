# Architecture

```
Browser (Angular SPA, static)
   │  HTTPS, publishable key + user JWT, RLS-limited
   ▼
Supabase (Postgres + Auth)  ◄──── service key ────  API / job workers (Node, Hono)
   ▲   pg_cron + pgmq (Phase 2: schedules + durable queue)      │  LWA tokens (server only)
   └──────────────── calls job endpoints over HTTPS ────────────┤
                                                                ▼
                                       Amazon SP-API ── notifications ──► AWS SQS ──► workers
                                       Resend (daily email) · Claude API (optional analysis, no writes)
```

## Components
- **apps/web**: Angular 22 + Material 3. Reads through Supabase with the user's session; all access is limited by RLS. Writes only owner decisions and settings. No secrets.
- **apps/api**: Node/TypeScript (Hono). The only place SP-API credentials exist. Phase 2+: sync jobs, the pricing engine run, removal-order submission, emails. Every job is an HTTP endpoint protected by `CRON_SECRET` (portable scheduling).
- **packages/core**: pure, deterministic financial and lifecycle logic (cents, bps). Shared by web (display) and API (decisions). AI output must pass through it.
- **Supabase**: Postgres schema in migrations; RLS on every table; guard triggers; append-only audit log.

## Data flow (target)
1. Scheduled sync pulls listings, FBA inventory, the inventory-age report, competitive pricing, fees and sales into snapshot tables.
2. The lifecycle evaluator computes each listing's stage, floor and ceiling from batches, fees and settings (`packages/core`).
3. The pricing engine writes **recommendations**. Monitoring mode stops there; approval mode waits for the owner; autonomous mode executes within limits.
4. The executor checks the emergency stop, live-writes switch, cooldown, idempotency key and data freshness, then calls `patchListingsItem` and re-reads the listing to verify.
5. The removal evaluator suggests stagnant SKUs into `removal_candidates`; only an owner **Approve** leads to a removal-order feed.

## Execution modes per SKU
`paused` · `app_direct` (the app writes prices) · `amazon_executed` (Amazon Automate Pricing inside app-set min/max). See D-003.

## Regions
Supabase us-east-1; the API runs in the same region (Vercel `iad1` or any us-east-1 host).
