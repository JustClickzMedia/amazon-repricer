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

## APPROVED 2026-12-06
Amazon (dev-reg-vetting@amazon.com, Sun Dec 6, 1:50 PM ET): "Your request for access to SP-API has been APPROVED", with global marketplace access for the requested roles. Next: register the private app client, self-authorize, and store the credentials (see the owner steps in PROJECT_STATUS).

## Rejection 2026-12-03 and resubmission (2026-12-06)
Amazon (dev-reg-vetting@amazon.com, Dec 3) found the profile not eligible. Two Data Protection Policy questions were the only ones flagged:
1. *Does your organization implement the following network security controls: firewalls, IDS/IPS, anti-virus/anti-malware and network segmentation?*
2. *Does your organization restrict access to Amazon Information based on users' job duties or business functions?*

The earlier answers covered only "API calls come from server-side functions" and "a single administrator account", so they did not address each named control or job-based access. Amazon requires a **new case**: update the Developer Profile at https://sellercentral.amazon.com/developer/register and resubmit. Do not reopen the old case.

Both answers below are backed by `docs/INFORMATION_SECURITY_POLICY.md`. Every statement must be true on the day of submission; see the owner checklist.

### Answer 1: network security controls (Yes)
Yes. Elliottz LLC implements all four controls, documented in our written Information Security Policy (v1.0, 2026-12-06):

1. **Firewalls.** All application traffic passes through the Vercel Firewall (DDoS mitigation and web application firewall) and is served over HTTPS only (TLS 1.2+, HSTS). The database (Supabase on AWS) enforces SSL, and direct database connections are restricted to approved IP addresses. Administrator computers run the operating-system firewall behind a router firewall with no inbound ports open.
2. **IDS/IPS.** Network intrusion detection and prevention is provided by our hosting providers' managed services: Vercel edge firewall and DDoS protection, and Supabase's AWS-hosted infrastructure. At the application level we keep an append-only audit log of every price change, setting change and admin action, and monitor authentication logs and request and error logs. These are reviewed weekly and on any alert. Sign-in is rate-limited, and an emergency stop halts all Amazon API writes.
3. **Anti-virus / anti-malware.** Every administrator device runs Microsoft Defender (or macOS XProtect and Gatekeeper) with real-time protection and automatic updates, plus automatic OS updates, full-disk encryption and screen lock. Code dependencies are scanned automatically (Dependabot), every commit is scanned for secrets, and we deploy only from a reviewed branch.
4. **Network segmentation.** Production Amazon data is in a dedicated database used only for this application, separate from development and from our other businesses. Development and tests use simulated data only. SP-API credentials and calls exist only in server-side functions, never in the browser, code, logs or AI tools. The browser holds only a restricted public key, and every row is filtered by row-level security. Admin consoles are separate accounts protected by MFA.

### Answer 2: access restricted by job duties (Yes)
Yes. Access to Amazon Information is granted on a least-privilege, need-to-know basis according to job function, under our written access control policy:

- **Owner/operator** (pricing and inventory decisions): the only role that can change settings, approve inventory removals, authorize automated pricing or access credentials. Today the owner is the only person with any access.
- **Viewer** (read-only) and **admin** (operational changes, no owner-only actions): roles for any assistant or analyst, assigned only as their job requires. These roles have no access to hosting consoles, credentials or the database directly.
- **Developers and AI development tools:** work only with simulated data. They have no access to production Amazon Information or SP-API credentials.

Roles are enforced in the database with row-level security on every table and owner-only guard triggers, and are tested by an automated role-by-table regression suite. All accounts use multi-factor authentication. Sessions end after 30 minutes of inactivity. Public sign-up is disabled; access is by invitation with a pre-assigned role. Access is reviewed quarterly and when a job changes, removed within 24 hours when no longer needed, and credentials are rotated when anyone with access leaves. The LWA secret is rotated every 180 days.

### Owner checklist before submitting (each makes a statement above true)
- [ ] **Vercel:** turn on two-factor authentication (Account Settings → Authentication). Vercel has been prompting for this.
- [ ] **Supabase account MFA** (Account → Security → Set up MFA): not set up as of 2026-12-06.
- [ ] **GitHub, AWS and Amazon Seller Central:** confirm 2FA/MFA is on.
- [x] **Supabase sign-ups off** (2026-12-06). Create users from Authentication → Users → Add user.
- [x] **Supabase password policy** (2026-12-06): minimum 12, lower/upper/digits/symbols required, leaked-password protection, secure password change, current password required.
- [x] **Supabase database** (2026-12-06): Enforce SSL on; network restrictions "Restrict all access" (no direct Postgres access from the internet; the app's HTTPS APIs are unaffected); connection and disconnection logging on.
- [ ] **Your computer(s):**
  - Windows Security shows Virus & threat protection **on** and Firewall **on**, with BitLocker on (or on a Mac: FileVault on, Firewall on).
  - Automatic updates are on.
  - The screen locks after inactivity.
- [ ] **AI development tools:** once real Amazon data is synced, keep them on non-production data only. Disconnect the Supabase connector from the production project, or use a separate development project.
