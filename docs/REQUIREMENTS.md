# Requirements

The source specification is the owner's "Amazon Intelligent Inventory Lifecycle Repricing Agent" brief (sections 1–27). This file records the requirement set and every change since.

## Core objectives
Maximize profit and turnover, protect capital during the protection period (default 90 days), recover capital after it, avoid unnecessary losses and price wars, and improve future buying decisions. Success is measured by profitability, inventory turnover, capital recovered, less aged inventory and better purchasing.

## Functional areas (spec section → phase)
| Area | Spec § | Phase |
| --- | --- | --- |
| SP-API registration and integration | 4, 5 | 0, 2 |
| Acquisition costs and imports (InventoryLab, CSV, Excel, manual, bulk) | 6 | 2 |
| Inventory batches, FIFO, protection of newer stock | 7 | 1 (schema), 3 |
| Lifecycle repricing engine (configurable bands and overrides) | 8 | 3 |
| Profit engine (break-even and ROI targets, max-loss price) | 9 | 3 |
| Competitive engine (cooldowns, oscillation limits) | 10 | 3–4 |
| Aging and clearance engine | 11 | 5 |
| AI inventory analyst (optional, advisory only) | 12 | 6 |
| Monitoring / approval / autonomous modes (default monitoring) | 13 | 1 (setting), 4 |
| Dashboard, navigation, tables, product detail | 14–16 | 1+ |
| Daily email report | 17 | 6 |
| Background jobs | 18 | 2+ |
| Security and guardrails 1–15 | 20–21 | every phase |
| Purchasing intelligence | 22 | 6 |

## Owner changes after the spec
| Date | Requirement |
| --- | --- |
| 2026-12-04 | **Removal review.** SKUs with no sale within a configurable window (default 180 days; counted from the last sale, or from the available date if never sold) are shown in a Removal Review queue. **Nothing is removed automatically.** Each item has Approve and Deny buttons (bulk too). Guardrail 16: never create a removal order or delete a listing without the owner's per-item approval. |
| 2026-12-04 | Each removal item has a required **removal type**: *Dispose* or *Return to me*, changeable per item or in bulk before approving, with the estimated fee for each shown side by side. |
| 2026-12-04 | **Hands-off repricing.** Repricing must run on its own without the owner opening the website. In autonomous mode the server runs on a schedule (pg_cron calling protected `/jobs/*` endpoints) plus Amazon price-change notifications, and changes prices within the rules and floors with no per-change click. The website is only for one-time setup, exceptions (missing costs, items that hit a floor) and removal approvals, which stay manual (guardrail 16). Turning autonomous mode on is a one-time, owner-only switch (guardrail 7); the emergency stop turns it off. The daily email report (§17) is how the owner sees what changed. |
| 2026-12-04 | The default removal type is **Dispose** (changeable in Settings). |

## Open questions (owner)
Active SKU count; used/new mix; any current repricer; separate SKU per purchase batch?; removal window confirmation; include protected batches in removal review?; return address.
