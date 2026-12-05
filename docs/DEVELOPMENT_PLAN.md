# Development plan

| Phase | Scope | Status | Estimate |
| --- | --- | --- | --- |
| 0 | SP-API discovery and registration | Profile submitted, awaiting Amazon | Weeks 1–2 |
| 1 | Foundation: app shell, auth with MFA, schema with RLS and audit, simulated data, docs, CI | **Done** (2026-12-04) | Weeks 2–4 |
| 2 | Amazon integration: LWA, sync (listings, FBA inventory, age report, pricing, fees, sales), cost imports (InventoryLab, CSV, Excel), SQS notifications, job framework | Next | Weeks 4–6 |
| 3 | Profit protection: full profit and break-even engine, batch FIFO, lifecycle rules UI, recommendations, monitoring mode | Engine core built early (2026-12-04) | Weeks 6–8 |
| 4 | Repricing automation: approval workflow, price writes with verification, cooldowns, emergency stop wiring, autonomous mode, Amazon Automate Pricing rule management | — | Weeks 8–10 |
| 5 | Aging and clearance: clearance engine, capital recovery, **removal-order submission for approved removals**, liquidation advice | — | Weeks 10–12 |
| 6 | AI analyst, daily email, purchasing intelligence, exception notifications, retention job | — | Weeks 12–14 |
| 7 | Production readiness: full test suites, security review, load test, deploy in monitoring mode, controlled live testing | — | Weeks 14–18 |

Each phase starts with a review (files, dependencies, risks, acceptance criteria) and ends with tests, lint, typecheck, doc updates, a security re-check and a status report.

## Phase 1 acceptance criteria (met)
- [x] Angular app with all sections in navigation, light/dark mode, mobile-friendly layout
- [x] Supabase auth with required two-step verification and idle sign-out
- [x] Normalized schema with RLS, audit log and guard triggers; advisors clean; RLS suite passes
- [x] Simulated inventory visible in Dashboard, Inventory, Batches and Removal Review
- [x] Removal Review: per-item and bulk Approve/Deny, Dispose default, Return to me, quantity, confirmation
- [x] Unit tests, typecheck and build pass; CI defined
- [x] Project docs created
