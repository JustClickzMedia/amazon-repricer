# Project status

Last updated: 2026-12-04

## Current phase
**Phase 1: Foundation.** Built and verified on simulated data. Next: owner account setup, then Phase 2 (Amazon integration) once SP-API registration is approved.

## Amazon SP-API registration
- Identity verified; private developer profile submitted 2026-12-04; under review (case 23989181521).
- Next after approval: create the private app client → owner self-authorizes → store the LWA client ID, secret and refresh token in the server secret store → record the rotation deadline (180 days).

## Infrastructure
- GitHub: `JustClickzMedia/amazon-repricer`. `main` is the integration branch (created 2026-12-04); the owner still needs to make it the default branch in GitHub settings.
- Supabase: project `amazon-repricer`, ref `giaxwgyrtmycpmvtxkfc`, us-east-1, free tier (upgrade to Pro before real data; security H-3).
- Not deployed to any host yet.

## Phase 1: done and verified
- Monorepo (`apps/web`, `apps/api`, `packages/core`), npm workspaces, CI workflow, Dependabot.
- `packages/core`: cents money helpers, landed cost, lifecycle stages, removal eligibility. 13 unit tests pass.
- Database: 4 migrations applied (core schema, security/RLS/audit, FK indexes, `listing_overview` view). Security advisor: 0 findings. RLS suite: 12/12 pass.
- Simulated seed: 18 listings (10 used books, 8 new items), 19 batches including a newer higher-cost batch on SIM-0012, one SKU missing its cost, 162 days of sales, 4 removal candidates.
- Web app: sign-in (password or emailed link), required TOTP two-step, 30-minute idle sign-out, light/dark/system theme, navigation for all 14 sections, and working Dashboard, Inventory (sort, filter, search, paging, bulk select, column chooser, CSV export), Inventory Batches, **Removal Review** (per-item and bulk Approve/Deny, Dispose default, Return to me, quantity, confirmation dialogs), Activity Log and Settings (protection, loss limits, removal settings, emergency stop). 8 web unit tests pass; production build OK; screens checked in light and dark with no console errors.
- API: Hono server with `/health`, six security headers, fail-closed CORS, Zod env validation, live-writes switch (default off). 5 tests pass; ran with `node dist/main.js` and checked `/health`.
- Docs: README, CLAUDE.md, SECURITY.md, and docs/ (architecture, requirements, schema, security, rules, testing, deployment, plan, decisions, portability, assets).

## Accessibility baseline (2026-12-04, PR from `a11y-baseline`)
- Shared WCAG 2.2 AA standard ported (`docs/ACCESSIBILITY.md`). Skip link, landmarks, page titles, strong focus indicators, idle sign-out warning with Stay signed in, dashboard chart as a real table, error and status announcements, reduced motion, public accessibility statement.
- axe-core scan (`npm run a11y`, CI job `accessibility`): 45 checks, 0 serious or critical issues (first run found 9 distinct issues; all fixed).

## Phase 3 started early (2026-12-04): pricing engine core
Phase 2 waits on Amazon, so the Amazon-independent core of Phase 3 was built first (owner requirement: hands-off repricing, D-017).
- `packages/core/src/profit.ts`: fee model (tiered/whole/minimum referral, fixed fees), net profit, ROI and margin, exact minimum price for a target ROI.
- `packages/core/src/pricing.ts`: `priceListing` (floor, ceiling, target, change/hold/skip with reasons) enforcing guardrails 1–5, 11, 12 and 15. Rules in docs/REPRICING_RULES.md.
- 20 new unit tests (core now 33).
- **Repricing Recommendations screen (2026-12-05)**: read-only preview that runs the engine on the account's data (listings, batches, latest fee estimate and market snapshot, settings, lifecycle rules) and shows change/hold/skip, new price, lowest/highest allowed price, profit and ROI, and the reasons in plain English. Nothing is saved or sent to Amazon. Each item is judged as of its latest market snapshot (how the scheduled job will run it).
- Engine fixes found through the preview: a clearance step could cut more than 3% (now capped, stopping at the featured offer), and clearance could step every hour (now at most once per 24 hours). Core tests: 36; web tests: 13.
- **Scheduled repricing job (2026-12-05)**: `POST /jobs/reprice` on the API runs the engine for every organization and stores actionable results (pending changes, blocked items) without churning identical rows; records each run in `job_runs`; refuses overlapping runs; never calls Amazon (`amazon_writes: 0`). Protected by `CRON_SECRET`. pg_cron calls it every 15 minutes once the URL and secret are stored in Vault (migration applied; it does nothing until then). Row-to-input mapping moved to `packages/core/src/inputs.ts` so the screen and the job share it. API tests: 16; RLS suite: 18/18.
- Not yet: deploying the API (needed before the schedule can reach it), showing stored recommendations and job runs in the app, settings UI for the new pricing limits, executing changes (Phase 4).

## Phase 2 started (2026-12-05): cost import
- **Import costs** screen (Inventory Batches → Import costs): choose a CSV (InventoryLab export or any spreadsheet saved as CSV), columns are matched automatically and can be changed, every row is checked with a plain reason and line number, unknown SKUs are flagged, preview with totals, one-click import with confirmation, recent imports with **Undo**. Sample file download.
- Database computes landed cost itself and imports all-or-nothing (migration applied; RLS suite 24/24).
- Core tests 48 (12 new for parsing and validation); a11y scan 53 checks (new: import page and its preview), 0 serious/critical.
- Still waiting on Amazon: LWA, sync jobs, notifications. Excel import not built (save as CSV).

## Not done / proposed (not built)
- Screens marked "Not built yet" in the app: Strategies, Aging Inventory, Clearance Center, Approval Center, Purchase Analysis, Reports, Amazon Integration.
- Any Amazon API call, Excel import, emails, AI analysis.
- Docker images were not built locally (no Docker daemon); the CI container job built and booted both on 2026-12-04 (all CI jobs green).

## Owner actions needed
1. Create the owner login: Supabase dashboard → Authentication → Users → **Invite user** → `kennethseller07@gmail.com` (that email is pre-invited as owner of the simulated org).
2. Then turn off public sign-ups (Authentication → Sign In / Providers) (security H-1).
3. Answer the open questions: SKU count, used/new mix, current repricer in use, separate SKU per purchase batch?, 180-day removal window OK?, include protected batches in removal review?, return address.

## Next phase (Phase 2) entry criteria
SP-API approved and self-authorized; owner login works with two-step; open questions answered.
