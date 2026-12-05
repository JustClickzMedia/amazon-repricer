# Accessibility Standard (all Elliottz LLC sites and apps)

Every website, web app, mobile app (iOS, Android, cross-platform) and customer email we ship (Riydez, Kelviz, Elliottz Motors and anything new) must meet this standard. Copy this file to `docs/ACCESSIBILITY.md` in each repo. It works like `docs/SECURITY-ARCHITECTURE.md` (in Kelviz, `docs/05-SECURITY-NOTES.md`): a living log with standing rules, a checklist for every change, and an **Open items** list for anything not yet fixed.

> Not legal advice. This is an engineering standard built from current law and case trends. Have counsel review the accessibility statement before launch.

Last reviewed: 2026-12-04 (ported from Kelviz `docs/ACCESSIBILITY.md`; sections 1–8 are the shared standard, sections 9–10 are specific to the Amazon Repricer)

## 1. The target: WCAG 2.2 Level AA

**We build to WCAG 2.2 Level AA**, for mobile apps as well as websites (section 3 maps it to iOS and Android). That one target covers every rule we can be measured against:

| Rule | What it requires | Applies to us? |
|---|---|---|
| ADA Title III (U.S. businesses open to the public) | No written technical standard, but courts and settlements use **WCAG 2.1 AA** as the yardstick | Yes, every public-facing site |
| ADA Title II rule (DOJ, 2024) | WCAG 2.1 AA for state and local government websites **and mobile apps**; deadlines moved to April 2027 / April 2028 | Not directly, but it is the benchmark plaintiffs point to |
| California Unruh Act, New York and Florida laws | Turn an ADA violation into money damages (Unruh: **at least $4,000 per violation**, plus fees) | Yes, whenever a California, New York or Florida resident can use the site |
| European Accessibility Act (since June 28, 2025) | EN 301 549 (WCAG 2.1 AA, plus extra requirements for native apps) for e-commerce and similar consumer services sold in the EU, websites and apps alike | Only if we sell to EU consumers and are not a microenterprise (fewer than 10 staff and under EUR 2M) |
| Section 508 | WCAG 2.0 AA for U.S. federal agencies and their contractors | Only if we ever sell to the federal government |

WCAG 2.2 AA includes everything in 2.1 AA (and 2.0 AA), so meeting 2.2 AA satisfies all of the above.

**Why this matters now:** website accessibility suits in U.S. federal court rose 27% in 2025 to 3,117, the highest in three years, and many more are filed in state courts. California, New York, Florida and Illinois account for most of them. Small businesses get demand letters too.

## 2. Standing rules (check every new page, component and email against these)

### Structure and meaning
- [ ] Every page has a unique, descriptive `<title>` and `<html lang="en">` (or the right language).
- [ ] One `<h1>` per page; headings go in order (`h2` under `h1`, no skipped levels for styling).
- [ ] Use landmarks: `<header>`, `<nav>`, `<main>`, `<footer>`. Add a **Skip to main content** link as the first focusable item.
- [ ] Use real elements: `<button>` for actions, `<a href>` for navigation, `<table>` with `<th>` for data. Never a clickable `<div>` or `<span>`.
- [ ] Lists are `<ul>`/`<ol>`; data tables have header cells and a caption or nearby heading.
- [ ] ARIA only when no native element does the job. Wrong ARIA is worse than none.

### Images, icons and media
- [ ] Every meaningful image has `alt` text that says what it shows or does; decorative images use `alt=""`.
- [ ] Icon-only buttons and links have an accessible name (`aria-label` or visually hidden text), for example the sign-out icon, the notifications bell, the menu toggle.
- [ ] Logos: `alt` is the company name. A logo that links home: "Kelviz home".
- [ ] QR codes always come with the same link as text next to them.
- [ ] Charts and diagrams have a text summary or data table nearby.
- [ ] Videos have accurate captions (not just auto-captions); audio-only content has a transcript. Nothing autoplays with sound.

### Color and contrast
- [ ] Body text contrast at least **4.5:1**; large text (24px, or 19px bold) at least **3:1**.
- [ ] Buttons, form-field borders, focus rings and icons that carry meaning: at least **3:1** against what's next to them.
- [ ] Never use color alone to show status or errors (add text or an icon: "Overdue", not just a red dot).
- [ ] Check every theme we ship (light and dark).

### Keyboard and focus
- [ ] Everything works with a keyboard alone: Tab, Shift+Tab, Enter, Space, Escape, and arrow keys in menus.
- [ ] Focus is always visible (never `outline: none` without a clear replacement) and is not hidden behind sticky headers, cookie banners or chat bubbles. *(WCAG 2.2: 2.4.11)*
- [ ] Focus order follows the visual order. No keyboard traps.
- [ ] Dialogs and menus: focus moves into them on open, stays inside while open, and returns to the trigger on close; Escape closes them.
- [ ] Nothing requires dragging; give a click or tap alternative. *(2.2: 2.5.7)*
- [ ] Click and tap targets at least **24 x 24 px**, or spaced so they don't overlap. *(2.2: 2.5.8)*

### Forms, errors and sign-in
- [ ] Every field has a visible `<label>` tied to it. Placeholder text is never the only label.
- [ ] Required fields are marked in text, not just with color or an asterisk alone.
- [ ] Use correct `autocomplete` values (`email`, `name`, `tel`, `street-address`, `one-time-code`, `current-password`, `new-password`).
- [ ] Errors are shown in text next to the field, say how to fix it, and are announced to screen readers (`aria-describedby` + `aria-live` or focus on an error summary).
- [ ] Don't make people re-type information they already gave in the same flow; prefill it or let them pick it. *(2.2: 3.3.7)*
- [ ] **Sign-in can't depend on a memory or puzzle test.** Allow password managers and pasting into password and code fields; no CAPTCHA without an accessible alternative. Two-factor codes: allow paste and `autocomplete="one-time-code"`. *(2.2: 3.3.8)*
- [ ] Before a legal, financial or data-changing submission (signing an agreement, paying, deleting), the user can review and correct it, or undo it.

### Time limits, motion and changes
- [ ] Any time limit (session timeout, idle sign-out) warns the user before it ends and lets them extend it with one simple action. Kelviz's 25-minute idle sign-out with a 2-minute warning and **Stay signed in** (`components/scaffold/idle-session-guard.tsx`) meets this.
- [ ] Moving, blinking or auto-updating content (carousels, tickers) can be paused, and auto-advances only if it can be stopped.
- [ ] Nothing flashes more than 3 times per second.
- [ ] Respect `prefers-reduced-motion`.
- [ ] Status messages ("Saved", "3 results", "Payment failed") are announced without moving focus (`role="status"` / `aria-live="polite"`).

### Layout, zoom and mobile
- [ ] Never disable zoom (no `maximum-scale=1` or `user-scalable=no`).
- [ ] Usable at **200% zoom** and reflows to a **320px-wide** screen without sideways scrolling (except real data tables and maps).
- [ ] Text spacing can be increased (line height 1.5, letter spacing 0.12em) without clipping.
- [ ] Works in portrait and landscape.

### Help and consistency
- [ ] Help (contact link, email, chat) sits in the same place on every page. *(2.2: 3.2.6)*
- [ ] Navigation and repeated components appear in the same order and with the same names across pages.
- [ ] Link text makes sense on its own: "View reconciliation report", not "click here".

### Documents, emails and third parties
- [ ] PDFs we generate (agreements, notices, invoices) are tagged, have a title and reading order, or have an accessible HTML version.
- [ ] HTML emails: real text (not text in images), `alt` on images, a heading structure, sufficient contrast, a `lang` attribute, and a plain-text part.
- [ ] Third-party pieces we embed (Stripe Elements, maps, schedulers, chat) count as ours. Prefer vendors that publish a WCAG 2.1+ AA conformance report (VPAT/ACR) and keep it on file below.

## 3. Mobile apps (iOS, Android, React Native, Flutter)

Apps follow every rule in section 2 that applies to a screen (contrast, labels, errors, time limits, help, sign-in), plus these. A web view inside an app is held to the web rules.

### Screen readers (VoiceOver, TalkBack)
- [ ] Every control and meaningful image has a label, role and state: iOS `accessibilityLabel` / `accessibilityTraits` / `accessibilityValue`; Android `contentDescription` and the right widget role; React Native `accessibilityLabel` / `accessibilityRole` / `accessibilityState`; Flutter `Semantics`. Decorative images are hidden from the screen reader.
- [ ] Reading and swipe order matches the visual order; related items (a card's title, price and button) are grouped so they're read as one.
- [ ] Custom components (sliders, toggles, tabs, bottom sheets) announce what they are and their current value.
- [ ] Screen changes, errors and toasts are announced (iOS `UIAccessibility.post`, Android `announceForAccessibility` / live regions, RN `AccessibilityInfo.announceForAccessibility`).
- [ ] Modals and bottom sheets trap screen-reader focus while open and return it on close.

### Text size and display settings
- [ ] Supports the system text size (iOS Dynamic Type, Android font scale) up to at least **200%** without cut-off, overlapping or truncated text; layouts scroll instead.
- [ ] Respects Bold Text, Increase Contrast, Reduce Motion, Reduce Transparency and dark mode; contrast rules apply in every mode.
- [ ] Works in portrait and landscape unless an orientation is essential.

### Touch and input
- [ ] Touch targets at least **44 x 44 pt** on iOS and **48 x 48 dp** on Android (larger than the web minimum), with space between them.
- [ ] No action needs a complex gesture alone (multi-finger swipes, shake, long-press, drag); give a visible button for the same thing.
- [ ] Works with an external keyboard, iOS Switch Control / Full Keyboard Access and Android Switch Access: everything reachable, focus visible.
- [ ] Haptics or sound are never the only feedback; pair them with on-screen text.
- [ ] Sign-in supports password managers, paste, passkeys and biometrics as options; code fields use iOS `textContentType = .oneTimeCode` / Android `autofillHints` so codes autofill.

### Media and notifications
- [ ] Videos have captions; nothing plays sound automatically.
- [ ] Push notifications make sense when read aloud on their own (no emoji-only or image-only messages).

### Testing apps
- [ ] Automated: iOS `XCUIApplication().performAccessibilityAudit()` in UI tests (Xcode 15+); Android Espresso `AccessibilityChecks.enable()` and Google's Accessibility Scanner; React Native / Flutter: their accessibility lint rules and the platform audits above.
- [ ] Manual, every release: complete the main flows with VoiceOver (iPhone) and TalkBack (Android), at the largest text size, and with an external keyboard.
- [ ] App store listings: describe the accessibility features honestly; never claim full compliance.

## 4. Never do this

- **No accessibility overlays or "one-click compliance" widgets** (accessiBe, UserWay, EqualWeb and similar). They don't fix the code, they often interfere with screen readers, sites using them keep getting sued, and the FTC fined accessiBe $1 million in 2025 for claiming its widget made sites compliant.
- No claim of "fully ADA compliant" or "WCAG certified" in marketing. Say what we target and how to reach us.
- No text baked into images, no color-only meaning, no disabled zoom, no placeholder-only labels, no autoplaying audio, no CAPTCHA without an alternative.

## 5. How we check (every repo)

**Every pull request that touches UI**
- [ ] Run the checklist in section 2 for the changed screens.
- [ ] Automated scan in CI: **axe-core** on key pages and components (Angular: `@axe-core/playwright` or `vitest-axe` in component tests; Next.js: `eslint-plugin-jsx-a11y` plus axe in Playwright). The build fails on serious or critical violations.
- [ ] Keyboard pass of the changed flow: complete it without a mouse.

Automated tools catch only about a third of problems, so manual checks are required.

**Before each release / monthly**
- [ ] Screen reader pass of the main flows (VoiceOver on Mac and iPhone; NVDA on Windows if possible): sign-up, sign-in, CSV import, reconciliation review, tickets, reimbursements, reports and billing.
- [ ] Zoom to 200% and a 320px-wide window; check nothing is cut off or overlapping.
- [ ] Contrast check of any new colors.

**Once a year, and before a major launch**
- [ ] A human audit by an accessibility specialist against WCAG 2.2 AA, with the report kept on file. Fix serious findings within 30 days and log the rest as open items.

## 6. Accessibility statement (required on every site and app)

Publish at `/accessibility` and link it in the footer of every page, next to Privacy and Terms. Mobile apps link to the same page from Settings / About and from the app store listing. Template:

> **Accessibility at [Product]**
> [Product] is committed to making our website and mobile apps usable by everyone, including people with disabilities. We aim to meet the Web Content Accessibility Guidelines (WCAG) 2.2, Level AA.
> **What we do:** we build with accessibility in mind, test with automated tools, keyboard-only use and screen readers, and review our site regularly.
> **Known limitations:** [list any known issues and the date we expect to fix them, or "None known as of [date]."]
> **Need help or found a problem?** Email [accessibility@domain] or call [phone]. Tell us the page and what happened. We reply within 2 business days and will provide the information or service another way while we fix it.
> Last reviewed: [date].

Every report through that channel is logged under **Open items** below, answered within 2 business days, and fixed or given a workaround as quickly as possible. Keep the emails; a prompt, documented response is our best defense.

## 7. Rolling this out to existing sites and apps

1. Add this file to the repo as `docs/ACCESSIBILITY.md` and reference it in the repo's `CLAUDE.md` (or contributor guide). *(Kelviz: done 2026-11-12.)*
2. Run an automated scan (axe or Lighthouse) on every public page and the main signed-in flows, and the platform audits on every app screen; log every finding under Open items.
3. Fix in this order: anything that blocks a task (can't sign up, sign in, import, reconcile, or pay with a keyboard or screen reader), then forms and errors, then contrast and alt text, then everything else.
4. Publish the accessibility statement and the contact channel.
5. Add the CI scan so new problems can't ship.
6. Book the human audit before a public launch or ad campaign.

## 8. Vendor conformance reports on file

| Vendor | Used for | Conformance report (VPAT/ACR) | Checked |
|---|---|---|---|
| Supabase | Auth emails (default invite and sign-in link templates) | | |
| Angular Material | UI components (follows WAI-ARIA patterns; no formal ACR) | n/a | 2026-12-04 |
| Resend | Daily report email (Phase 6) | | |

## 9. Open items (Amazon Repricer)

| # | Found | Issue | Page / screen / component | Severity | Status |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | No manual screen-reader pass yet (VoiceOver on Mac/iPhone, NVDA on Windows) of sign-in, two-step setup, Removal Review approve/deny, Inventory and Settings | Main flows | High | Open: before the app is used by anyone other than the owner |
| 2 | 2026-12-04 | The automated scan uses stand-in data and sessions; it can't catch problems that only appear with real Amazon data (very long titles, many rows) | All signed-in screens | Medium | Open: repeat the 320px and 200% zoom checks by hand once Phase 2 sync is live |
| 3 | 2026-12-04 | Supabase server-side session time-box (security H-2) could end a session without the in-app warning (WCAG 2.2.1) | Every signed-in page | Medium | Open: when setting the time-box, keep it well above the 30-minute idle limit or add a warning for it |
| 4 | 2026-12-04 | Supabase Auth emails (invite, sign-in link) use default templates; not checked against the email rules | Auth emails | Low | Open: review when templates are customized |
| 5 | 2026-12-04 | Human accessibility audit against WCAG 2.2 AA | Whole app | Medium | Open: needed only before any SaaS launch |

## 10. In place (Amazon Repricer, 2026-12-04)

- **Automated scan** (`a11y/scan.mjs`, `npm run a11y`, and the `accessibility` job in CI on every push and PR; Playwright + axe-core): sign-in, accessibility statement, two-step setup, Dashboard, Inventory, Inventory Batches, Removal Review (and its Approve confirmation dialog), Activity Log, Settings and a not-yet-built placeholder screen, each in **light and dark** at **1280px and 320px** (44 checks), plus the idle-warning dialog. It fails on serious or critical WCAG 2.0/2.1/2.2 A/AA issues, a missing or generic page title, sideways page scrolling at 320px, a skip link that isn't the first Tab stop or doesn't move focus to `#main-content`. Signed-in screens are covered by stand-in sessions and fixtures (`a11y/fixtures.mjs`), so no real account or network is needed. First run: 9 distinct blocking issues; 0 now.
- **Fixed on the first run:** row checkboxes in Inventory and Removal Review had no accessible name (`[attr.aria-label]` doesn't reach Material's inner input; now `[aria-label]`). Scrollable table boxes weren't reachable by keyboard; they are now focusable, labelled regions.
- **Skip link and landmarks:** "Skip to main content" is the first focusable element (`app.ts`); it moves focus without changing the URL. Every screen has `<main id="main-content">`; the navigation is a labelled `nav` that marks the current page with `aria-current="page"`.
- **Page titles:** every route has a unique title, "Page · Repricer" (`core/title.strategy.ts`).
- **Focus:** Material strong focus indicators (3px) on every Material control; native links and buttons get a solid 2px ring with an offset. `scroll-padding-top` keeps focused items clear of the sticky toolbar (2.4.11).
- **Idle sign-out warning** (2.2.1): an alert dialog two minutes before the 30-minute idle sign-out, focus on **Stay signed in**, Escape also keeps the session, and the countdown isn't re-announced every second (`layout/idle-warning-dialog.ts`). Scan-tested with a fast-forwarded clock.
- **Dashboard chart** is a real table with a caption and row/column headers; the bars are decorative.
- **Forms and messages:** every field has a visible label; sign-in fields use `autocomplete="username"` / `current-password`; the two-step code uses `one-time-code` and allows paste; the QR code has its key as text beside it. Every error is `role="alert"`; sign-in notices are `role="status"`; Material snack bars announce saves.
- **Status never by color alone:** missing costs say "Missing cost", the needs-review icon has screen-reader text, and negative profit shows a minus sign.
- **Motion:** `prefers-reduced-motion` turns off animations and transitions.
- **Zoom:** never disabled (`index.html` viewport has no `maximum-scale`). `lang="en"` set.
- **Accessibility statement** at `/accessibility` (public, no sign-in), linked from the sign-in and two-step cards and the app's navigation, with an email contact and a 2-business-day reply.
- **Stitch design (2026-12-04):** the sidebar uses plain links with `aria-current` (not a Material list), each 36px tall; the menu button announces "Open navigation menu" with `aria-expanded`; status chips and tile icons are `aria-hidden` beside their text; dashboard tiles are headings with links, and warning tiles pair amber with an icon and a text label. Muted text `#4f5461` on `#f5f6f8` is 7.2:1 and `#aab0bb` on the dark canvas is 8.6:1. The scan stayed at 0 serious or critical issues.
- **Repricing Recommendations (2026-12-05):** decisions are shown as text pills (Change / Hold / Skip), never colour alone; price changes show a signed percentage; the reasons are a list in each row; the filter is a labelled toggle group that scrolls inside its own strip at 320px; the table is a focusable, labelled scroll region.
- **Import costs (2026-12-05):** a native file input with a visible label; numbered step headings; every column select has a visible label (required ones say so); skipped rows are listed in a table with the line number and a plain reason, not shown by colour; confirmations use the accessible dialog; Undo buttons name the file they undo. The scan uploads a test file so the preview and error tables are checked too.
- **Sign-in and two-step (Stitch login design, 2026-12-05):** shared signed-out frame with a skip-link target `<main>`, visible labels above native inputs (44px tall), the show/hide-password control is a real button with a changing name and `aria-pressed`, errors use `role="alert"` and are tied to the field with `aria-describedby`/`aria-invalid` (only the field at fault is marked), and the theme toggle is named. No "keep me signed in" option: the idle sign-out applies to every session.
- **Scan under production CSP (2026-12-05):** the scan serves every page with the Content-Security-Policy from `vercel.json` and fails if the stylesheet does not apply or any CSP violation occurs (an unstyled page broke contrast, focus and layout in production).
- **No overlays or widgets**, and no third-party scripts at all.
