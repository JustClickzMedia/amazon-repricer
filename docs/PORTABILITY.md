# Host Portability Standard

Every application Elliottz LLC builds (Kelviz, Riydez, Elliottz Motors and anything new) must be able to move to a different host (Vercel, AWS, Render, Fly.io, Railway, a plain VPS) by changing **configuration, DNS and secrets only, never application code**. Copy this file to `docs/PORTABILITY.md` in each repo and reference it in the repo's `CLAUDE.md`. Like `docs/ACCESSIBILITY.md`, it's a living log: standing rules, a checklist for every change, and **Open items** for anything not yet portable.

Last reviewed: 2026-11-12. Sections 1–6 are the shared standard (keep them identical across repos); sections 7–8 are per app.

## 1. Why

- **No hostage situations.** A price change, outage, policy change or account problem at one provider shouldn't force a rewrite.
- **Cost control.** We can move a workload to wherever it's cheapest when the bill justifies it.
- **Due diligence.** Buyers, partners and enterprise customers ask "what happens if your host goes away?" The answer should be "we redeploy the same container elsewhere."

Using a host's convenient features (preview deployments, managed TLS, CDN) is fine. **Depending** on them is not: every host feature we use must have a documented equivalent elsewhere.

## 2. Standing rules

### Build and run

1. **Every deployable runs on plain Node or as plain static files.**
   - Next.js: `output: "standalone"` in `next.config`, so `node server.js` runs the app anywhere.
   - Angular/SPA: the build is a folder of static files any web server or CDN can serve.
   - APIs/workers: `node dist/main.js` (or equivalent), no host-specific entry point.
2. **Every server has a `Dockerfile`** that builds without secrets, runs as a non-root user, listens on `$PORT`, and has a `HEALTHCHECK`. CI builds the image and boots it on every PR, so it can't silently rot.
3. **Health endpoint.** A cheap `GET /api/health` (web) or `GET /health` (API) that returns `200 {"status":"ok"}` without touching the database or exposing secrets, versions or environment details.
4. **Builds work offline from the package registry.** No build-time downloads from Google Fonts or other CDNs: fonts, icons and images come from npm or the repo (this is also a security/privacy rule).
5. **One runtime by default: Node.js.** Edge/worker runtimes only where there's a measured need, with a Node fallback documented.

### Code and configuration

6. **No hosting SDKs in application code** (`@vercel/*`, `@netlify/*`, host-specific KV/blob/analytics/cron APIs). If one is truly needed, it lives behind **one adapter file** with a host-neutral interface, and it's listed in Open items.
7. **Configuration comes only from environment variables**, validated at startup (Zod), and every variable is listed in `.env.example`. Public (`NEXT_PUBLIC_*`) and secret values are separate; secrets are given at run time, never baked into images. **Never read host-injected variables** (`VERCEL_URL`, `RENDER_EXTERNAL_URL`, …): use our own `APP_URL`-style variable.
8. **Security headers, redirects and rewrites live in the app** (`next.config` `headers()`/`rewrites()`, Helmet in an API), not only in host config files. If a host file is unavoidable (a static SPA), keep a host-neutral copy (e.g. a reverse-proxy config) in the repo and keep both in sync.
9. **Logs go to stdout/stderr.** No host-specific logging APIs. Any log drain can then collect them.
10. **Stateless instances.** Nothing important on local disk; files go to object storage. In-memory state (rate limits, caches, timers) is documented, with the shared store it needs when there's more than one instance.
11. **Scheduled work is an HTTP endpoint or a CLI command** any scheduler can call (cron, Trigger.dev, AWS EventBridge, GitHub Actions), not only a host's cron config.

### Data and vendors

12. **Postgres stays plain Postgres.** Schema lives in SQL migrations in the repo; app code uses standard drivers or the Supabase client through the service layer. Anyone can restore a `pg_dump` elsewhere.
13. **Provider-specific services sit behind one module each:** auth (`lib/supabase/*`), storage, email, payments (Stripe), OCR/AI. Swapping a provider means rewriting that module, not the app.
14. **Region is documented** (section 7) and the app runs in the same region as its database.
15. **CI is host-neutral.** GitHub Actions runs typecheck, lint, tests, build, accessibility, security and container checks, so quality gates don't depend on any host's build system.

## 3. Checklist for every change

- [ ] No new `@vercel/*`, `@netlify/*` or other host SDK import outside an adapter.
- [ ] No new build-time fetch from a CDN; new fonts/icons/images are self-hosted.
- [ ] New config is an env var in `.env.example` and the env schema; nothing reads `VERCEL_*`/`RENDER_*`.
- [ ] New headers, redirects or rewrites are in app code (or in both the host file and the portable copy).
- [ ] New background or scheduled work can be triggered by a plain HTTP call or CLI command.
- [ ] Nothing new written to local disk that needs to survive a restart.
- [ ] The container job in CI still passes.

## 4. Never do this

- Ship a feature that only works on one host without logging it under Open items with the fallback.
- Hard-code a host's URL (`*.vercel.app`, `*.onrender.com`) in code. Use an env var.
- Bake secrets into a Docker image or a static build.
- Rely on a host's dashboard settings that aren't written down in the repo (env var names, regions, headers, rewrites, cron schedules).

## 5. Moving to a new host (runbook)

1. **Pick the target** and region (same region as the database). Typical picks: AWS App Runner, ECS Fargate or Lightsail containers; Render; Fly.io; a VPS with Docker + Caddy.
2. **Build and run the image there** with the same env vars (`.env.example` is the list). Check `/api/health`, then click through sign-in and one main flow on the host's temporary URL.
3. **Update provider settings that know the URL** before the DNS switch: Supabase Auth site URL and redirect URLs; Stripe webhook endpoint (new signing secret); OAuth apps; CSP `connect-src` if any origin changes.
4. **Lower DNS TTL** a day ahead, then point the domain (A/CNAME records at the registrar) at the new host and issue TLS.
5. **Watch** errors, logs and the health check for a day; keep the old host running until then so rollback is a DNS change.
6. **Record the move** in section 7 and the README.

## 6. What stays tied to a vendor (accepted, with an exit path)

Some dependencies are deliberate and are not about hosting. Each has a documented exit:

| Vendor                             | Why we accept it                           | Exit path                                                                                                                                   |
| ---------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase (Postgres, Auth, Storage) | Managed Postgres + RLS + auth in one place | `pg_dump` to any Postgres; Supabase is open source and can be self-hosted; auth/storage isolated in `lib/supabase` and the storage services |
| Stripe                             | Payments                                   | Isolated in the billing module; prices and plans re-validated server-side                                                                   |
| AI/OCR provider                    | Document reading                           | Behind a provider interface (`OcrProvider`)                                                                                                 |
| Domain registrar / DNS             | Required somewhere                         | Domains can be transferred; DNS records are documented                                                                                      |
## 7. This app: Amazon Repricer

**Current hosting (planned):** Vercel Pro for the static web app (functions region `iad1` = AWS us-east-1), Supabase project `amazon-repricer` (`giaxwgyrtmycpmvtxkfc`) in AWS **us-east-1**. AWS SQS (us-east-1) will receive Amazon notifications in Phase 2. Not deployed yet (2026-12-04).

**Deployables:**

| Deployable | Runs as | Health |
| --- | --- | --- |
| `apps/web` | Static files (`apps/web/dist/web/browser`) served by any web server; container = Caddy (`apps/web/Dockerfile`, `apps/web/Caddyfile`) | `GET /health` (Caddy) |
| `apps/api` | `node dist/main.js` (Hono on @hono/node-server); container = `apps/api/Dockerfile` (Debian slim, non-root, `$PORT`, `HEALTHCHECK`) | `GET /health` → `{"status":"ok"}`, no DB |

**Runtime config:** the web build contains no environment values; `config.json` (public Supabase URL + publishable key) is written per environment by `apps/web/scripts/write-config.mjs` or the container entrypoint. API config is validated by `apps/api/src/env.ts`; every variable is in `.env.example`.

**Headers:** API in code (`apps/api/src/app.ts`). Web: `apps/web/Caddyfile` (portable) and `vercel.json` (Vercel), kept identical.

**Entry points:** `apps/api/src/main.ts` (long-running Node server, Docker) and `apps/api/src/index.ts` (default-export fetch handler for serverless hosts, used by Vercel). Both call the same `createApp`; neither imports a host SDK. `apps/api/vercel.json` only holds build commands and the region.

**Scheduled work:** `POST /jobs/reprice` (every 15 minutes), a plain HTTP endpoint protected by `CRON_SECRET`. Triggered by Supabase pg_cron + pg_net (URL and token in Vault); any other scheduler can call it instead (see docs/DEPLOYMENT.md).

**Vercel-specific settings a new host must replace:** `vercel.json` (build command, output directory, SPA rewrite, headers). On other hosts use the web Dockerfile/Caddyfile.

## 8. Open items (Amazon Repricer)

| # | Found | Item | Severity | Status |
| --- | --- | --- | --- | --- |
| 1 | 2026-12-04 | Docker images not built locally (no Docker daemon in the build sandbox). The API's `node dist/main.js` was run and `/health` plus headers were checked | Low | **Done 2026-12-04:** CI `container` job built and booted both images and passed the health and header checks (run 47412099163) |
| 2 | 2026-12-04 | Supabase Auth settings (sign-ups off, redirect URLs, session limits) live in the dashboard, not the repo | Medium | Open: capture in `supabase/config.toml` or a doc once set |
| 3 | 2026-12-04 | Amazon notifications need an AWS SQS queue (vendor-specific by Amazon's design) | Low | Accepted: behind a `NotificationSource` adapter in Phase 2; EventBridge is the alternative |
