import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
await mkdir('test-results', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, headless: true, chromiumSandbox: true });
try {
  for (const width of [320, 390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 950 }, isMobile: width < 721, hasTouch: width < 721 });
    page.setDefaultTimeout(10000);
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const line = (id, name, section, favorite = false) => ({ id, name, section, group: '', carryover: false, favorite, openingCents: 0, startMonth: '2026-11' });
    let current = { schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 14, activeMonth: '2026-11',
      lines: [line('income', 'Paycheck', 'Income'), line('spend', 'Groceries', 'Spending', true), line('clothes', 'Clothing', 'Spending')],
      plans: { '2026-11': { income: 120000, spend: 20000 } },
      transactions: [{ id: 'received', lineId: 'income', date: '2026-11-01', kind: 'income', amountCents: 30000, note: '', payee: '' }] };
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
    const saved = () => page.waitForFunction(() => localStorage.getItem('household-budget-unsaved:review') === null);
    await page.goto('http://127.0.0.1:4179/#/budget');
    await page.getByRole('button', { name: 'Planned', exact: true }).click();
    // Only the displayed amount is an activation target; a vertical pan is not a tap.
    const compact = page.getByRole('button', { name: 'Edit Groceries plan', exact: true }).last();
    // Keep coordinate-based whitespace/pan checks clear of the fixed footer.
    await compact.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const size = await compact.evaluate(el => { const text = document.createRange(); text.selectNodeContents(el); return { width: el.getBoundingClientRect().width, text: text.getBoundingClientRect().width }; });
    assert.ok(size.width <= size.text + 2, 'Planned trigger must hug its displayed value');
    const target = await compact.boundingBox();
    await page.mouse.click(target.x - 16, target.y + target.height / 2);
    assert.equal(await page.locator('.inline-plan').count(), 0, 'Adjacent whitespace must not activate editing');
    if (width < 721) {
      const touch = await page.context().newCDPSession(page);
      const point = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      assert.equal(await page.locator('.inline-plan').count(), 0, 'Touch-down alone must not edit');
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...point, y: point.y - 70 }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      assert.equal(await page.locator('.inline-plan').count(), 0, 'Panning must not edit');
      await touch.detach();
    }
    // Real pointer sequences: previously collapsing a row between down/up ate
    // the next click, especially when revisiting amounts in the same bucket.
    const activate = async locator => { if (width < 721) await locator.tap(); else await locator.click(); };
    for (const name of ['Groceries', 'Clothing', 'Groceries', 'Clothing', 'Paycheck', 'Clothing']) {
      await activate(page.getByRole('button', { name: `Edit ${name} plan`, exact: true }).last());
      const field = page.getByRole('textbox', { name: `${name} planned amount`, exact: true });
      await field.waitFor();
      assert.equal(await field.evaluate(element => element === document.activeElement), true, 'One tap must focus the next editor');
      assert.equal(await page.locator('.inline-plan').count(), 1);
      const original = await field.elementHandle();
      await field.evaluate(element => { window.planBlurCount = 0; element.addEventListener('blur', () => window.planBlurCount++); });
      const form = page.getByRole('form', { name: `Edit ${name} plan`, exact: true });
      for (const [mode, label] of [['Add amount', 'add'], ['Subtract amount', 'subtract'], ['Set total', 'planned amount']]) {
        await activate(form.getByRole('button', { name: mode, exact: true }));
        assert.equal(await original.evaluate(element => element.isConnected && element === document.activeElement), true, 'Mode switch must retain the actual focused input');
        assert.equal(await page.evaluate(() => window.planBlurCount), 0);
        assert.equal(await original.getAttribute('aria-label'), label === 'planned amount' ? `${name} planned amount` : `${name} amount to ${label}`);
      }
      await original.dispose();
    }
    await page.getByRole('textbox', { name: 'Clothing planned amount', exact: true }).press('Escape');
    assert.equal(posts, 0, 'Focus handoffs and mode switches must not save unchanged amounts');
    await page.getByRole('button', { name: 'Edit Paycheck plan', exact: true }).click();
    const income = page.getByRole('textbox', { name: 'Paycheck planned amount', exact: true });
    await income.waitFor(); await income.fill('1000.00');
    assert.equal(await page.locator('.modal-backdrop').count(), 0);
    await page.screenshot({ path: `test-results/planned-edit-${width}.png`, fullPage: true });
    await income.press('Enter'); await saved();
    assert.equal(current.plans['2026-11'].income, 100000); assert.equal(posts, 1);
    assert.equal(current.transactions[0].amountCents, 30000);
    assert.equal(await page.getByRole('button', { name: 'Edit Paycheck plan' }).textContent(), '$1,000.00');
    assert.equal(await page.getByRole('button', { name: 'Edit Paycheck plan' }).evaluate(element => element === document.activeElement), true);
    await page.getByRole('button', { name: 'Edit Paycheck plan' }).click();
    await income.fill('900.00'); await income.press('Escape');
    assert.equal(posts, 1); assert.equal(current.plans['2026-11'].income, 100000);
    // Clicking straight into another amount commits the previous field without opening details.
    await page.getByRole('button', { name: 'Edit Paycheck plan' }).click();
    await income.fill('1100.00');
    await page.getByRole('button', { name: 'Edit Groceries plan' }).first().click();
    const spending = page.getByRole('textbox', { name: 'Groceries planned amount', exact: true });
    await spending.fill('250.00'); await spending.press('Tab'); await saved();
    assert.equal(current.plans['2026-11'].income, 110000); assert.equal(current.plans['2026-11'].spend, 25000);
    assert.ok(posts >= 2 && posts <= 3); // Adjacent edits may share one queued save.
    assert.deepEqual(await page.getByRole('button', { name: 'Edit Groceries plan' }).allTextContents(), ['$250.00', '$250.00']);
    await page.getByRole('button', { name: 'Edit Groceries plan' }).last().click();
    await spending.fill('0'); await spending.press('Enter'); await saved();
    assert.equal(current.plans['2026-11'].spend, 0);
    const beforeNoop = posts;
    // No-op blur creates no new revision. Invalid characters cannot change the amount.
    await page.getByRole('button', { name: 'Edit Paycheck plan' }).click();
    await income.fill('-100'); assert.equal(await income.inputValue(), '1100.00');
    await income.press('Enter'); await saved(); assert.equal(posts, beforeNoop);
    await page.reload(); await page.getByRole('button', { name: 'Planned', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Edit Paycheck plan' }).textContent(), '$1,100.00');
    // Relative edits share the ordinary save path and only change the plan.
    const editGroceries = () => page.getByRole('button', { name: 'Edit Groceries plan' }).first().click();
    const editor = page.getByRole('form', { name: 'Edit Groceries plan', exact: true });
    await editGroceries(); await spending.fill('100.00'); await spending.press('Enter'); await saved();
    assert.equal(await page.locator('.allocation-left strong').textContent(), '$1,000.00');
    const beforeAdd = posts;
    await editGroceries();
    const add = editor.getByRole('button', { name: 'Add amount', exact: true });
    if (width < 721) await add.tap(); else await add.click();
    const adding = page.getByRole('textbox', { name: 'Groceries amount to add', exact: true });
    await adding.fill('25.00');
    assert.equal(posts, beforeAdd, 'Changing mode must not save the prior input');
    assert.equal(await editor.locator('.inline-plan-preview').textContent(), 'New plan$125.00');
    assert.equal(await page.locator('.modal-backdrop').count(), 0);
    assert.ok(await editor.evaluate(element => [...element.querySelectorAll('button,input')].every(child => child.getBoundingClientRect().width >= 44)));
    await page.screenshot({ path: `test-results/planned-add-${width}.png`, fullPage: true });
    await adding.press('Enter'); await saved();
    assert.equal(posts, beforeAdd + 1); assert.equal(current.plans['2026-11'].spend, 12500);
    assert.equal(await page.locator('.allocation-left strong').textContent(), '$975.00');
    assert.deepEqual(await page.getByRole('button', { name: 'Edit Groceries plan' }).allTextContents(), ['$125.00', '$125.00']);
    // Keyboard-operated subtraction and blur save; 125 - 25 returns to 100.
    await editGroceries();
    const subtract = editor.getByRole('button', { name: 'Subtract amount', exact: true });
    await subtract.focus(); await subtract.press('Enter');
    const subtracting = page.getByRole('textbox', { name: 'Groceries amount to subtract', exact: true });
    await subtracting.fill('25.00'); await subtracting.press('Tab'); await saved();
    assert.equal(current.plans['2026-11'].spend, 10000);
    assert.equal(await page.locator('.allocation-left strong').textContent(), '$1,000.00');
    // Escape and zero adjustments are no-ops; underflow/overflow stay editable without saving.
    let beforeAdjustment = posts;
    await editGroceries(); await editor.getByRole('button', { name: 'Add amount', exact: true }).click();
    await adding.fill('25.00'); await adding.press('Escape');
    assert.equal(posts, beforeAdjustment); assert.equal(current.plans['2026-11'].spend, 10000);
    await editGroceries(); await editor.getByRole('button', { name: 'Add amount', exact: true }).click();
    await adding.press('Enter'); await saved(); assert.equal(posts, beforeAdjustment);
    await editGroceries(); await editor.getByRole('button', { name: 'Subtract amount', exact: true }).click();
    await subtracting.fill('100.01'); await subtracting.press('Enter');
    await editor.getByRole('alert').filter({ hasText: 'Cannot subtract' }).waitFor();
    assert.equal(posts, beforeAdjustment); await subtracting.press('Escape');
    await editGroceries(); await editor.getByRole('button', { name: 'Add amount', exact: true }).click();
    await adding.fill('10000000000.00'); await adding.press('Enter');
    await editor.getByRole('alert').filter({ hasText: 'too large' }).waitFor();
    assert.equal(posts, beforeAdjustment); await adding.press('Escape');
    // Cents remain exact through repeated operations, save, and reload.
    await editGroceries(); await editor.getByRole('button', { name: 'Add amount', exact: true }).click();
    await adding.fill('0.29'); await adding.press('Enter'); await saved();
    assert.equal(current.plans['2026-11'].spend, 10029);
    await editGroceries(); await editor.getByRole('button', { name: 'Subtract amount', exact: true }).click();
    await subtracting.fill('0.29'); await subtracting.press('Enter'); await saved();
    assert.equal(current.plans['2026-11'].spend, 10000);
    await page.reload(); await page.getByRole('button', { name: 'Planned', exact: true }).click();
    assert.deepEqual(await page.getByRole('button', { name: 'Edit Groceries plan' }).allTextContents(), ['$100.00', '$100.00']);
    assert.equal(current.transactions.length, 1); assert.equal(current.transactions[0].amountCents, 30000);
    await page.getByRole('button', { name: 'Spent', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'View Paycheck details: Received $300.00' }).count(), 1);
    await page.getByRole('button', { name: 'Remaining', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Add transaction for Paycheck: To receive $800.00' }).count(), 1);
    await page.getByRole('button', { name: 'View Paycheck details', exact: true }).click();
    assert.equal(await page.getByRole('progressbar', { name: 'Plan received' }).getAttribute('aria-valuenow'), '27');
    assert.equal(current.transactions.length, 1);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    // A closed selected month must not offer an inline editor.
    current = { ...current, activeMonth: '2026-12', monthClosures: { '2026-11': { closedAt: '2026-12-01T00:00:00Z', incomeBasis: 'received', surplusCents: 30000, templatePlan: current.plans['2026-11'] } } };
    await page.goto('http://127.0.0.1:4179/#/budget/item/income?month=2026-11'); await page.reload();
    await page.getByRole('button', { name: width < 721 ? 'Close dialog' : 'Close item details', exact: true }).click();
    await page.getByRole('button', { name: 'Planned', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Edit Paycheck plan' }).count(), 0);
    assert.equal(await page.getByRole('button', { name: 'View Paycheck details: Planned $1,100.00' }).count(), 1);
    await page.close();
    console.log(`PASS inline Planned editing ${width}: Set/Add/Subtract, touch/keyboard, Enter/blur/Tab, Escape, Favorites/allocation, zero, range guards, cents, reload, actuals/progress, closed-month guard`);
  }
} finally { await browser.close(); }
