import { mkdirSync } from 'node:fs';
mkdirSync('test-results', { recursive: true });
// Synthetic session/network fixtures only. No hosted account or budget writes.
// Use a fixed frontend build and the existing bounded browser-review launcher.
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ ...(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {}), headless: true, chromiumSandbox: true });
const base = process.env.SAVINGS_REVIEW_ORIGIN || 'http://127.0.0.1:8796';
const user = { id: 'resume-review', name: 'Review', username: 'review', role: 'admin', banned: 0 };
const fixture = () => ({ schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 14, activeMonth: '2026-11', lines: [{ id: 'item', name: 'Review item', section: 'Spending', group: '', favorite: false, carryover: false, openingCents: 0, startMonth: '2026-11' }], plans: { '2026-11': { item: 10000 } }, transactions: [] });
const opened = [];
async function setup(width = 390, clock = true) {
  const context = await browser.newContext({ viewport: { width, height: 850 } }); opened.push(context);
  const page = await context.newPage(); page.setDefaultTimeout(12000);
  if (clock) await page.clock.install({ time: new Date('2026-11-11T12:00:00Z') });
  await page.addInitScript(() => {
    let visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', { get: () => visibility });
    window.reviewVisibility = value => { visibility = value; document.dispatchEvent(new Event('visibilitychange')); };
  });
  const data = { budget: fixture(), version: 1, sessions: 0, configs: 0, budgetReads: 0, mode: 'ok', configFails: false, held: null, posts: [], blockSave: false, signedOut: false, errors: [] };
  page.on('pageerror', error => data.errors.push(error.message));
  // Catch-all blocks any unexpected real API call, including on hosted reviews.
  await page.route('**/api/**', route => route.abort('failed'));
  await page.route('**/api/config', route => { data.configs++; return route.fulfill({ status: data.configFails ? 503 : 200, json: data.configFails ? { error: 'Synthetic outage' } : { mode: 'accounts', sessionDays: 14 } }); });
  await page.route('**/api/session', route => {
    data.sessions++;
    if (data.mode === 'hold' || data.mode === 'timeout') { data.held = route; return; }
    if (data.mode === 'network') return route.abort('failed');
    if (data.mode === 'missing-user') return route.fulfill({ json: {} });
    if (data.mode === 'bad-json') return route.fulfill({ body: 'broken', contentType: 'application/json' });
    if (data.mode === 'unavailable') return route.fulfill({ status: 503, json: { error: 'Synthetic outage' } });
    if (data.mode === 'denied' || data.signedOut) return route.fulfill({ status: data.mode === 'denied' ? 403 : 401, json: { error: 'Sign in' } });
    return route.fulfill({ json: { user, sessionDays: 14 } });
  });
  await page.route('**/api/budget', route => {
    if (route.request().method() === 'GET') { data.budgetReads++; return route.fulfill({ json: { budget: data.budget, version: data.version } }); }
    const body = route.request().postDataJSON(); data.posts.push(body);
    if (data.blockSave) return route.abort('failed');
    data.budget = body.budget; data.version++;
    return route.fulfill({ json: { version: data.version } });
  });
  await page.route('**/api/auth/sign-out', route => { data.signedOut = true; return route.fulfill({ json: {} }); });
  await page.route('**/api/auth/sign-in/username', route => { data.signedOut = false; return route.fulfill({ json: {} }); });
  return { page, data, context };
}
const wake = page => page.evaluate(() => { window.reviewVisibility('visible'); window.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event('online')); window.dispatchEvent(new Event('pageshow')); });
const waitFor = async (condition, limit = 12000) => { const started = Date.now(); while (!condition()) { if (Date.now() - started > limit) throw new Error('Synthetic request condition timed out'); await new Promise(resolve => setTimeout(resolve, 25)); } };
try {
  for (const width of [1440, 390, 320]) {
    const { page: p, data: d, context } = await setup(width);
    await p.goto(base + '/#/budget/item/item?month=2026-11'); await p.locator('#item-detail-title').waitFor();
    await p.locator('button.detail-option').filter({ hasText: 'Edit plan' }).click();
    const name = p.getByRole('dialog', { name: 'Edit Item' }).getByLabel('Name', { exact: true }); await name.fill('Draft survives phone sleep');
    await p.evaluate(() => { window.reviewForm = document.querySelector('#item-form'); window.reviewVisibility('hidden'); });
    const beforeHidden = d.sessions; await p.clock.runFor(61000); assert.equal(d.sessions, beforeHidden, 'hidden timers do not check sessions');
    d.mode = 'hold'; const beforeWake = d.sessions; await wake(p); await waitFor(() => !!d.held);
    assert.equal(d.sessions, beforeWake + 1, 'wake event burst shares one request');
    await wake(p); assert.equal(d.sessions, beforeWake + 1);
    d.mode = 'ok'; const response = p.waitForResponse(response => response.url().endsWith('/api/session') && response.status() === 503);
    await d.held.fulfill({ status: 503, json: { error: 'Synthetic resume failure' } }); d.held = null; await response;
    await p.clock.runFor(1500); await waitFor(() => d.sessions === beforeWake + 2);
    assert.equal(await name.inputValue(), 'Draft survives phone sleep');
    assert.equal(await p.evaluate(() => window.reviewForm === document.querySelector('#item-form') && window.reviewForm.isConnected), true);
    assert.equal(d.budgetReads, 1, 'transient check must not remount/reload budget'); assert.equal(d.configs, 1, 'background checks reuse installation mode');
    // Exhaust short retries: remain ready and recover later on online/visibility.
    d.mode = 'network'; await wake(p); await p.clock.runFor(100); await p.clock.runFor(1200); await p.clock.runFor(3500);
    assert.equal(await name.inputValue(), 'Draft survives phone sleep');
    d.mode = 'bad-json'; await wake(p); await p.clock.runFor(100); assert.equal(await name.inputValue(), 'Draft survives phone sleep');
    d.mode = 'missing-user'; await wake(p); await p.clock.runFor(100); assert.equal(await name.inputValue(), 'Draft survives phone sleep');
    d.mode = 'ok'; await wake(p); await p.clock.runFor(100);
    assert.equal(await p.getByRole('heading', { name: 'Sign in', exact: true }).count(), 0);
    await p.screenshot({ path: `test-results/session-resume-${width}.png` });
    // Accepted expiry still unmounts protected content; pending budget stays recoverable.
    await p.getByRole('dialog').getByRole('button', { name: 'Back to item details', exact: true }).count().then(async count => {
      if (count) await p.getByRole('dialog').getByRole('button', { name: 'Back to item details', exact: true }).click();
      else await p.keyboard.press('Escape');
    });
    d.blockSave = true; await p.getByRole('textbox', { name: 'Item note', exact: true }).fill('Unsaved note retained across expiry'); await p.clock.runFor(500);
    await p.getByRole('heading', { name: 'Budget not saved yet', exact: true }).waitFor();
    const stored = await p.evaluate(() => localStorage.getItem('household-budget-unsaved:resume-review')); assert.ok(stored);
    d.signedOut = true; await wake(p); await p.getByRole('heading', { name: 'Sign in', exact: true }).waitFor();
    assert.equal(await p.locator('.budget-main:visible').count(), 0); assert.equal(await p.evaluate(() => localStorage.getItem('household-budget-unsaved:resume-review')), stored);
    await p.getByLabel('Username', { exact: true }).fill('review'); await p.getByLabel('Password', { exact: true }).fill('synthetic-password');
    await p.getByRole('button', { name: 'Sign in', exact: true }).click(); await p.getByRole('heading', { name: 'Recover unsaved changes', exact: true }).waitFor();
    assert.equal(await p.getByRole('textbox', { name: 'Item note', exact: true }).inputValue(), 'Unsaved note retained across expiry');
    d.mode = 'denied'; await wake(p); await p.getByRole('heading', { name: 'Sign in', exact: true }).waitFor();
    assert.deepEqual(d.errors, []); await context.close(); console.log(`PASS ${width}: resume/network/503/malformed recovery, single flight, hidden skip, open form retained, 401/403 enforcement, persisted draft after re-login`);
  }
  // Failed first load keeps listeners; reconnection clears the stale Retry screen.
  {
    const { page: p, data: d, context } = await setup(); d.configFails = true;
    await p.goto(base); await p.getByRole('button', { name: 'Retry', exact: true }).waitFor();
    d.configFails = false; await wake(p); await p.locator('.budget-main').waitFor(); assert.equal(await p.getByRole('button', { name: 'Retry', exact: true }).count(), 0);
    // A pre-sign-out check cannot be reused as the post-sign-out verification.
    await p.goto(base + '/#/settings/profile'); await p.getByRole('button', { name: 'Sign out', exact: true }).waitFor();
    d.mode = 'hold'; await wake(p); await waitFor(() => !!d.held); const before = d.sessions;
    await p.getByRole('button', { name: 'Sign out', exact: true }).click(); await waitFor(() => d.signedOut);
    d.mode = 'ok'; await d.held.fulfill({ json: { user, sessionDays: 14 } }); d.held = null;
    await p.getByRole('heading', { name: 'Sign in', exact: true }).waitFor(); assert.equal(d.sessions, before + 1);
    assert.deepEqual(d.errors, []); await context.close(); console.log('PASS initial connection recovery and post-mutation fresh session check');
  }
  // Exercise the actual 15s AbortSignal timeout, not just a failed mock response.
  {
    const { page: p, data: d, context } = await setup(390, false);
    await p.goto(base + '/#/budget/item/item?month=2026-11'); await p.locator('#item-detail-title').waitFor();
    await p.locator('button.detail-option').filter({ hasText: 'Edit plan' }).click(); const name = p.getByRole('dialog').getByLabel('Name', { exact: true }); await name.fill('Timeout draft');
    d.mode = 'timeout'; await wake(p); await waitFor(() => !!d.held); const before = d.sessions;
    // The held request times out; the automatic retry uses a recovered network.
    d.mode = 'ok'; await waitFor(() => d.sessions > before, 19000);
    assert.equal(await name.inputValue(), 'Timeout draft'); assert.equal(d.budgetReads, 1); assert.deepEqual(d.errors, []);
    await context.close(); console.log('PASS actual request timeout preserves the open draft and retries automatically');
  }
} finally { for (const context of opened) await context.close().catch(() => {}); await browser.close(); }
