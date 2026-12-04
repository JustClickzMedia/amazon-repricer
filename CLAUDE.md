# CLAUDE.md: working rules for this repo

## Start of every session
1. Read `docs/PROJECT_STATUS.md` (where we are, what's next) and `docs/DECISIONS.md`.
2. Work on one phase at a time (`docs/DEVELOPMENT_PLAN.md`). Before a phase: review files, list dependencies, risks and acceptance criteria. After it: run tests, typecheck and build, update docs, report what is done vs proposed.

## Non-negotiable rules
- **Never make live Amazon changes during development or tests.** Live writes require `SPAPI_LIVE_WRITES_ENABLED=true` on the server plus explicit owner authorization in chat.
- All money is integer cents; ratios are basis points. Financial logic lives in `packages/core` and is deterministic and unit-tested. AI never computes or approves a price.
- Never invent SP-API endpoints, data availability or completed functionality. Check developer-docs.amazon.com first.
- Removal of inventory is suggestion-only until the owner approves each item (guardrail 16). Default removal type is **dispose**.
- Never hardcode or log secrets. Browser config holds public values only.

## Database workflow
Every migration: write `supabase/migrations/<timestamp>_<name>.sql` → apply (Supabase MCP `apply_migration`, project `giaxwgyrtmycpmvtxkfc`) → `get_advisors` (security and performance) → run `supabase/tests/rls_regression.sql` (expects `RLS_SUITE PASS`) → update `docs/DATABASE_SCHEMA.md`.

## Security (required, every phase)
Follow `docs/SECURITY-ARCHITECTURE.md`. Re-check new code against the standing rules, log new findings under Open items, and tell the owner about any new High item immediately.

## Accessibility (required, every session)
`docs/ACCESSIBILITY.md` is the standard: WCAG 2.2 Level AA, shared with every Elliottz LLC product.
- Before calling UI work done: check it against the doc's standing rules, run `npm run build -w packages/core && npm run build -w apps/web && npm run a11y` (CI runs the same scan), and log anything not fixed under Open items.
- Every new screen: a route `title`, `<main id="main-content">` (the shell provides it), real buttons and links, a visible label on every field, `role="alert"` on errors, and Material checkboxes named with `[aria-label]` (not `[attr.aria-label]`). Add new screens to `a11y/scan.mjs`.
- Never add an accessibility overlay or widget, never disable zoom, never claim "fully compliant".

## Portability (required, every session)
Follow `docs/PORTABILITY.md`: no host SDKs outside an adapter, config only from validated env vars listed in `.env.example`, headers in app code (`apps/api/src/app.ts`, `apps/web/Caddyfile` kept in sync with `vercel.json`), scheduled work as plain HTTP endpoints, CI container job must pass.

## Commands
`npm run check` · `npm test` · `npm run a11y` (after a web build; set `CHROME_PATH` to use an installed Chrome) · `npm run start:web` · `npm run dev -w apps/api`
