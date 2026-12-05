# Deployment

Not deployed yet. The app stays in **monitoring mode** after the first deploy.

## Web (Vercel, planned)
1. Import `JustClickzMedia/amazon-repricer` in Vercel (Pro: the Hobby plan is non-commercial only). Root directory: repo root; `vercel.json` sets the build and output.
2. Environment variables (Production): `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, optional `ENVIRONMENT_LABEL`. The build writes `config.json` from them.
3. Supabase → Authentication → URL configuration: site URL and redirect URLs = the Vercel domain.

## Web (any other host)
`docker build -f apps/web/Dockerfile -t repricer-web .` then run with `-e SUPABASE_URL=… -e SUPABASE_PUBLISHABLE_KEY=… -p 8080:8080`. Health: `GET /health`.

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
