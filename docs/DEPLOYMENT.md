# Deployment

Not deployed yet. The app stays in **monitoring mode** after the first deploy.

## Web (Vercel, planned)
1. Import `JustClickzMedia/amazon-repricer` in Vercel (Pro: the Hobby plan is non-commercial only). Root directory: repo root; `vercel.json` sets the build and output.
2. Environment variables (Production): `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, optional `ENVIRONMENT_LABEL`. The build writes `config.json` from them.
3. Supabase → Authentication → URL configuration: site URL and redirect URLs = the Vercel domain.

## Web (any other host)
`docker build -f apps/web/Dockerfile -t repricer-web .` then run with `-e SUPABASE_URL=… -e SUPABASE_PUBLISHABLE_KEY=… -p 8080:8080`. Health: `GET /health`.

## Vercel (production, chosen 2026-12-05: Pro, team Just Clickz Media)
Team plan: **Hobby** for now (owner's choice 2026-12-05; Vercel's Hobby terms are for non-commercial use, move to Pro before relying on it commercially).

Two projects from the same repo, both deploying `main`, Node 24.x, region `iad1` (same as Supabase us-east-1):
- **amazon-repricer** (web): **https://www.repriceright.com** (custom domain, registered at GoDaddy; GoDaddy DNS: `A @ 216.198.79.1`, `CNAME www cbd58e6a2d7d50b2.vercel-dns-017.com.`; `repriceright.com` redirects 308 to `www`). Vercel address: https://amazon-repricer-five.vercel.app (live 2026-12-05; production branch `main`; verified: 200, six security headers, publishable key only, no third-party requests). Repo root, uses the root `vercel.json` (static Angular build, SPA rewrite, six security headers). Env: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (public), `ENVIRONMENT_LABEL`.
- **amazon-repricer-api** (API): root directory `apps/api`, uses `apps/api/vercel.json` (installs and builds from the repo root so `@repricer/core` is built first). Vercel runs `apps/api/src/index.ts` (the Hono app as the default export; no Vercel SDK). Env: `NODE_ENV=production`, `APP_URL`, `CORS_ALLOWED_ORIGINS` (the web URL), `SUPABASE_URL`, and the secrets `SUPABASE_SECRET_KEY` and `CRON_SECRET` (type *sensitive*, entered by the owner, never in the repo or chat). Both `vercel.json` files install with `npm ci --include=dev`: with `NODE_ENV=production` set, a plain `npm ci` skips devDependencies, so `tsc` is missing and the build fails (first API deploy, 2026-12-06).
- Moving off Vercel: the same code runs as the Docker images (`apps/web/Dockerfile`, `apps/api/Dockerfile`); see docs/PORTABILITY.md.

## API (Phase 2+)
`docker build -f apps/api/Dockerfile -t repricer-api .`, then run with the secrets from `.env.example` given at run time. Same region as Supabase (us-east-1). Health: `GET /health`.

### Turning on scheduled repricing
1. Generate a secret of 40+ random characters and set it as `CRON_SECRET` on the API host (with `SUPABASE_URL` and `SUPABASE_SECRET_KEY`).
2. In the Supabase SQL editor, store the API's job URL and the same secret in Vault (never in a migration or the repo):
   `select vault.create_secret('https://<api-host>/jobs/reprice', 'reprice_job_url');`
   `select vault.create_secret('<CRON_SECRET>', 'cron_secret');`
3. Within 15 minutes `job_runs` shows a `reprice` row with status `succeeded`. Check `cron.job_run_details` and `net._http_response` if not.
4. To pause scheduling without touching prices: `select cron.unschedule('reprice-every-15-min');` The emergency stop in Settings also makes every run record nothing.
5. Any other scheduler (GitHub Actions, system cron) can call `POST /jobs/reprice` with the same bearer token instead.

## Database
Apply `supabase/migrations/*` in order, run `get_advisors`, then run `supabase/tests/rls_regression.sql`. Do **not** load `seed.sql` in production.

## Pre-production checklist
See docs/SECURITY-ARCHITECTURE.md §3 and docs/PORTABILITY.md §3.
