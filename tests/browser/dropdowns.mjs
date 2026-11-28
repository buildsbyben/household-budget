import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { choose } from './choices.mjs';
await mkdir('test-results/dropdowns', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, headless: true, chromiumSandbox: true });
try {
  for (const [width, theme] of [[320, 'light'], [390, 'light'], [1440, 'light'], [390, 'dark']]) {
    const page = await browser.newPage({ viewport: { width, height: 950 }, isMobile: width < 721, hasTouch: width < 721 });
    page.setDefaultTimeout(8000);
    await page.addInitScript(theme => localStorage.setItem('household-budget-theme', theme), theme);
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const line = (id, name, section, group = '') => ({ id, name, section, group, carryover: section === 'Savings', favorite: false, openingCents: 0, startMonth: '2026-11' });
    let current = { schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 14, activeMonth: '2026-11',
      lines: [line('pay', 'Salary', 'Income'), line('food', 'Groceries', 'Spending'), ...Array.from({ length: 9 }, (_, i) => line(`fund${i}`, `Reserve ${i}`, 'Savings', `Bank ${i}`))],
      plans: { '2026-11': { pay: 100000, food: 20000, ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`fund${i}`, 1000])) } },
      transactions: [{ id: 'receipt', lineId: 'pay', kind: 'income', amountCents: 100000, date: '2026-11-01', payee: '', note: '' }] };
    const original = structuredClone(current); let version = 1, writes = 0;
    await page.route('**/api/**', route => route.abort());
    await page.route('**/api/config', route => route.fulfill({ json: { mode: 'accounts', sessionDays: 14 } }));
    await page.route('**/api/session', route => route.fulfill({ json: { user: { id: 'review', username: 'review', name: 'Review', role: 'admin' }, sessionDays: 14 } }));
    await page.route('**/api/budget', route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { budget: current, version } });
      const body = route.request().postDataJSON(); assert.equal(body.expectedVersion, version); current = body.budget; version++; writes++;
      return route.fulfill({ json: { version } });
    });
    const base = process.env.BROWSER_BASE_URL ?? 'http://127.0.0.1:4179';
    // Short controls remain non-typing choices, with keyboard navigation and Escape.
    await page.goto(base + '/#/settings/profile');
    const themeField = page.getByRole('combobox', { name: 'Theme', exact: true });
    assert.equal(await themeField.getAttribute('readonly'), '');
    if (width < 721) await themeField.tap(); else await themeField.click(); assert.equal(await page.getByRole('option').count(), 3);
    await page.screenshot({ path: `test-results/dropdowns/theme-${width}-${theme}.png` });
    await themeField.press('Home'); await themeField.press('ArrowDown'); await themeField.press('Enter');
    assert.equal(await themeField.inputValue(), 'Dark'); assert.equal(await page.evaluate(() => localStorage.getItem('household-budget-theme')), 'dark');
    await themeField.click(); await themeField.press('Escape'); assert.equal(await themeField.getAttribute('aria-expanded'), 'false');
    await themeField.click(); await themeField.press('Tab'); await page.keyboard.press('Escape');
    assert.equal(await themeField.getAttribute('aria-expanded'), 'false'); assert.equal(await themeField.evaluate(input => input === document.activeElement), true);
    assert.equal(writes, 0);
    await choose(page, 'Theme', theme);
    // Currency stays short; timezone always searches. Unmatched input cannot submit.
    await page.goto(base + '/#/settings/preferences');
    await choose(page, 'Currency', 'EUR');
    const zone = page.getByRole('combobox', { name: 'Timezone', exact: true });
    assert.equal(await zone.getAttribute('readonly'), null);
    await zone.fill('unknown timezone'); assert.equal(await page.getByRole('option').count(), 0);
    assert.equal(await zone.evaluate(input => input.checkValidity()), false); assert.equal(writes, 0);
    await zone.press('Escape'); assert.equal(await zone.inputValue(), 'UTC');
    await zone.fill('Europe London'); await choose(page, 'Timezone', 'Europe/London');
    await page.getByRole('button', { name: 'Save preferences', exact: true }).click();
    await page.waitForFunction(() => localStorage.getItem('household-budget-unsaved:review') === null);
    assert.equal(current.currency, 'EUR'); assert.equal(current.timezone, 'Europe/London'); assert.equal(writes, 1);
    await page.reload(); assert.equal(await zone.inputValue(), 'Europe/London');
    assert.equal(await page.getByRole('combobox', { name: 'Currency', exact: true }).inputValue(), 'EUR — Euro');
    // Long account/group lists search; short item-type lists preserve explicit choices.
    await page.goto(base + '/#/budget');
    const savings = page.locator('.budget-main > .card').filter({ has: page.getByRole('heading', { name: 'Savings', exact: true }) });
    await savings.getByRole('button', { name: '+ Add item', exact: true }).click();
    const dialog = page.getByRole('dialog'), account = dialog.getByRole('combobox', { name: 'Savings account', exact: true });
    assert.equal(await account.getAttribute('readonly'), null);
    await account.fill('bAnK 7'); assert.equal(await dialog.getByRole('option').count(), 1);
    await page.screenshot({ path: `test-results/dropdowns/accounts-${width}-${theme}.png` });
    if (width < 721) await dialog.locator('[role=option][data-value="existing:Bank 7"]').tap(); else await account.press('Enter'); assert.equal(await dialog.locator('input[name=group]').inputValue(), 'Bank 7');
    await choose(dialog, 'Savings account', 'new'); await dialog.getByLabel('New account name', { exact: true }).fill('New test bank');
    await choose(dialog, 'Item type', 'spending');
    assert.equal(await dialog.getByRole('combobox', { name: 'Item type', exact: true }).inputValue(), 'Carryover item');
    const colors = await dialog.getByRole('combobox', { name: 'Item type', exact: true }).evaluate(input => ({ field: getComputedStyle(input).backgroundColor, surface: getComputedStyle(input.closest('.modal')).backgroundColor }));
    assert.equal(colors.field, colors.surface, 'Enabled short dropdown must not inherit disabled-field paint');
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click(); assert.equal(writes, 1);
    // Bucket changes remain contextual; cancel never changes the saved item.
    await page.goto(base + '/#/settings/organization');
    const bucket = page.locator('[data-bucket="Savings"]');
    if (await bucket.locator('.org-bucket-toggle').getAttribute('aria-expanded') === 'false') await bucket.locator('.org-bucket-toggle').click();
    await bucket.getByRole('button', { name: 'Edit or move Reserve 0', exact: true }).click();
    await choose(dialog, 'Bucket', 'Future Expenses');
    assert.equal(await dialog.getByRole('combobox', { name: 'Bucket', exact: true }).getAttribute('readonly'), '');
    await choose(dialog, 'Account label', 'existing:Bank 8');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click(); assert.equal(writes, 1);
    // Long closeout destinations search by both item and account; no close is performed.
    await page.goto(base + '/#/budget'); await page.getByRole('button', { name: 'Close this month', exact: true }).click();
    await dialog.getByRole('radio', { name: 'Move to savings', exact: true }).check();
    const destination = dialog.getByRole('combobox', { name: 'Save leftover budget to', exact: true });
    assert.equal(await destination.getAttribute('readonly'), null);
    assert.equal(await dialog.locator('#closeout-form').evaluate(form => form.checkValidity()), false);
    await destination.fill('Bank 7 Reserve'); assert.equal(await dialog.getByRole('option').count(), 1);
    await page.screenshot({ path: `test-results/dropdowns/closeout-${width}-${theme}.png` });
    await destination.press('Enter'); assert.match(await destination.inputValue(), /Reserve 7.*Bank 7/);
    await choose(dialog, 'Save leftover budget to', '__new__'); await dialog.getByLabel('New savings fund name', { exact: true }).fill('New reserve');
    await page.keyboard.press('Escape'); assert.equal(writes, 1);
    // Setup preview shares the same controls but never writes accounts or budget.
    await page.goto(base + '/#/settings/onboarding'); await page.getByRole('button', { name: /Admin setup/ }).click();
    await page.locator('input[name=username]').fill('SyntheticAdmin');
    await page.locator('input[name=password]').fill('synthetic-password-2026'); await page.locator('input[name=confirmation]').fill('synthetic-password-2026');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await choose(page, 'Currency', 'CAD'); await page.getByRole('combobox', { name: 'Timezone', exact: true }).fill('Tokyo'); await choose(page, 'Timezone', 'Asia/Tokyo');
    await page.screenshot({ path: `test-results/dropdowns/setup-${width}-${theme}.png` });
    assert.equal(writes, 1); assert.equal(await page.locator('select').count(), 0);
    assert.deepEqual(current.lines, original.lines); assert.deepEqual(current.plans, original.plans); assert.deepEqual(current.transactions, original.transactions);
    assert.deepEqual(errors, []); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.close(); console.log(`PASS dropdowns ${width} ${theme}: short keyboard/touch choices, long account/timezone/destination search, validation, preferences save/reload, contextual cancel, setup preview, no money changes`);
  }
} finally { await browser.close(); }
