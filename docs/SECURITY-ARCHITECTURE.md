# Security architecture

Living log. Reviewed at every phase gate. Findings get fixed in the same pass when possible; otherwise they go under **Open items**, which is the pre-launch punch list. Launch (Phase 7) requires an empty Open items list or a written decision for each remaining item.

Last reviewed: 2026-12-04 (Phase 1).

## 1. Standing rules

### Authentication & sessions
- Supabase Auth (email + password, or emailed sign-in link). Sign-in links use `shouldCreateUser: false`; accounts are created by invitation only (`apps/web/src/app/core/auth.service.ts`).
- **Two-step verification (TOTP) is required for every account.** The route guard blocks the app until the session is AAL2 (`core/guards.ts`, `pages/two-step.ts`).
- Client idle sign-out after 30 minutes (configurable 5–240) (`auth.service.ts`). Server-side session time-box and inactivity timeout must be set in Supabase Auth → **open item H-2**.
- Sign-in errors use one message for all failures, so the form never reveals whether an account exists.
- API token verification (signature, exp, issuer, audience; anon key rejected as a user) arrives with the first authenticated API route in Phase 2 → open item M-1.

### Authorization & multi-tenancy
- Every tenant table has `org_id` and RLS enabled (`supabase/migrations/…_security_rls_audit.sql`). Members read their org; owner/admin edit owner-supplied data; synced tables and the audit log are server-write only.
- Helper functions `private.is_member` / `private.has_role` are SECURITY DEFINER in the non-public `private` schema with `search_path = ''`.
- Guard triggers enforce business rules in the database, not just the UI:
  - `guard_removal_decision`: users can only move pending → approved/denied, the decider and time are stamped server-side, decisions are final, and submission states are server-only.
  - `guard_settings`: only the owner can enable autonomous mode, and the authorization is stamped.
- `anon` has no table privileges.
- RLS regression suite: `supabase/tests/rls_regression.sql` (24 checks across owner, outsider, anon, cost import and the server job path) must print `RLS_SUITE PASS` after every migration.
- Recommendations are server-write only: members can read them; users cannot insert (checked by the suite).

### Input validation & injection
- Supabase client uses parameterized PostgREST queries only; no SQL is built from strings.
- Database CHECK constraints cover prices > 0, quantities, bps ranges and ASIN format; money is bigint cents.
- Settings form validates ranges client-side; the DB re-validates with CHECK constraints.
- CSV export neutralizes formula injection (`= + - @ tab CR` prefixed with `'`) (`apps/web/src/app/core/csv.ts`, tested).
- **Cost import** (`packages/core/src/cost-import.ts`, `pages/cost-import.ts`, migration `…_cost_import.sql`): the file is read in the browser and never uploaded or stored; `.csv` only, 5 MB and 5,000-row limits, rejected if it contains NUL bytes or is not valid UTF-8 (the CSV equivalent of a magic-byte check); every row is validated (amounts, dates, quantities, SKU length) before sending. The database re-validates in `import_cost_batches` (SECURITY INVOKER, so RLS applies; explicit owner/admin check; unknown SKU, future date, zero cost or bad quantities abort the whole import) and **computes landed cost itself** in the `inventory_batches_compute_costs` trigger, ignoring any value the client sends. Every import is logged in `cost_imports` (audited) and can be undone. Excel files are not accepted yet (no parser library added).

### Secrets
- `.env` is gitignored; `.env.example` lists every variable. API env is validated by Zod and error messages name variables, never values (`apps/api/src/env.ts`).
- Browser config (`config.json`) is public-only. Both the generator and the app refuse a `service_role` or `sb_secret_` key.
- SP-API LWA secrets will live only on the server (Supabase Vault or host secret store); never in the browser, logs or AI prompts. They rotate every 180 days; the app will track the deadline.
- `SPAPI_LIVE_WRITES_ENABLED` defaults to false and cannot be enabled in tests (guardrail 9).
- **Secret key use (justified):** the scheduled job (`apps/api/src/jobs/supabase-store.ts`) uses `SUPABASE_SECRET_KEY` because it acts for every organization with no signed-in user. It bypasses RLS, so every query filters by `org_id` explicitly; it reads only pricing inputs and writes only `repricing_recommendations` and `job_runs`.
- **Job endpoints** (`POST /jobs/reprice`) require `Authorization: Bearer <CRON_SECRET>` (32+ chars), compared in constant time (`bearerMatches` in `apps/api/src/app.ts`). Missing secret → 503 (fails closed). Responses carry counts only, no listing data.
- **Scheduler secrets** (the job URL and the same `CRON_SECRET`) live in Supabase Vault (`reprice_job_url`, `cron_secret`), read at call time by `private.trigger_reprice_job()` (SECURITY DEFINER, `search_path = ''`, execute revoked from public/anon/authenticated). It only calls `https://` URLs and does nothing until both secrets exist.

### Payments
- Not applicable (no payments in this app). Revisit if it becomes SaaS.

### Rate limiting
- SP-API calls will go through a token-bucket limiter per operation (Phase 2).
- The job endpoint is protected by `CRON_SECRET` rather than a rate limiter; overlapping runs are refused by the `job_runs_one_running_idx` unique index, and stuck runs are failed after 30 minutes.
- Supabase Auth rate limits are default; confirm in dashboard → open item L-1.

### HTTP headers / CORS / CSP
- API: CSP `default-src 'none'`, HSTS, nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy (`apps/api/src/app.ts`, tested). CORS uses an explicit allowlist and fails closed.
- Web: the same six headers in `apps/web/Caddyfile` and `vercel.json` (kept in sync). CSP tradeoff: `style-src 'unsafe-inline'` is required by Angular Material's runtime styles. `img-src data:` is needed for the locally generated MFA QR code. `connect-src` allows `*.supabase.co` only.

### Error handling
- UI shows plain messages; details go to the console or server logs only. The API returns `{"error":"Something went wrong"}` and logs the path and message server-side.

### Audit logging
- Trigger `private.audit_row` records insert/update/delete with actor, org, before/after JSON on listings, batches, lifecycle rules, recommendations, price history, removal candidates, suppliers, settings and memberships.
- `audit_logs` is append-only: a trigger blocks update/delete and privileges are revoked, including from `service_role`.
- Failure behavior: an audit insert failure aborts the whole change (same transaction). That is intentional.

### PII & retention
- No buyer PII is requested (no restricted SP-API roles). Stored personal data: the owner's email (Supabase Auth) and, later, a return address for removal orders.
- Retention policy (draft): snapshots 400 days, audit log 7 years, job runs 90 days → open item M-3 (scheduled cleanup job).

### Legal & compliance
- Fonts and icons are self-hosted from npm (`@fontsource-variable/inter`, `material-symbols`); the build contains no CDN URLs (checked in CI). Licenses: `docs/THIRD_PARTY_ASSETS.md`.
- No tracking scripts anywhere; the app is private and authenticated. Verified 2026-12-04: a fresh load of the sign-in page contacts only the app's own origin.
- Privacy Policy and Terms are not needed while the app is private to one owner. Required before any SaaS launch → open item L-2.

### Supply chain
- CI: typecheck, tests, build, bundle secret scan, CDN scan, `npm audit --omit=dev --audit-level=high`, gitleaks, container build-and-boot (`.github/workflows/ci.yml`). Dependabot weekly.
- Root `SECURITY.md` gives the disclosure contact.
- Backups/PITR: needs Supabase Pro before production, plus a verified test restore → open item H-3.

## 2. Open items (complete before launch)

### High
- **H-1 Disable public sign-ups in Supabase Auth.** Evidence: the project was created 2026-12-04 with default Auth settings. RLS already gives a stranger's account zero data, but sign-ups should be closed. _Fix:_ Supabase dashboard → Authentication → Sign In / Providers → turn off "Allow new users to sign up"; invite the owner from Authentication → Users → Invite.
- **H-2 Server-side session limits.** Evidence: Auth session defaults. _Fix:_ set a time-box (e.g. 12 h) and an inactivity timeout (e.g. 1 h) in Authentication → Sessions (needs Pro).
- **H-3 Backups.** Evidence: the free tier has no PITR. _Fix:_ upgrade to Pro before real data, enable daily backups, run and record a test restore.

### Medium
- **M-1 API JWT verification** for the first authenticated route (Phase 2). _Fix:_ verify with Supabase JWKS; reject the anon role; add tests.
- **M-3 Data retention job.** _Fix:_ scheduled cleanup endpoint plus a pg_cron schedule (Phase 6).
- **M-4 Cross-tenant foreign-key consistency.** Child rows' `org_id` is not yet enforced to match the parent's. Fine for a single tenant. _Fix:_ composite FKs `(id, org_id)` before any multi-tenant use.

### Low
- **L-1** Confirm Supabase Auth rate limits. _Fix:_ review Authentication → Rate Limits.
- **L-2** Privacy Policy and Terms before any SaaS launch.

## 3. Pre-production quick check (before every production deploy)
- [ ] RLS on for every table and `rls_regression.sql` prints PASS
- [ ] `get_advisors` security returns no findings
- [ ] Build grep finds no `service_role`, `sb_secret_`, `sk_live_`, `whsec_` values
- [ ] No CDN URLs in index.html/CSS; a fresh load contacts only the app origin and `*.supabase.co`
- [ ] Six security headers present on web and API; CORS allowlist set
- [ ] `SPAPI_LIVE_WRITES_ENABLED` matches the intended state

## 4. Reviewed and fixed already
- **2026-12-04** Supabase security advisor: 0 findings after the core schema and RLS migrations (verified with `get_advisors`).
- **2026-12-04** RLS suite run live against the project: 12/12 pass (outsider sees nothing, owner cannot set server-only removal states, decisions are final, audit log cannot be deleted, synced tables are server-only, autonomous mode is stamped, anon is denied). The run rolled back.
- **2026-12-04** Performance advisor flagged 11 unindexed foreign keys; fixed in `…_fk_indexes.sql`.
- **2026-12-04** Web build scanned: no CDN URLs; the only secret-pattern matches are the app's own guard strings and a library constant, not keys.

- **2026-12-05** Scheduled repricing job and pg_cron schedule (`…_reprice_schedule.sql`): security advisor 0 findings; performance advisor only INFO "unused index" (no traffic yet). RLS suite 18/18 pass live (new: recommendations server-only, trigger function not callable by users, job write pattern, no overlapping runs, scheduler is a no-op until configured, schedule present). Rolled back.

- **2026-12-05** M-2 (upload validation) closed by the cost import design above: no file storage (so no bucket), browser-side text check and limits, row validation in core (tested), and server-side re-validation and landed-cost computation. Advisors: security 0 findings; performance INFO only. RLS suite 24/24 live (new: outsider cannot import, import fills unknown costs and inserts new batches, landed cost computed server-side, an unknown SKU rolls back the whole import, a client-sent landed cost is ignored, undo). Rolled back.

- **2026-12-05** Production site (www.repriceright.com) rendered unstyled: Angular's critical-CSS inlining loads the global stylesheet as `media="print"` and switches it on with an inline script, which our CSP (`script-src 'self'`) correctly blocks. Fixed by turning off `inlineCritical` in `apps/web/angular.json` (the stylesheet is now a normal `<link>`), not by loosening the CSP. The a11y scan now serves pages with the production CSP from `vercel.json` and fails on any CSP violation or an unapplied global stylesheet; it reproduced the bug before the fix and passes after.

- **2026-12-06** SP-API developer profile rejected (Dec 3) on two Data Protection Policy questions: network security controls (firewalls, IDS/IPS, anti-malware, segmentation) and access restricted by job duties. Wrote `docs/INFORMATION_SECURITY_POLICY.md` and revised answers (`docs/AMAZON_API_SETUP.md`). Owner must enable before resubmitting: Vercel 2FA, sign-ups off, Supabase SSL enforcement and network restrictions, and device firewall/anti-malware/disk encryption checks. New standing rule: AI and development tools never get production Amazon data.

## 5. Standing practice
- Every migration: `apply_migration` → `get_advisors` → RLS suite → update docs.
- After any AI-generated UI change, run the self-hosting audit: "Host all fonts, icon libraries, scripts and stylesheets locally… list anything else that still sends visitors' data to a third party before consent." Log findings here.
- Every phase is checked against these standing rules before it is called done.
