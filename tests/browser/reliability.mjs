import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
await mkdir('test-results', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, headless: true, chromiumSandbox: true });
const budget = { schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 14, activeMonth: '2026-11', lines: [], plans: { '2026-11': {} }, transactions: [] };
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    page.setDefaultTimeout(10000);
    let configs = 0, sessions = 0, polls = 0, denied = false, version = 1;
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/**', route => { assert.equal(route.request().method(), 'GET'); return route.abort(); });
    await page.route('**/api/config', route => { configs++; return route.fulfill({ json: { mode: 'accounts', sessionDays: 14 } }); });
    await page.route('**/api/session', route => { sessions++; return route.fulfill(denied ? { status: 403, json: {} } : { json: { user: { id: 'review', name: 'Review', username: 'review', role: 'admin' }, sessionDays: 14 } }); });
    await page.route('**/api/budget', route => {
      const known = route.request().headers()['x-budget-version']; if (known) polls++;
      return route.fulfill({ json: known === String(version) ? { unchanged: true, version } : { budget, version } });
    });
    await page.goto('http://127.0.0.1:4179');
    await page.locator('.budget-main').waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(() => true);
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(configs, 1); assert.ok(sessions >= 2); assert.ok(polls >= 1);
    const before = polls;
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
    await new Promise(resolve => setTimeout(resolve, 100)); assert.equal(polls, before);
    version = 2; budget.currency = 'EUR';
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForFunction(() => document.body.textContent.includes('€'));
    await page.route('**/assets/organization-*.js', route => route.abort());
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: /Budget organization/ }).click();
    await page.getByRole('heading', { name: 'This screen could not load' }).waitFor();
    assert.equal(await page.locator('nav').count() > 0, true);
    await page.screenshot({ path: `test-results/recovery-${width}.png` });
    await page.unroute('**/assets/organization-*.js');
    await page.getByRole('button', { name: 'Reload screen', exact: true }).click();
    await page.getByRole('heading', { name: 'This screen could not load' }).waitFor({ state: 'hidden' });
    await page.locator('.organization-panel').waitFor();
    await page.getByRole('button', { name: 'Back to Settings' }).click();
    await page.getByRole('button', { name: /Export data/ }).click();
    await page.getByRole('button', { name: 'Retry recovery points' }).waitFor();
    await page.route('**/api/budget/backups', route => route.fulfill({ json: { backups: [] } }));
    await page.route('**/api/budget/revisions', route => route.fulfill({ json: { revisions: [] } }));
    await page.getByRole('button', { name: 'Retry recovery points' }).click();
    await page.getByRole('button', { name: 'Retry recovery points' }).waitFor({ state: 'hidden' });
    await page.route('**/api/users', route => route.fulfill({ json: { users: [] } }));
    await page.goto('http://127.0.0.1:4179/#/settings/users');
    await page.getByRole('heading', { name: 'Add household user' }).waitFor();
    await page.goto('http://127.0.0.1:4179/#/settings/onboarding');
    await page.getByRole('heading', { name: 'A good start, for everyone' }).waitFor();
    denied = true;
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.getByRole('heading', { name: 'Sign in', exact: true }).waitFor();
    // React catches failed imports: no uncaught page errors or empty root.
    assert.deepEqual(errors, []);
    await page.close(); console.log(`PASS reliability ${width}: cached config, live session checks, conditional/hidden polling, lazy failure/reload, recovery retry`);
  }
  const setup = await browser.newPage();
  await setup.route('**/api/**', route => route.abort());
  await setup.route('**/api/config', route => route.fulfill({ json: { mode: 'accounts', sessionDays: 14, setupRequired: true } }));
  await setup.goto('http://127.0.0.1:4179');
  await setup.getByRole('heading', { name: 'Create your admin account' }).waitFor();
  await setup.close(); console.log('PASS lazy first-install screen');
} finally { await browser.close(); }
