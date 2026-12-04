# Decisions

Significant technical and business decisions with their rationale. Newest last.

| ID | Date | Decision | Why | Alternatives considered |
| --- | --- | --- | --- | --- |
| D-001 | 2026-12-03 | Register as a **private** SP-API seller developer, self-authorized | Single-account internal tool; no OAuth or Appstore listing; no SP-API fees for sellers' own use | Public developer (unnecessary review and OAuth work) |
| D-002 | 2026-12-03 | Request only non-restricted roles: Product Listing, Pricing, Amazon Fulfillment, Selling Partner Insights, Finance and Accounting, Inventory and Order Tracking | Covers every feature; no buyer PII means a lighter review | Adding restricted roles (no use case) |
| D-003 | 2026-12-03 | **Hybrid repricing**: the app owns floors, ceilings and lifecycle; Amazon Automate Pricing may execute real-time matching inside app-set min/max on selected SKUs | Real-time reaction without heavy polling, while all financial rules stay deterministic and ours | Custom only (slower, more API load); Automate Pricing only (blind to cost and age) |
| D-004 | 2026-12-04 | Money as integer **cents**, ratios as **basis points**; minimum prices and per-unit costs round **up** | No floating-point drift; rounding never understates protection | Decimal/numeric in JS (needs a library everywhere) |
| D-005 | 2026-12-04 | Monorepo with npm workspaces: `apps/web`, `apps/api`, `packages/core` | One place for shared deterministic logic used by UI and jobs | Separate repos |
| D-006 | 2026-12-04 | Angular 22 standalone + signals, Angular Material 3, self-hosted Inter and Material Symbols | Owner's stack preference; M3 gives light/dark from one theme via `color-scheme`; no CDN | Tailwind/other UI kits |
| D-007 | 2026-12-04 | Web build is environment-free; public settings come from runtime `/config.json` | The same build runs on any host (portability) and secrets can't leak into it | Angular `environment.ts` per build |
| D-008 | 2026-12-04 | Business rules enforced in the **database** too: guard triggers for removal decisions and autonomous mode, append-only audit, RLS everywhere | The UI can't be the only line of defense; server jobs and future clients get the same rules | UI-only checks |
| D-009 | 2026-12-04 | **Removal review** (owner requirement): suggestions only, per-item Approve/Deny, bulk actions, default removal type **Dispose**, configurable no-sale window (default 180 days) and deny snooze (default 30 days) | Owner wants stagnant stock surfaced but full control over each removal | Automatic removal (rejected by owner) |
| D-010 | 2026-12-04 | Estimated profit uses the **highest landed cost among remaining batches** | One listing price covers all units; protects newer, more expensive batches (spec §7) | Weighted average (can hide a loss on new stock) |
| D-011 | 2026-12-04 | API on **Hono** (Node), deployable as a container or on Vercel through an adapter later | Small, portable, typed; fits the host-portability standard | Express (heavier), Vercel-only functions (lock-in) |
| D-012 | 2026-12-04 | MFA (TOTP) required for every account; client idle sign-out 30 min | Owner/admin security standard; the account can change prices on a live store | Optional MFA |
| D-013 | 2026-12-04 | Membership via invite table + auth trigger; public sign-up to be disabled | A stranger who signs up gets no data; closing sign-up removes the risk entirely | First-user-becomes-owner (unsafe) |
| D-014 | 2026-12-04 | Adopt the shared Elliottz LLC accessibility standard (WCAG 2.2 AA) with an axe-core scan in CI that covers signed-in screens through stand-in sessions and fixtures | Required for every Elliottz LLC product; stand-in data lets CI test signed-in screens without a real account | Scanning public pages only (misses almost the whole app) |
| D-015 | 2026-12-04 | `main` is the integration branch; each phase lands by pull request | Clean history and a place for CI to gate merges | Working directly on phase branches |
