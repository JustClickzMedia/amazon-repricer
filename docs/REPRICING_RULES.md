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
- Net profit = price + shipping revenue − referral − fulfillment − landed cost − allocated storage − other (no double counting of costs already in landed cost). *(built: `profitAt`)*
- ROI = net profit ÷ landed cost × 100; margin = net profit ÷ revenue × 100. *(built: `profitAt`, in basis points)*
- Minimum price for a target ROI: solved against tiered (marginal or whole-price) and minimum referral fees, exact to the cent. *(built: `minPriceForRoi`)* Fees are inputs from Amazon's fee estimate per SKU, never a hard-coded schedule; referral fees round up.

## Pricing engine (`packages/core/src/pricing.ts`, built 2026-12-04)
`priceListing` is a pure function: same input, same answer. It never calls Amazon and never decides whether a change is executed; the job applies the operating mode (monitoring, approval, autonomous). Checks, in order:
1. Emergency stop or repricing off → **skip**. No remaining units → skip. Any remaining batch without a cost → **skip** (guardrail 2).
2. **Cost basis** = most expensive remaining batch, plus the 2% buffer if any cost is estimated (guardrail 12, D-010).
3. **Stage** comes from the *oldest* remaining batch (clearance pressure). **Minimum ROI** = the stage target, never below −loss limit (default −30%, guardrail 3), and never below break-even while *any* batch is protected (guardrail 1).
4. **Floor** = lowest price meeting that ROI, raised to the owner minimum if higher (guardrail 4). **Ceiling** = owner maximum, or the reference price + 25%; if the owner maximum is below the floor, the floor wins and the item is flagged.
5. Price below the floor → **raise to the floor now** (safe direction; no cooldown or step limit).
6. 181+ days (liquidation review) → hold for the owner.
7. Target: profit stages and capital protection **match the featured offer**; clearance stages **step down** by at most 3%, stopping at the featured offer if it is within that step, and **at most once per 24 hours**. Clamped to floor and ceiling.
8. No market data → hold (except a time-based clearance step); **stale data never drives a cut** (guardrail 5); inside the 60-minute **cooldown** → hold; each change is capped at **10%** of the current price.

The floor and ceiling are also what the app pushes to Amazon Automate Pricing as min/max on SKUs Amazon executes (D-003).

## Removal review
- Eligible when units > 0, there is no active snooze, protected batches are excluded unless the setting allows them, and days without sale ≥ the window (default 180). *(built: `removalEligibility`)*
- Removal type per item: **Dispose (default)** or Return to me. Quantity ≤ available units.
- Approve → (later phase) pause repricing → submit `POST_FLAT_FILE_FBA_CREATE_REMOVAL` with the chosen disposition → record the feed result; FBM sets quantity to 0. Deny → snooze (default 30 days).
