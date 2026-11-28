import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

await mkdir('test-results/activity', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, headless: true, chromiumSandbox: true });
try {
  for (const [width, theme] of [[320,'light'], [390,'light'], [1440,'light'], [390,'dark']]) {
    const page = await browser.newPage({ viewport: { width, height: 950 }, isMobile: width < 721, hasTouch: width < 721 });
    page.setDefaultTimeout(8000);
    await page.addInitScript(theme => localStorage.setItem('household-budget-theme',theme),theme);
    const expectedNegative=theme==='dark'?'rgb(255, 180, 168)':'rgb(175, 69, 56)', expectedNormal=theme==='dark'?'rgb(231, 236, 233)':'rgb(22, 22, 22)';
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const line = (id, name, section) => ({ id, name, section, group: '', carryover: false, favorite: false, openingCents: 0, startMonth: '2026-10' });
    const transaction = (id, lineId, date, kind, amountCents) => ({ id: id.replaceAll(' ', '-'), lineId, date, kind, amountCents, payee: id, note: `${id} note`, addedBy: { id: 'review', name: 'Review', username: 'review' } });
    let current = { schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 14, activeMonth: '2026-11',
      lines: [line('food', 'Groceries', 'Spending'), line('income', 'Paycheck', 'Income'), line('empty', 'Clothing', 'Spending')],
      plans: { '2026-10': { food: 10000 }, '2026-11': { food: 10000, income: 100000 } },
      monthClosures: { '2026-10': { closedAt: '2026-11-01T00:00:00Z', incomeBasis: 'planned', surplusCents: 0, templatePlan: { food: 10000 } } },
      transactions: [transaction('Prior month', 'food', '2026-10-31', 'expense', 700), transaction('First purchase', 'food', '2026-11-02', 'expense', 1000), transaction('Latest purchase', 'food', '2026-11-02', 'expense', 2000), transaction('Return', 'food', '2026-11-03', 'refund', 500), transaction('Wages', 'income', '2026-11-01', 'income', 50000)] };
    let version = 1, posts = 0;
    await page.route('**/api/**', route => route.abort());
    await page.route('**/api/config', route => route.fulfill({ json: { mode: 'accounts', sessionDays: 14 } }));
    await page.route('**/api/session', route => route.fulfill({ json: { user: { id: 'review', name: 'Review', username: 'review', role: 'admin' }, sessionDays: 14 } }));
    await page.route('**/api/budget', route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { budget: current, version } });
      const body = route.request().postDataJSON(); assert.equal(body.expectedVersion, version);
      current = body.budget; version++; posts++;
      return route.fulfill({ json: { version } });
    });
    const base = process.env.BROWSER_BASE_URL??'http://127.0.0.1:4179';
    const detail = page.locator('.item-details');
    const rows = detail.locator('.detail-activity li');
    const names = () => rows.locator('div > strong').allTextContents();
    const saved = () => page.waitForFunction(() => localStorage.getItem('household-budget-unsaved:review') === null);
    // Direct detail load never visits Transactions; this caught the regression.
    await page.goto(`${base}/#/budget/item/food?month=2026-11`);
    await detail.waitFor();
    await rows.first().waitFor();
    assert.deepEqual(await names(), ['Return', 'Latest purchase', 'First purchase']);
    assert.match(await rows.first().innerText(), /\+\$5\.00/);
    assert.match(await rows.nth(1).innerText(), /−\$20\.00/);
    assert.equal(await rows.nth(1).locator('.detail-activity-actions>span').evaluate(el=>getComputedStyle(el).color),expectedNegative);
    assert.equal(await rows.first().locator('.detail-activity-actions>span').evaluate(el=>getComputedStyle(el).color),expectedNormal);
    assert.match(await rows.first().innerText(), /Return note[\s\S]*Added by Review/);
    assert.equal(await detail.locator('.detail-remaining strong').innerText(), '$75.00');
    await detail.getByText('Monthly breakdown', { exact: true }).click();
    assert.match(await detail.locator('.balance-breakdown').innerText(), /Expenses this month\s*\$30\.00\s*Refunds this month\s*\$5\.00/);
    await page.reload(); await rows.first().waitFor();
    assert.deepEqual(await names(), ['Return', 'Latest purchase', 'First purchase']);
    // Same source/order on Transactions, then normal list-to-detail opening.
    await page.getByRole('button', { name: 'Transactions', exact: true }).click();
    await page.locator('.transaction').first().waitFor();
    assert.deepEqual(await page.locator('.transaction > div > strong').allTextContents(), ['Return', 'Latest purchase', 'First purchase', 'Wages']);
    assert.equal(await page.locator('.transaction>span').nth(1).evaluate(el=>getComputedStyle(el).color),expectedNegative);
    assert.equal(await page.locator('.transaction>span').first().evaluate(el=>getComputedStyle(el).color),expectedNormal);
    await page.getByRole('button', { name: 'Budget', exact: true }).click();
    await page.getByRole('button', { name: 'View Groceries details', exact: true }).click();
    await rows.first().waitFor(); assert.deepEqual(await names(), ['Return', 'Latest purchase', 'First purchase']);
    // Contextual additions immediately return to the refreshed activity list.
    await page.getByRole('button', { name: 'Add transaction', exact: true }).click();
    await page.getByRole('textbox', { name: 'Amount (USD)', exact: true }).fill('10.00');
    await page.locator('input[name="date"]').fill('2026-11-04');
    await page.getByLabel('Note', { exact: true }).fill('New contextual purchase');
    await page.getByRole('button', { name: 'Save transaction', exact: true }).click(); await saved();
    await rows.first().waitFor(); assert.equal(await rows.count(), 4);
    assert.match(await rows.first().innerText(), /New contextual purchase/);
    assert.equal(await detail.locator('.detail-remaining strong').innerText(), '$65.00');
    page.once('dialog', dialog => dialog.dismiss());
    await rows.first().getByRole('button', { name: /Remove/ }).click(); assert.equal(await rows.count(), 4);
    page.once('dialog', dialog => dialog.accept());
    await rows.first().getByRole('button', { name: /Remove/ }).click(); await saved();
    assert.deepEqual(await names(), ['Return', 'Latest purchase', 'First purchase']);
    assert.equal(current.transactions.length, 5); assert.equal(posts, 2);
    await page.reload(); await rows.first().waitFor(); assert.equal(await rows.count(), 3);
    await page.screenshot({ path: `test-results/activity/item-${width}-${theme}.png`, fullPage: true });
    await rows.last().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/activity/activity-scrolled-${width}-${theme}.png` });
    // Income, true empty state, prior-month isolation and read-only history.
    await page.goto(`${base}/#/budget/item/income?month=2026-11`); await rows.first().waitFor();
    assert.deepEqual(await names(), ['Wages']); assert.match(await rows.first().innerText(), /\+\$500\.00/);
    await page.goto(`${base}/#/budget/item/empty?month=2026-11`);
    await detail.getByText('No transactions for this item this month.', { exact: true }).waitFor(); assert.equal(await rows.count(), 0);
    await page.goto(`${base}/#/budget/item/food?month=2026-10`); await rows.first().waitFor();
    assert.deepEqual(await names(), ['Prior month']); assert.equal(await detail.getByRole('button', { name: /Remove/ }).count(), 0);
    assert.equal(posts, 2); assert.deepEqual(errors, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.close();
    console.log(`PASS item activity ${width}: direct/reload/navigation, month/item isolation, ordering/signs/authors, breakdown, add/remove/cancel, closed month`);
  }
} finally { await browser.close(); }
