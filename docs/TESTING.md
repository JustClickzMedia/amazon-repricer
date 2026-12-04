# Testing

| Suite | Command | Covers |
| --- | --- | --- |
| Core (Vitest) | `npm test -w packages/core` | Cents parsing, round-up division, landed cost, lifecycle boundaries and validation, protection period, removal eligibility (13 tests) |
| Web (Angular unit-test + Vitest) | `npm test -w apps/web` | Runtime config validation (rejects secret keys), CSV formula-injection protection, formatting, navigation (8 tests) |
| API (Vitest) | `npm test -w apps/api` | Health, six security headers, fail-closed CORS, live writes off by default and refused in tests, env errors without values (5 tests) |
| Accessibility (Playwright + axe-core) | `npm run a11y` after a web build | 10 screens × light/dark × 1280/320px plus the idle-warning dialog (45 checks): WCAG 2.2 AA serious/critical, page titles, 320px reflow, skip link |
| Database RLS | Run `supabase/tests/rls_regression.sql` | 12 role × table checks; must print `RLS_SUITE PASS`. Rolls back |
| CI | `.github/workflows/ci.yml` | All of the above plus build, bundle secret scan, CDN scan, npm audit, gitleaks, container build-and-boot |

## Simulated data
`supabase/seed.sql`: 18 listings (10 used books, 8 new), mixed-age batches, one missing cost, a newer higher-cost batch on the same SKU, 90 days of sales, removal candidates. ASINs start with `SIM`. No live Amazon data.

## Rules
- No test may call live Amazon endpoints. SP-API clients will be tested with recorded fixtures and Amazon's static sandbox, which does not support every production flow.
- Planned suites (from spec §23): profit and break-even variations, fee tiers, lifecycle transitions, mixed-age batches, max-loss enforcement, approval workflows, API failures and rate limits, duplicate jobs, stale data, price reconciliation, emergency stop.
