# Development plan

| Phase | Scope | Status | Estimate |
| --- | --- | --- | --- |
| 0 | SP-API discovery and registration | Profile submitted, awaiting Amazon | Weeks 1–2 |
| 1 | Foundation: app shell, auth with MFA, schema with RLS and audit, simulated data, docs, CI | **Done** (2026-12-04) | Weeks 2–4 |
| 2 | Amazon integration: LWA, sync (listings, FBA inventory, age report, pricing, fees, sales), cost imports (InventoryLab, CSV, Excel), SQS notifications, job framework | **In progress**: CSV cost import and job framework done; Amazon parts wait on approval | Weeks 4–6 |
| 3 | Profit protection: full profit and break-even engine, batch FIFO, lifecycle rules UI, recommendations, monitoring mode | Engine, preview screen and record-only job built early (2026-12-04/05) | Weeks 6–8 |
| 4 | Repricing automation: approval workflow, price writes with verification, cooldowns, emergency stop wiring, autonomous mode, Amazon Automate Pricing rule management | — | Weeks 8–10 |
| 5 | Aging and clearance: clearance engine, capital recovery, **removal-order submission for approved removals**, liquidation advice | — | Weeks 10–12 |
| 6 | AI analyst, daily email, purchasing intelligence, exception notifications, retention job | — | Weeks 12–14 |
| 7 | Production readiness: full test suites, security review, load test, deploy in monitoring mode, controlled live testing | — | Weeks 14–18 |

Each phase starts with a review (files, dependencies, risks, acceptance criteria) and ends with tests, lint, typecheck, doc updates, a security re-check and a status report.

## Phase 2 review (2026-12-05)
**Split:** work that needs Amazon (LWA token exchange, report and API sync, fee estimates, SQS notifications) waits for the developer profile approval. Work that does not (cost import, job framework) is built first.

**Dependencies:** Amazon approval and the owner's self-authorization (refresh token stored on the server only); an AWS account and SQS queue for notifications; a deployed API (host still to be chosen); the owner's cost data (InventoryLab export or spreadsheet).

**Risks:** wrong costs give wrong floors (mitigated: the database computes landed cost, every import can be undone, rows are checked before saving); SP-API throttling (token bucket per operation); report formats changing (parse by header name, fail loudly); FBA inventory not matching imported "units in stock" (the sync will own quantities; imports own costs).

**Acceptance criteria:**
- [x] CSV import: column matching, per-row errors with line numbers, preview, all-or-nothing save, undo, 5 MB / 5,000-row limits, landed cost computed server-side, owner/admin only (2026-12-05).
- [x] Job framework: plain HTTP job endpoint with a secret, run log, no overlapping runs, pg_cron schedule (2026-12-05).
- [ ] LWA token refresh with the secret only on the server; SP-API client with per-operation rate limits; no endpoint used that is not in developer-docs.amazon.com.
- [ ] Sync: listings, FBA inventory and age (GET_FBA_INVENTORY_PLANNING_DATA), competitive pricing, fee estimates, sales; each a job writing snapshots.
- [ ] ANY_OFFER_CHANGED and PRICING_HEALTH notifications via SQS.
- [ ] Excel (.xlsx) import (currently: save as CSV).

## Phase 1 acceptance criteria (met)
- [x] Angular app with all sections in navigation, light/dark mode, mobile-friendly layout
- [x] Supabase auth with required two-step verification and idle sign-out
- [x] Normalized schema with RLS, audit log and guard triggers; advisors clean; RLS suite passes
- [x] Simulated inventory visible in Dashboard, Inventory, Batches and Removal Review
- [x] Removal Review: per-item and bulk Approve/Deny, Dispose default, Return to me, quantity, confirmation
- [x] Unit tests, typecheck and build pass; CI defined
- [x] Project docs created
