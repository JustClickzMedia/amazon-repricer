# Repricing rules and guardrails

## Mandatory guardrails
1. Never knowingly sell below break-even during the protection period.
2. Never automatically reprice a SKU with an unknown or unverified acquisition cost.
3. Never exceed the approved loss limit (default proposal: 30% of landed cost; needs owner approval).
4. Never override owner-defined minimum prices.
5. Never use stale or incomplete pricing data for risky price changes.
6. Never let AI bypass deterministic financial controls.
7. Never enable autonomous pricing automatically (DB-enforced: owner-only and stamped).
8. Never execute duplicate price updates (unique idempotency key).
9. Never make live Amazon changes in development or automated tests (`SPAPI_LIVE_WRITES_ENABLED`, refused in tests).
10. Keep a complete audit trail (append-only `audit_logs`).
11. Pause automated repricing when critical data is unavailable.
12. Protect newer inventory batches from premature liquidation (floor follows the most expensive remaining batch).
13. Prevent conflicting Amazon or third-party repricing rules (the app is the only rule owner per SKU).
14. Verify each submitted price against the resulting listing state.
15. Emergency stop immediately blocks new automated price changes and removal submissions.
16. **Never create a removal order or delete a listing without the owner's per-item approval** (owner requirement 2026-12-04; DB-enforced).

## Default lifecycle bands (configurable)
| Age (days) | Stage | Min target ROI |
| --- | --- | --- |
| 0–30 | Maximum profitability | 30% |
| 31–60 | Competitive profitability | 15% |
| 61–90 | Capital protection | 0% |
| 91–120 | Controlled clearance | −10% |
| 121–150 | Aggressive clearance | −20% |
| 151–180 | Capital recovery | −30% |
| 181+ | Liquidation review | Owner-defined |

Other defaults: protection period 90 days; maximum cut 3% per daily clearance review; price-change cooldown 60 minutes; safety buffer 2% for uncertain costs.

## Formulas (implemented in packages/core as they are built)
- Landed cost per unit = (purchase + tax + shipping + prep + labeling + inbound freight + other − discounts) ÷ quantity, rounded **up**. *(built)*
- Net profit = price + shipping revenue − referral − fulfillment − landed cost − allocated storage − other (no double counting of costs already in landed cost). *(Phase 3)*
- ROI = net profit ÷ landed cost × 100; margin = net profit ÷ revenue × 100. *(Phase 3)*
- Minimum price for a target ROI: solved against tiered and minimum referral fees, rounded up to the cent. *(Phase 3)*

## Removal review
- Eligible when units > 0, there is no active snooze, protected batches are excluded unless the setting allows them, and days without sale ≥ the window (default 180). *(built: `removalEligibility`)*
- Removal type per item: **Dispose (default)** or Return to me. Quantity ≤ available units.
- Approve → (later phase) pause repricing → submit `POST_FLAT_FILE_FBA_CREATE_REMOVAL` with the chosen disposition → record the feed result; FBM sets quantity to 0. Deny → snooze (default 30 days).
