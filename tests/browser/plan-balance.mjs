import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { validateBudget, validateTransition } from '../../src/shared/budget-document.ts';

await mkdir('test-results/plan-balance', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, headless: true, chromiumSandbox: true });
const base = process.env.BROWSER_BASE_URL ?? 'http://127.0.0.1:4179';
try {
  for (const [width, theme] of [[320, 'light'], [390, 'dark'], [1440, 'light'], [1440, 'dark']]) {
    const page = await browser.newPage({ viewport: { width, height: 950 }, isMobile: width < 721, hasTouch: width < 721 });
    page.setDefaultTimeout(10000);
    await page.addInitScript(theme => localStorage.setItem('household-budget-theme', theme), theme);
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const line = (id, name, section) => ({ id, name, section, group: '', carryover: false, favorite: false, openingCents: 0, startMonth: '2026-11' });
    const original = validateBudget({ schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 14, activeMonth: '2026-11',
      lines: [line('income', 'Paycheck', 'Income'), line('spend', 'Groceries', 'Spending'), { ...line('reserve', 'Emergency savings', 'Savings'), carryover: true, openingCents: 500000, group: 'Main account', favorite: true }],
      plans: { '2026-11': { income: 120001, spend: 20000, reserve: 10000 } },
      transactions: [{ id: 'received', lineId: 'income', date: '2026-11-01', kind: 'income', amountCents: 30000, note: '', payee: '' }, { id: 'expense', lineId: 'spend', date: '2026-11-02', kind: 'expense', amountCents: 5000, note: '', payee: '' }] });
    let current = structuredClone(original), version = 1, posts = 0;
    await page.route('**/api/**', route => route.abort());
    await page.route('**/api/config', route => route.fulfill({ json: { mode: 'accounts', sessionDays: 14 } }));
    await page.route('**/api/session', route => route.fulfill({ json: { user: { id: 'review', name: 'Review', username: 'review', role: 'admin' }, sessionDays: 14 } }));
    await page.route('**/api/budget', route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { budget: current, version } });
      const body = route.request().postDataJSON(); assert.equal(body.expectedVersion, version);
      const next = validateBudget(body.budget); validateTransition(current, next); current = next; version++; posts++;
      return route.fulfill({ json: { version } });
    });
    const saved = () => page.waitForFunction(() => localStorage.getItem('household-budget-unsaved:review') === null);
    const load = async () => { await page.goto(base + '/#/budget'); await page.reload(); await page.getByRole('button', { name: 'Planned', exact: true }).click(); };
    const activate = async locator => width < 721 ? locator.tap() : locator.click();
    const open = async (name = 'Emergency savings') => { await activate(page.getByRole('button', { name: `Edit ${name} plan`, exact: true }).last()); return page.getByRole('form', { name: `Edit ${name} plan`, exact: true }); };
    const field = page.getByRole('textbox', { name: 'Emergency savings planned amount', exact: true });
    const snap = async mode => { assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await page.screenshot({ path: `test-results/plan-balance/${width}-${theme}-${mode}.png`, fullPage: false }); };
    await load();
    let editor = await open();
    assert.deepEqual(await editor.locator('.inline-plan-operations button').allTextContents(), ['Set', '−', '+', '+ $900.01']);
    const balance = editor.locator('.inline-plan-balance');
    assert.ok(await balance.evaluate(element => element.classList.contains('is-add')));
    assert.ok(await editor.evaluate(element => [...element.querySelectorAll('button,input')].every(child => child.getBoundingClientRect().width >= 44 && child.getBoundingClientRect().height >= 44)));
    await activate(balance); assert.equal(await field.inputValue(), '1000.01');
    assert.equal(await editor.locator('.inline-plan-preview').textContent(), 'New plan$1,000.01'); assert.equal(posts, 0);
    assert.ok(await field.evaluate(element => element === document.activeElement)); await snap('add');
    await field.press('Escape'); assert.equal(posts, 0); assert.equal(current.plans['2026-11'].reserve, 10000);
    editor = await open(); await editor.getByRole('button', { name: 'Add amount', exact: true }).click();
    await page.getByRole('textbox', { name: 'Emergency savings amount to add', exact: true }).fill('22.00');
    await editor.locator('.inline-plan-balance').focus(); await editor.locator('.inline-plan-balance').press('Enter');
    assert.equal(await field.inputValue(), '1000.01', 'Balance replaces the draft using the saved plan, not the typed adjustment');
    assert.equal(posts, 0); await field.press('Enter'); await saved(); assert.equal(posts, 1);
    assert.equal(current.plans['2026-11'].reserve, 100001); assert.equal(await page.locator('.allocation-left strong').textContent(), '$0.00');
    assert.deepEqual(await page.getByRole('button', { name: 'Edit Emergency savings plan', exact: true }).allTextContents(), ['$1,000.01', '$1,000.01']);
    editor = await open(); assert.ok(await editor.locator('.inline-plan-balance').isDisabled()); await snap('balanced'); await field.press('Escape');
    editor = await open('Groceries'); const spending = page.getByRole('textbox', { name: 'Groceries planned amount', exact: true });
    await spending.fill('225.55'); await spending.press('Enter'); await saved();
    editor = await open(); assert.equal(await editor.locator('.inline-plan-balance').textContent(), '− $25.55');
    assert.ok(await editor.locator('.inline-plan-balance').evaluate(element => element.classList.contains('is-remove')));
    await activate(editor.locator('.inline-plan-balance')); assert.equal(await field.inputValue(), '974.46'); await snap('remove');
    await page.getByRole('button', { name: 'Planned', exact: true }).click(); await saved();
    assert.equal(current.plans['2026-11'].reserve, 97446); assert.equal(await page.locator('.allocation-left strong').textContent(), '$0.00');
    await page.reload(); await page.getByRole('button', { name: 'Planned', exact: true }).click();
    assert.deepEqual(await page.getByRole('button', { name: 'Edit Emergency savings plan', exact: true }).allTextContents(), ['$974.46', '$974.46']);
    assert.deepEqual(current.transactions, original.transactions); assert.deepEqual(current.lines, original.lines);
    current = structuredClone(original); current.plans['2026-11'] = { income: 120001, spend: 120002, reserve: 1000 }; version++; await load();
    const beforeInvalid = posts; editor = await open(); assert.equal(await editor.locator('.inline-plan-balance').textContent(), '− $10.01');
    assert.ok(await editor.locator('.inline-plan-balance').isDisabled()); assert.match(await editor.locator('.inline-plan-balance-note').textContent(), /Cannot subtract/);
    await snap('insufficient'); await field.press('Escape'); assert.equal(posts, beforeInvalid);
    current.plans['2026-11'] = { income: 20000, spend: 20000, reserve: 1000 }; version++; await load();
    editor = await open(); await activate(editor.locator('.inline-plan-balance')); assert.equal(await field.inputValue(), '0.00');
    await field.press('Enter'); await saved(); assert.equal(current.plans['2026-11'].reserve, 0); assert.equal(await page.locator('.allocation-left strong').textContent(), '$0.00');
    current = structuredClone(original); version++; await load(); editor = await open('Paycheck');
    assert.equal(await editor.locator('.inline-plan-balance').textContent(), '− $900.01', 'Income uses the inverse adjustment to balance the same allocation');
    await activate(editor.locator('.inline-plan-balance')); const income = page.getByRole('textbox', { name: 'Paycheck planned amount', exact: true });
    assert.equal(await income.inputValue(), '300.00'); await income.press('Enter'); await saved();
    assert.equal(current.plans['2026-11'].income, 30000); assert.deepEqual(current.transactions, original.transactions);
    assert.equal(await page.locator('.allocation-left strong').textContent(), '$0.00'); assert.deepEqual(errors, []);
    await page.close(); console.log(`PASS plan balance ${width} ${theme}: compact controls, exact positive/negative gaps, preview/cancel/keyboard/blur, Favorites/reload, insufficient-plan guard, zero target, inverse income and preserved records`);
  }
} finally { await browser.close(); }
