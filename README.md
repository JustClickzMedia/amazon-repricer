# Amazon Inventory Lifecycle Repricer

A private inventory-management and repricing system for one Amazon seller account (Elliottz LLC). It prices by **inventory lifecycle** (protect capital while stock is new, then recover capital as it ages), not just by chasing the Featured Offer. It also suggests **removal** of stock that has stopped selling, and removes nothing without the owner's per-item approval.

> **Status:** Phase 1 (foundation) on simulated data. No Amazon API calls are made yet. See [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md).

## Repository layout

| Path | What it is |
| --- | --- |
| `apps/web` | Angular 22 + Angular Material dashboard (static build, runtime `config.json`) |
| `apps/api` | Node/TypeScript API (Hono). Phase 1: `/health` only; Amazon sync and jobs from Phase 2 |
| `packages/core` | Deterministic money, landed-cost, lifecycle and removal logic shared by web and API |
| `supabase/migrations` | Postgres schema, RLS, audit triggers (applied in order) |
| `supabase/seed.sql` | Simulated development data (ASINs start with `SIM`) |
| `supabase/tests/rls_regression.sql` | Row-level-security regression suite |
| `docs/` | Architecture, requirements, security, decisions, status |

## Run locally

```bash
npm ci
npm run build -w packages/core
# Browser config: public values only
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxx npm run config -w apps/web
npm run start:web            # http://localhost:4200
npm run dev -w apps/api      # http://localhost:8080/health
```

Quality gate (same as CI): `npm run check` (typecheck, tests, build), then `npm run a11y` (axe-core accessibility scan of the built app).

## Safety rules that never change

- Default operating mode is **monitoring**: no price changes on Amazon.
- Live Amazon writes are refused unless `SPAPI_LIVE_WRITES_ENABLED=true` on the server, and never in tests.
- Nothing is removed from Amazon without the owner clicking **Approve** on that item.
- No automated repricing for a SKU without a verified acquisition cost.
- Full list: [docs/REPRICING_RULES.md](docs/REPRICING_RULES.md).

## Documentation

[ARCHITECTURE](docs/ARCHITECTURE.md) · [REQUIREMENTS](docs/REQUIREMENTS.md) · [AMAZON_API_SETUP](docs/AMAZON_API_SETUP.md) · [DATABASE_SCHEMA](docs/DATABASE_SCHEMA.md) · [SECURITY-ARCHITECTURE](docs/SECURITY-ARCHITECTURE.md) · [REPRICING_RULES](docs/REPRICING_RULES.md) · [TESTING](docs/TESTING.md) · [DEPLOYMENT](docs/DEPLOYMENT.md) · [DEVELOPMENT_PLAN](docs/DEVELOPMENT_PLAN.md) · [PROJECT_STATUS](docs/PROJECT_STATUS.md) · [DECISIONS](docs/DECISIONS.md) · [PORTABILITY](docs/PORTABILITY.md) · [THIRD_PARTY_ASSETS](docs/THIRD_PARTY_ASSETS.md) · [ACCESSIBILITY](docs/ACCESSIBILITY.md)
