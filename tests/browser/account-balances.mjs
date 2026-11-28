import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
await mkdir('test-results/account-balances', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, headless: true, chromiumSandbox: true });
const base = process.env.BROWSER_BASE_URL ?? 'http://127.0.0.1:4179';
try {
  for (const [width, theme] of [[320, 'light'], [390, 'dark'], [1440, 'light'], [1440, 'dark']]) {
    const page = await browser.newPage({ viewport: { width, height: 950 }, isMobile: width < 721, hasTouch: width < 721 });
    page.setDefaultTimeout(8000);
    await page.addInitScript(theme => localStorage.setItem('household-budget-theme', theme), theme);
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const line = (id, name, section, group, openingCents, extra = {}) => ({ id, name, section, group, openingCents, favorite: true, carryover: true, startMonth: '2026-10', ...extra });
    let current = { schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 14, activeMonth: '2026-11',
      lines: [line('home', 'Home repairs', 'Future Expenses', 'Short-term savings', 10000), line('annual', 'Annual insurance', 'Savings', 'Short-term savings', 20000), line('reserve', 'Emergency reserve', 'Savings', 'Long-term savings', 100000), line('negative', 'Overspent reserve with a very long item name', 'Future Expenses', 'Long-term savings', 0), line('other', 'Other savings', 'Savings', '', 3000), line('zero', 'Empty fund', 'Savings', '', 0), line('food', 'Food', 'Spending', 'Short-term savings', 99999), line('future', 'Future item', 'Savings', 'Future account', 99999, { startMonth: '2027-01' }), line('deleted', 'Removed item', 'Savings', 'Removed account', 99999, { deletedFromMonth: '2026-11' })],
      plans: { '2026-10': { home: 1000 }, '2026-11': { home: 2000, annual: 5000, reserve: 10000 } },
      transactions: [{ id: 'past', lineId: 'home', date: '2026-10-10', amountCents: 500, kind: 'expense', payee: '', note: '' }, { id: 'expense', lineId: 'home', date: '2026-11-10', amountCents: 3000, kind: 'expense', payee: '', note: '' }, { id: 'refund', lineId: 'home', date: '2026-11-11', amountCents: 500, kind: 'refund', payee: '', note: '' }, { id: 'negative-expense', lineId: 'negative', date: '2026-11-12', amountCents: 1000, kind: 'expense', payee: '', note: '' }] };
    let writes = 0;
    await page.route('**/api/**', route => route.abort());
    await page.route('**/api/config', route => route.fulfill({ json: { mode: 'accounts', sessionDays: 14 } }));
    await page.route('**/api/session', route => route.fulfill({ json: { user: { id: 'review', name: 'Review', username: 'review', role: 'admin' }, sessionDays: 14 } }));
    await page.route('**/api/budget', route => { if (route.request().method() !== 'GET') { writes++; return route.abort(); } return route.fulfill({ json: { budget: current, version: 1 } }); });
    await page.goto(base + '/#/settings');
    await page.locator('[data-settings-page="balances"]').click();
    await page.getByRole('heading', { name: 'Account balances', exact: true }).waitFor();
    const short = page.locator('.reserve-account').filter({ has: page.getByRole('heading', { name: 'Short-term savings', exact: true }) });
    assert.equal(await short.locator('.reserve-account-heading strong').textContent(), '$350.00');
    assert.equal(await page.locator('[data-account-item="home"] dd').textContent(), '$100.00');
    assert.equal(await page.locator('[data-account-item="annual"] dd').textContent(), '$250.00');
    const long = page.locator('.reserve-account').filter({ has: page.getByRole('heading', { name: 'Long-term savings', exact: true }) });
    assert.equal(await long.locator('.reserve-account-heading strong').textContent(), '$1,090.00');
    assert.equal(await page.locator('[data-account-item="negative"] dd').textContent(), '-$10.00');
    assert.equal(await page.locator('.reserve-account').count(), 3);
    assert.equal(await page.locator('.reserve-account-items > div').count(), 6);
    assert.equal(await page.locator('.account-balances > :not(.reserve-account)').count(), 0);
    assert.equal(await page.locator('.settings-balances.card').count(), 0);
    assert.equal(await page.locator('.account-balances').evaluate(el => getComputedStyle(el.parentElement).backgroundColor), 'rgba(0, 0, 0, 0)');
    assert.equal(await page.locator('.account-balances input').count(), 0);
    await page.screenshot({ path: `test-results/account-balances/accounts-${width}-${theme}.png`, fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.reload(); await short.waitFor();
    await page.getByRole('button', { name: 'Back to Settings', exact: true }).click();
    await page.locator('[data-settings-page="balances"]').waitFor();
    await page.goForward(); await short.waitFor();
    await page.goBack(); await page.locator('[data-settings-page="balances"]').waitFor();
    current = { ...current, activeMonth: null, monthClosures: { '2026-11': { closedAt: '2026-12-01T00:00:00Z', incomeBasis: 'planned', surplusCents: 0, templatePlan: {} } } };
    await page.goto(base + '/#/settings/balances'); await page.reload(); await short.waitFor();
    assert.equal(await page.locator('.account-balances > :not(.reserve-account)').count(), 0);
    assert.equal(await short.locator('.reserve-account-heading strong').textContent(), '$350.00');
    current = { ...current, lines: [], plans: {}, transactions: [], activeMonth: null, monthClosures: {} };
    await page.goto(base + '/#/settings/balances'); await page.reload();
    await page.getByText('Create a budget month to see expected account balances.').waitFor();
    current = { ...current, activeMonth: '2026-11', plans: { '2026-11': {} } };
    await page.reload(); await page.getByText('No account groups yet.', { exact: false }).waitFor();
    assert.equal(writes, 0); assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS account balances ${width} ${theme}: totals, breakdowns, cross-bucket grouping, prior/current plans, expense/refund, negative/zero/unassigned, no duplicates, excluded future/deleted/spending, navigation/reload, empty states, no writes/errors/overflow`);
  }
} finally { await browser.close(); }
