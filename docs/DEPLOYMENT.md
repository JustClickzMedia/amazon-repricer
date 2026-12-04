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

## Database
Apply `supabase/migrations/*` in order, run `get_advisors`, then run `supabase/tests/rls_regression.sql`. Do **not** load `seed.sql` in production.

## Pre-production checklist
See docs/SECURITY-ARCHITECTURE.md §3 and docs/PORTABILITY.md §3.
