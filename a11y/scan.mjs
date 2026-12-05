// Accessibility scan (docs/ACCESSIBILITY.md §5). Serves the production web build,
// stands in for Supabase with fixtures (no network, no real account), and checks
// every screen in light and dark mode, at desktop width and at 320px:
//   * axe-core against WCAG 2.0/2.1/2.2 A and AA, failing on serious or critical issues
//   * a descriptive page title
//   * no page-level horizontal scrolling at 320px (data tables scroll inside their own box)
//   * "Skip to main content" is the first Tab stop
//   * pages are served with the production Content-Security-Policy from vercel.json, and the
//     global stylesheet must actually apply under it (no CSP-blocked inline script tricks)
// Usage: npm run build -w packages/core && npm run build -w apps/web && npm run a11y
// Set CHROME_PATH to use an installed Chrome/Chromium.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { audit, batches, candidates, feeRows, listingRows, listings, market, settings } from './fixtures.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, '..', 'apps', 'web', 'dist', 'web', 'browser');
const REF = 'a11yscan';
const SUPABASE = `https://${REF}.supabase.co`;
// Production CSP (vercel.json), so anything the policy would block in production fails here too.
const vercel = JSON.parse(await readFile(join(here, '..', 'vercel.json'), 'utf8'));
const CSP = vercel.headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy').value;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.json': 'application/json' };

// ---------- static server with SPA fallback ----------
const server = createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://x').pathname;
  if (path === '/config.json') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ supabaseUrl: SUPABASE, supabasePublishableKey: 'sb_publishable_a11y_scan_placeholder', idleSignOutMinutes: 30, environmentLabel: '' }));
  }
  let file = normalize(join(dist, path));
  if (!file.startsWith(dist)) return res.writeHead(403).end();
  try {
    if (!(await stat(file)).isFile()) throw new Error('dir');
  } catch {
    file = join(dist, 'index.html');
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-security-policy': CSP });
  res.end(await readFile(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// ---------- fake sessions ----------
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function session(aal, factors) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const sub = '40000000-0000-4000-8000-000000000001';
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, aud: 'authenticated', role: 'authenticated', exp, aal, amr: [{ method: aal === 'aal2' ? 'totp' : 'password', timestamp: exp - 3600 }], email: 'owner@example.test' })}.sig`;
  const user = { id: sub, aud: 'authenticated', role: 'authenticated', email: 'owner@example.test', factors, app_metadata: {}, user_metadata: {} };
  return { access_token: jwt, refresh_token: 'r', expires_at: exp, expires_in: 3600, token_type: 'bearer', user };
}
const verified = session('aal2', [{ id: 'f1', status: 'verified', factor_type: 'totp', friendly_name: 'app' }]);
const enrolling = session('aal1', []);
const qr = `data:image/svg+xml;utf-8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#fff"/><rect x="20" y="20" width="60" height="60"/></svg>')}`;

async function fakeSupabase(route) {
  const url = route.request().url();
  const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  if (url.includes('/rest/v1/cost_imports')) return json([{ id: 'imp-1', file_name: 'november-costs.csv', inserted_count: 4, filled_count: 1, created_at: '2026-12-01T15:00:00Z', undone_at: null }]);
  if (url.includes('/rest/v1/listing_overview')) return json(listings);
  if (url.includes('/rest/v1/listings?')) return json(listingRows);
  if (url.includes('/rest/v1/fee_estimates')) return json(feeRows);
  if (url.includes('/rest/v1/pricing_snapshots')) return json(market);
  if (url.includes('/rest/v1/lifecycle_rules')) return json([]);
  if (url.includes('/rest/v1/removal_candidates')) return json(url.includes('status=eq.pending') ? candidates : []);
  if (url.includes('/rest/v1/application_settings')) return json(settings);
  if (url.includes('/rest/v1/inventory_batches')) return json(batches);
  if (url.includes('/rest/v1/audit_logs')) return json(audit);
  if (url.includes('/auth/v1/user')) return json(enrolling.user);
  if (url.includes('/auth/v1/factors')) return json({ id: 'f-new', type: 'totp', friendly_name: 'Authenticator app', totp: { qr_code: qr, secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/x' } });
  return json({});
}

// ---------- pages ----------
const signedIn = ['dashboard', 'inventory', 'batches', 'removal-review', 'activity', 'settings', 'recommendations', 'batches/import'];
const cases = [
  { path: '/login', auth: null, title: 'Sign in · RepriceRight' },
  { path: '/accessibility', auth: null, title: 'Accessibility · RepriceRight' },
  { path: '/two-step', auth: enrolling, title: 'Two-step verification · RepriceRight' },
  ...signedIn.map((p) => ({ path: `/${p}`, auth: verified, title: null })),
  { path: '/removal-review', auth: verified, title: null, action: 'approve-dialog' },
  { path: '/batches/import', auth: verified, title: null, action: 'import-preview' },
];

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const failures = [];
let checked = 0;

for (const scheme of ['light', 'dark']) {
  for (const width of [1280, 320]) {
    for (const c of cases) {
      const ctx = await browser.newContext({ colorScheme: scheme, viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      if (c.auth) await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(c.auth)]);
      await ctx.route(`${SUPABASE}/**`, fakeSupabase);
      const page = await ctx.newPage();
      const label = `${c.path}${c.action ? ` (${c.action})` : ''} [${scheme}, ${width}px]`;
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
      await page.goto(base + c.path, { waitUntil: 'networkidle' });
      await page.waitForSelector('#main-content', { timeout: 10_000 }).catch(() => errors.push('no #main-content landmark'));
      await page.waitForTimeout(400);

      if (c.action === 'approve-dialog') {
        await page.getByRole('button', { name: 'Approve', exact: true }).first().click();
        await page.getByRole('dialog').waitFor();
      }
      if (c.action === 'import-preview') {
        // A file with good rows, a bad row and an unknown SKU, so both tables render.
        const csv = 'SKU,Qty,Cost,Date\nSIM-0001,2,3.50,11/20/2026\nSIM-0002,x,1.00,\nNOPE-1,1,1.00,\n';
        await page.setInputFiles('#cost-file', { name: 'costs.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
        await page.getByRole('heading', { name: '3. Check and import' }).waitFor();
      }

      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      for (const v of result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')) {
        failures.push(`${label}: ${v.id} (${v.impact}) – ${v.help} – ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
      }

      // The global stylesheet must be active (not left as media="print" by a blocked onload swap).
      const cssOff = await page.evaluate(() => [...document.styleSheets].some((s) => s.href && /styles-.*\.css$/.test(s.href) && s.media.mediaText === 'print'));
      if (cssOff) failures.push(`${label}: global stylesheet is not applied (media=print left in place)`);
      const cspErrors = errors.filter((e) => /Content Security Policy/i.test(e));
      if (cspErrors.length) failures.push(`${label}: CSP violation: ${cspErrors[0]}`);

      const title = await page.title();
      if (c.title ? title !== c.title : !/ · RepriceRight$/.test(title) || title === 'RepriceRight') failures.push(`${label}: weak page title "${title}"`);

      if (width === 320 && !c.action) {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (overflow > 1) failures.push(`${label}: page scrolls sideways by ${overflow}px at 320px`);
      }

      if (!c.action) {
        // Fresh load, nothing clicked: the very first Tab must reach the skip link.
        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForSelector('#main-content', { timeout: 10_000 }).catch(() => undefined);
        await page.keyboard.press('Tab');
        const first = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
        if (first !== 'Skip to main content') failures.push(`${label}: first Tab stop is "${first}", expected the skip link`);
        await page.keyboard.press('Enter');
        const target = await page.evaluate(() => document.activeElement?.id ?? '');
        if (target !== 'main-content') failures.push(`${label}: skip link moved focus to "${target}", expected #main-content`);
        if (page.url() !== base + c.path) failures.push(`${label}: skip link navigated away to ${page.url()}`);
      }

      for (const e of errors) failures.push(`${label}: ${e}`);
      checked++;
      await ctx.close();
    }
  }
}

// Idle sign-out warning (WCAG 2.2.1): appears 2 minutes before sign-out, focus on
// "Stay signed in", passes axe, and Escape keeps the session.
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(verified)]);
  await ctx.route(`${SUPABASE}/**`, fakeSupabase);
  await ctx.clock.install();
  const page = await ctx.newPage();
  await page.goto(base + '/dashboard', { waitUntil: 'networkidle' });
  await page.clock.fastForward('28:05');
  const dialog = page.getByRole('alertdialog');
  try {
    await dialog.waitFor({ timeout: 5000 });
    await page.clock.runFor(1000); // let the dialog finish opening (animations run on the fake clock)
    const focused = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
    if (focused !== 'Stay signed in') failures.push(`idle warning: focus is on "${focused}", expected "Stay signed in"`);
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    for (const v of r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')) failures.push(`idle warning: ${v.id} – ${v.help}`);
    await page.keyboard.press('Escape');
    await page.clock.runFor(1000);
    await dialog.waitFor({ state: 'detached', timeout: 5000 });
    if (!page.url().endsWith('/dashboard')) failures.push('idle warning: Escape did not keep the session');
  } catch (e) {
    failures.push(`idle warning: ${e.message.split('\n')[0]}`);
  }
  checked++;
  await ctx.close();
}

await browser.close();
server.close();

if (failures.length) {
  console.error(`Accessibility scan: ${failures.length} blocking issue(s) across ${checked} page checks\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`Accessibility scan passed: ${checked} page checks (light/dark × 1280/320px), 0 serious or critical issues.`);
