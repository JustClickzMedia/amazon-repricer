# Information Security Policy — Elliottz LLC (RepriceRight)

Version 1.0 · Effective 2026-12-06 · Owner: Kenneth Elliott (Managing Member, security owner)
Review: every 6 months, after any security incident, and before any new person or vendor gets access.

This policy covers the RepriceRight application (www.repriceright.com), the systems it runs on, and every device used to administer it. "Amazon Information" means any data obtained from Amazon through the Selling Partner API (SP-API) or Seller Central. The technical detail behind each control is in `docs/SECURITY-ARCHITECTURE.md`.

## 1. Scope and data
- RepriceRight is a private application used only for Elliottz LLC's own seller account.
- It does not request, receive or store buyer personal information (no restricted roles, no Restricted Data Tokens).
- Amazon Information stored: our own listings, inventory and inventory age, pricing and competitive pricing for our ASINs, fee estimates, our own financial transactions and aggregate sales.

## 2. Network security controls

### 2.1 Firewalls
- **Application edge:** all web and API traffic passes through the Vercel Firewall (platform DDoS mitigation and web application firewall) before reaching application code. Only HTTPS (TLS 1.2+) is served; HTTP is redirected; HSTS is set.
- **Database:** Supabase (hosted on AWS) is reached only over TLS. SSL enforcement is on. Direct Postgres connections are limited to approved IP addresses by Supabase Network Restrictions. Application access goes through the authenticated Data API, where row-level security applies.
- **Administrator devices:** the operating system firewall (Windows Defender Firewall or macOS Application Firewall) is on, and devices sit behind a router firewall with no inbound ports forwarded.

### 2.2 Intrusion detection and prevention (IDS/IPS)
- **Network:** network-level detection and prevention is provided by our hosting providers' managed security services: Vercel's edge firewall and DDoS protection, and Supabase's AWS-hosted infrastructure monitoring.
- **Application:** at the application level, we monitor and review:
  - an append-only audit log of every price change, setting change, removal decision and sign-in-related admin action
  - Supabase authentication logs (failed and new sign-ins)
  - Vercel request and error logs
- **Review cadence:** logs are reviewed weekly, and immediately after any alert.
- **Automatic responses:**
  - Rate limits apply to sign-in.
  - An emergency stop halts all Amazon writes.
  - Before any live price change is enabled, the pricing job also pauses itself after repeated errors.

### 2.3 Anti-virus and anti-malware
- Every device used to administer RepriceRight runs the operating system's built-in protection, with automatic updates:
  - Windows: Microsoft Defender Antivirus, real-time protection on
  - macOS: XProtect and Gatekeeper
- Devices also keep automatic OS updates and full-disk encryption on (BitLocker or FileVault), and lock the screen after inactivity.
- **Source code:** all dependency updates go through automated scanning:
  - GitHub Dependabot
  - a secret scan (gitleaks) on every commit
  - CI tests

  Code is deployed only from the reviewed `main` branch.

### 2.4 Network segmentation
- **Production separated from development:** production data lives in a dedicated Supabase project used only for this application, separate from all other businesses' systems. Development and automated tests use simulated data only and never hold Amazon Information.
- **Credentials and SP-API calls stay server-side:** SP-API calls and the LWA client secret and refresh token exist only in server-side functions and encrypted environment storage. They never reach the browser, the source code, logs or AI tools.
- **Restricted database access:** the browser holds only a public, restricted key. Every row is filtered by organization and role through row-level security. The service-role key is used only by the scheduled server job.
- **Locked-down administration:** administrative interfaces (Supabase, Vercel, GitHub, AWS) are separate accounts, protected by multi-factor authentication.

## 3. Access control by job duties (least privilege)

### 3.1 Principle
Access to Amazon Information is granted only to people whose job requires it, at the lowest level that job needs, and is removed when it is no longer needed.

### 3.2 Roles
| Job function | Who | Access |
| --- | --- | --- |
| Owner / operator (pricing and inventory decisions) | Kenneth Elliott | Application role **owner**. The only person who can:<ul><li>change settings</li><li>approve removals</li><li>authorize autonomous pricing</li><li>see secrets (stored in his password manager)</li></ul>Administrator of Supabase, Vercel, GitHub and AWS, with MFA. |
| Assistant / analyst (if ever added) | none today | Application role **viewer** (read-only, no settings, no approvals) or **admin** (operational changes, no owner-only actions) as the job requires. No access to hosting consoles, secrets or the database directly. |
| Developers and AI development tools | none with production access | Work only with simulated data in non-production environments. No access to production Amazon Information, SP-API credentials or production consoles. |

### 3.3 Enforcement
- **Database:** roles are enforced in the database by row-level security on every table (`private.is_member`, `private.has_role`). Owner-only actions are additionally guarded by database triggers. A regression suite tests every role against every table after each change.
- **Sign-in:**
  - Every account uses multi-factor authentication.
  - Sessions end after 30 minutes of inactivity.
  - Public sign-up is disabled; accounts are created by invitation with a pre-assigned role.

### 3.4 Lifecycle
- **New access:** granted only by the owner, for a named person, with the role their job requires, and recorded in the audit log.
- **Reviews:** quarterly and whenever someone's job changes; unused or excessive access is removed.
- **Departure:** access is removed within 24 hours of someone leaving or no longer needing it, and any secret they could have seen is rotated.

## 4. Passwords and credentials
- **Password requirements:** every password that protects Amazon Information or the systems holding it is at least 12 characters long and includes a special character. This covers:
  - the application
  - Seller Central
  - Supabase, Vercel, GitHub and AWS
  - administrator devices

  The application enforces this in Supabase Auth (minimum length 12; lower-case, upper-case, digits and symbols required).
- **MFA:** required on every account above.
- **Expiry and rotation:** passwords expire after 365 days at most, and are changed at least once a year (each January, tracked in the owner's calendar). They are also changed immediately if compromise is suspected.
- **Password managers:** passwords are generated and stored in a password manager, never reused, and never shared.
- **Secrets:** the LWA client secret is rotated every 180 days, and immediately if exposure is suspected. Secrets are stored only in encrypted server-side environment storage and the password manager. They are never put in source code, public repositories, email or chat, and never hard-coded.

## 5. Incident response
**Roles:**
- **Incident lead and Amazon contact:** Kenneth Elliott. He decides containment, notifies Amazon and approves recovery.
- **Hosting providers (Vercel, Supabase):** contacted for logs and support.

**Review:** this plan is reviewed every 6 months.

If a security incident involving Amazon Information is suspected:
1. Contain it: emergency stop, revoke and rotate credentials, block the access path.
2. Notify Amazon at security@amazon.com within 24 hours of detection.
3. Investigate and fix the cause.
4. Record the incident in `docs/SECURITY-ARCHITECTURE.md`.

## 6. Retention
- Amazon Information is kept only as long as it is needed for pricing and accounting.
- It is deleted when the seller account is closed or on Amazon's request.
- Backups follow the database provider's retention.
