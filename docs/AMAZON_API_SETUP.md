# Amazon SP-API setup

Last updated: 2026-12-04

## Registration status
- [x] Solution Provider Portal account linked to the Elliottz seller account (US); the login is the only administrator.
- [x] Solution type: "Build applications that use SP APIs" (sandbox apps allowed).
- [x] Identity verified by the owner.
- [x] Private Solution Provider profile submitted 2026-12-04. **Under review**, case 23989181521.
- [ ] Amazon approval (no fixed timeline; answer any case questions promptly, since unanswered cases are closed).
- [ ] Add a new app client: private, SP-API, same roles.
- [ ] Owner self-authorizes; copies the client ID, client secret and refresh token straight into the server secret store / password manager.
- [ ] Record the LWA secret rotation date (every 180 days; Amazon warns 90 days ahead; the old secret stops working 7 days after rotation; the refresh token is unchanged).

## Roles requested (no restricted roles)
Product Listing · Pricing · Amazon Fulfillment · Selling Partner Insights · Finance and Accounting · Inventory and Order Tracking.

## Submitted answers (summary)
- Data access: Private Solution Provider. Business activity: third-party FBA seller (mostly used books plus retail/online-arbitrage goods); SP-API used only for our own account; no buyer PII.
- Use case: sync listings, FBA inventory and age; competitive pricing and notifications; fees and our own transactions for profit/ROI; aggregate sales velocity; account/marketplace info; update our own prices within our min/max and manage Automate Pricing rules. Validation before submission, a person approves strategies.
- Outside parties: hosting providers acting for us (Supabase, Vercel); optional Anthropic Claude API gets non-PII product/pricing summaries if the AI feature is enabled.
- External sources of Amazon information: none; SP-API and our own Seller Central reports only. Our own purchase-cost exports (InventoryLab or spreadsheets) are imported.
- The yes/no security attestations were answered by the owner.

## Feature-to-API map (verified against developer-docs.amazon.com, 2026-12-03)
| Feature | Operation | Default rate |
| --- | --- | --- |
| Competitive summary (featured offer, lowest offers) | Product Pricing v2022-05-01 `getCompetitiveSummary` (20 ASINs/batch) | 0.033/s |
| Featured offer expected price (**new condition only**) | `getFeaturedOfferExpectedPriceBatch` (40 SKUs) | 0.033/s |
| Used-condition offers (books) | Product Pricing v0 `getItemOffersBatch` | check live header |
| Real-time changes | Notifications `ANY_OFFER_CHANGED`, `PRICING_HEALTH` → AWS SQS | event |
| Listings, price, title, image | Reports `GET_MERCHANT_LISTINGS_ALL_DATA`; Listings Items `getListingsItem` | async; 5/s |
| FBA inventory | FBA Inventory `getInventorySummaries` (nextToken expires in 30 s) | 2/s |
| Age, storage, aged surcharge | Reports `GET_FBA_INVENTORY_PLANNING_DATA` | async, daily |
| Fees | Product Fees `getMyFeesEstimates` (20/batch) | 0.5/s |
| Sales | Order reports; Sales `getOrderMetrics` | async; 0.5/s |
| Realized fees and payouts | Finances v2024-06-19 `listTransactions` (48 h lag, 180-day window) | 0.5/s |
| Price updates | Listings Items `patchListingsItem` (`purchasable_offer`), `VALIDATION_PREVIEW` first | 5/s (1/s preview) |
| Automate Pricing rules and min/max | `patchListingsItem`: `automated_pricing_merchandising_rule_plan`, `minimum/maximum_seller_allowed_price` | 5/s |
| **Removal orders (owner-approved only)** | Feeds `POST_FLAT_FILE_FBA_CREATE_REMOVAL` (Amazon Fulfillment role; `RemovalDisposition`); static sandbox scenarios available | feed |

## Credentials handling
Never in the repo, browser, logs or AI prompts. Server env vars: `SPAPI_LWA_CLIENT_ID`, `SPAPI_LWA_CLIENT_SECRET`, `SPAPI_LWA_REFRESH_TOKEN`, `SPAPI_LWA_SECRET_ROTATE_BY`. Live writes additionally require `SPAPI_LIVE_WRITES_ENABLED=true`.
