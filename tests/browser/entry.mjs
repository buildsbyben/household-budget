import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

await mkdir('test-results/entry', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, headless: true, chromiumSandbox: true });
try {
  for (const [width, colorScheme] of [[320, 'light'], [390, 'light'], [1440, 'light'], [390, 'dark']]) {
    const page = await browser.newPage({ viewport: { width, height: 950 }, isMobile: width < 721, hasTouch: width < 721, colorScheme });
    page.setDefaultTimeout(8000);
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const line = (id, name, section) => ({ id, name, section, group: id === 'food' ? 'Everyday' : '', carryover: false, favorite: id === 'food', openingCents: 0, startMonth: '2026-10' });
    const transaction = (id, lineId, date, kind, amountCents) => ({ id: id.replaceAll(' ', '-'), lineId, date, kind, amountCents, payee: id, note: `${id} note`, addedBy: { id: 'review', name: 'Review', username: 'review' } });
    let current = { schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 14, activeMonth: '2026-11',
      lines: [line('food', 'Groceries', 'Spending'), line('income', 'Paycheck', 'Income'), line('empty', 'Clothing', 'Spending'), { ...line('rent', 'Rent', 'Spending'), singlePayment: true, favorite: true }, { ...line('bonus', 'Bonus', 'Income'), singlePayment: true }, { ...line('unplanned', 'Unplanned payment', 'Spending'), singlePayment: true }],
      plans: { '2026-10': { food: 10000 }, '2026-11': { food: 10000, income: 100000, rent: 10000, bonus: 5000 } },
      monthClosures: { '2026-10': { closedAt: '2026-11-01T00:00:00Z', incomeBasis: 'planned', surplusCents: 0, templatePlan: { food: 10000 } } },
      transactions: [transaction('Prior month', 'food', '2026-10-31', 'expense', 700), transaction('First purchase', 'food', '2026-11-02', 'expense', 1000), transaction('Latest purchase', 'food', '2026-11-02', 'expense', 2000), transaction('Return', 'food', '2026-11-03', 'refund', 500), transaction('Wages', 'income', '2026-11-01', 'income', 50000), transaction('Partial rent', 'rent', '2026-11-02', 'expense', 2000), transaction('Partial bonus', 'bonus', '2026-11-02', 'income', 1000)] };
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
    const base = process.env.BROWSER_BASE_URL ?? 'http://127.0.0.1:4179';
    const saved = () => page.waitForFunction(() => localStorage.getItem('household-budget-unsaved:review') === null);
    await page.goto(`${base}/#/budget`);
    const amount = name => page.getByRole('button', { name: new RegExp(`^Add transaction for ${name}:`) }).last();
    const form = page.locator('#transaction-form');
    const dialog = page.getByRole('dialog');
    const save = page.getByRole('button', { name: 'Save transaction', exact: true });
    const singleAmount = name => page.getByRole('button', { name: new RegExp(`^Confirm single payment for ${name}:`) }).last();
    const payment = page.locator('.payment-confirm');
    // Search the full transaction picker without creating records.
    await page.getByRole('button', { name: 'Add transaction', exact: true }).click();
    const picker = form.getByRole('combobox', { name: 'Budget line', exact: true });
    await picker.fill('gRoCe Spending');
    assert.equal(await form.getByRole('option').count(), 1);
    await page.screenshot({ path: `test-results/entry/search-${width}-${colorScheme}.png` });
    await picker.fill('everyDAY grocer');
    assert.equal(await form.getByRole('option').count(), 1);
    await picker.press('ArrowDown'); await picker.press('Enter');
    assert.equal(await form.locator('input[name=line]').inputValue(), 'food');
    assert.match(await picker.inputValue(), /Groceries/);
    await picker.fill('no matching item');
    assert.equal(await form.locator('input[name=line]').inputValue(), '');
    assert.equal(await picker.evaluate(el => el.checkValidity()), false);
    await form.getByRole('status').getByText(/No matching budget items/).waitFor();
    await picker.fill('');
    assert.equal(await form.getByRole('option').count(), current.lines.length);
    await picker.fill('pay'); await picker.press('Enter');
    assert.equal(await form.locator('input[name=line]').inputValue(), 'income');
    assert.equal(await form.getByLabel('This is a refund').count(), 0);
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
    assert.equal(posts, 0);
    // Remaining targets hug the value, and touch scrolling never opens a dialog.
    for (const trigger of [amount('Groceries'), singleAmount('Rent')]) {
      await trigger.evaluate(el => el.scrollIntoView({ block: 'center' }));
      const size = await trigger.evaluate(el => { const text = document.createRange(); text.selectNodeContents(el); return { width: el.getBoundingClientRect().width, text: text.getBoundingClientRect().width }; });
      assert.ok(size.width <= size.text + 2, 'Remaining target must hug its displayed value');
      const box = await trigger.boundingBox();
      await page.mouse.click(box.x - 16, box.y + box.height / 2);
      assert.equal(await dialog.count(), 0, 'Adjacent whitespace must not open a dialog');
      if (width < 721) {
        const touch = await page.context().newCDPSession(page);
        const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
        assert.equal(await dialog.count(), 0, 'Touch-down must not open a dialog');
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...point, y: point.y - 70 }] });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        assert.equal(await dialog.count(), 0, 'Panning must not open a dialog');
        await touch.detach();
        await trigger.tap();
      } else { await trigger.focus(); await page.keyboard.press('Enter'); }
      await dialog.waitFor();
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      assert.equal(posts, 0, 'Activation and cancellation must not save');
    }
    await page.screenshot({ path: `test-results/entry/compact-remaining-${width}-${colorScheme}.png` });
    await singleAmount('Rent').click();
    await payment.waitFor();
    assert.equal(await dialog.getByRole('heading', { name: 'Confirm payment', exact: true }).count(), 1);
    assert.equal(await form.count(), 0);
    assert.equal(await payment.getByRole('textbox', { name: 'Amount (USD)', exact: true }).inputValue(), '80.00');
    assert.equal(await payment.locator('[name=date]').inputValue(), new Date().toISOString().slice(0, 10));
    assert.equal(posts, 0);
    await payment.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.equal(await singleAmount('Rent').evaluate(el => el === document.activeElement), true);
    await page.locator('.favorites').getByRole('button', { name: /^Confirm single payment for Rent:/ }).click();
    await payment.getByRole('textbox', { name: 'Amount (USD)', exact: true }).fill('60.00');
    await payment.locator('[name=date]').fill('2026-11-05');
    assert.equal(await payment.getByRole('switch', { name: 'Transfer remaining balance' }).isChecked(), false);
    await page.screenshot({ path: `test-results/entry/single-payment-${width}-${colorScheme}.png` });
    await payment.getByRole('button', { name: 'Confirm payment', exact: true }).click(); await saved();
    assert.equal(current.transactions.at(-1).lineId, 'rent');
    assert.equal(current.transactions.at(-1).singlePayment, true);
    assert.equal(current.transactions.at(-1).amountCents, 6000);
    assert.equal(current.transactions.at(-1).date, '2026-11-05');
    assert.equal(current.plans['2026-11'].rent, 10000);
    // Completed items still open confirmation, never automatically undo/re-record.
    await singleAmount('Rent').click();
    assert.equal(await payment.getByRole('button', { name: 'Confirm payment', exact: true }).isDisabled(), true);
    await page.keyboard.press('Escape'); assert.equal(posts, 1);
    await singleAmount('Unplanned payment').click();
    assert.equal(await payment.getByRole('button', { name: 'Confirm payment', exact: true }).isDisabled(), true);
    await page.keyboard.press('Escape'); assert.equal(posts, 1);
    await singleAmount('Bonus').click();
    assert.equal(await dialog.getByRole('heading', { name: 'Confirm receipt', exact: true }).count(), 1);
    assert.equal(await payment.getByRole('textbox', { name: 'Amount (USD)', exact: true }).inputValue(), '40.00');
    await payment.locator('[name=date]').fill('2026-11-05');
    await payment.getByRole('button', { name: 'Confirm receipt', exact: true }).click(); await saved();
    assert.equal(current.transactions.at(-1).kind, 'income');
    assert.equal(current.transactions.at(-1).lineId, 'bonus');
    assert.equal(current.transactions.at(-1).singlePayment, true);
    // Existing detail action keeps its contextual return and explicit undo.
    await page.getByRole('button', { name: 'View Rent details', exact: true }).last().click();
    await page.locator('.single-payment-action button').click(); await saved();
    assert.equal(current.transactions.some(entry => entry.lineId === 'rent' && entry.singlePayment), false);
    await page.locator('.single-payment-action button').click();
    await payment.waitFor();
    await payment.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.locator('.item-details').waitFor();
    assert.match(page.url(), /item\/rent/);
    await page.getByRole('button', { name: 'Budget', exact: true }).click();
    await amount('Groceries').click();
    assert.equal(await form.locator('input[name=line]').inputValue(), 'food');
    assert.match(await picker.inputValue(), /Groceries/);
    await picker.fill('CLOTH'); await form.getByRole('option', { name: /Clothing/ }).click();
    assert.equal(await form.locator('input[name=line]').inputValue(), 'empty');
    await picker.fill('Grocer'); await picker.press('Enter');
    assert.equal(await form.locator('input[name=line]').inputValue(), 'food');
    assert.equal(await form.locator('[name=date]').inputValue(), new Date().toISOString().slice(0, 10));
    assert.equal(await save.count(), 1);
    assert.equal(await form.getByRole('button', { name: 'Save transaction' }).count(), 0);
    assert.equal(await page.locator('.item-details').count(), 0);
    await page.screenshot({ path: `test-results/entry/form-${width}-${colorScheme}.png` });
    // Header and CTA stay visible while the real form scrolls in a short viewport.
    await page.setViewportSize({ width, height: 360 });
    // VisualViewport resize is delivered asynchronously. Wait for the actual
    // constrained layout before scrolling or measuring the pinned actions.
    await page.waitForFunction(() => {
      const form = document.querySelector('#transaction-form');
      const header = document.querySelector('.item-form-heading');
      return form && header && form.scrollHeight > form.clientHeight
        && header.getBoundingClientRect().bottom < innerHeight;
    });
    await form.evaluate(el => { el.scrollTop = el.scrollHeight; });
    const geometry = await dialog.evaluate(el => {
      const header = el.querySelector('.item-form-heading').getBoundingClientRect();
      const action = el.querySelector('[form="transaction-form"]').getBoundingClientRect();
      const form = el.querySelector('form'); const rect = el.getBoundingClientRect();
      return { top: rect.top, headerTop: header.top, headerBottom: header.bottom, actionBottom: action.bottom,
        formTop: form.getBoundingClientRect().top, scrollTop: form.scrollTop, overflow: form.scrollHeight - form.clientHeight, height: innerHeight };
    });
    assert.ok(geometry.overflow > 0 && geometry.scrollTop > 0, JSON.stringify(geometry));
    assert.ok(Math.abs(geometry.headerTop - geometry.top) < 2, JSON.stringify(geometry));
    assert.ok(geometry.headerBottom <= geometry.formTop + 1 && geometry.actionBottom < geometry.height, JSON.stringify(geometry));
    const titleFits = await dialog.locator('h2').evaluate(el => el.scrollWidth <= el.clientWidth);
    assert.equal(titleFits, true);
    await page.screenshot({ path: `test-results/entry/sticky-${width}-${colorScheme}.png` });
    await page.setViewportSize({ width, height: 950 });
    // Cancel restores the amount opener without a write, including Favorites.
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(posts, 3);
    assert.equal(await amount('Groceries').evaluate(el => el === document.activeElement), true);
    await page.locator('.favorites').getByRole('button', { name: /^Add transaction for Groceries:/ }).click();
    assert.equal(await form.locator('input[name=line]').inputValue(), 'food');
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
    // Save the exact preselected expense; balances refresh and survive reload.
    await amount('Groceries').click();
    await form.getByRole('textbox', { name: 'Amount (USD)', exact: true }).fill('10.00');
    await form.locator('[name=date]').fill('2026-11-04');
    await form.getByLabel('Note', { exact: true }).fill('Remaining shortcut purchase');
    await save.click(); await saved();
    assert.equal(current.transactions.at(-1).lineId, 'food');
    assert.equal(current.transactions.at(-1).kind, 'expense');
    assert.equal(current.transactions.at(-1).amountCents, 1000);
    assert.match(await amount('Groceries').innerText(), /65.00/);
    await page.reload(); await amount('Groceries').waitFor();
    assert.match(await amount('Groceries').innerText(), /65.00/);
    await amount('Groceries').click();
    await form.getByRole('textbox', { name: 'Amount (USD)', exact: true }).fill('5.00');
    await form.locator('[name=date]').fill('2026-11-04');
    await form.getByLabel('This is a refund').check();
    await save.click(); await saved();
    assert.equal(current.transactions.at(-1).kind, 'refund');
    assert.match(await amount('Groceries').innerText(), /70.00/);
    // Zero and negative remaining amounts are still usable entry shortcuts.
    await amount('Clothing').click();
    await form.getByRole('textbox', { name: 'Amount (USD)', exact: true }).fill('1.00');
    await form.locator('[name=date]').fill('2026-11-04');
    await save.click(); await saved();
    assert.match(await amount('Clothing').innerText(), /-\$1.00/);
    await amount('Clothing').click();
    assert.equal(await form.locator('input[name=line]').inputValue(), 'empty');
    await page.keyboard.press('Escape');
    await amount('Paycheck').click();
    assert.equal(await form.locator('input[name=line]').inputValue(), 'income');
    assert.equal(await form.getByLabel('This is a refund').count(), 0);
    await form.getByRole('textbox', { name: 'Amount (USD)', exact: true }).fill('20.00');
    await form.locator('[name=date]').fill('2026-11-04');
    await save.click(); await saved();
    assert.equal(current.transactions.at(-1).kind, 'income');
    assert.equal(current.transactions.at(-1).lineId, 'income');
    // Names/Spent retain details, contextual entry returns to that same item.
    await page.getByRole('button', { name: 'View Groceries details', exact: true }).last().click();
    await page.getByRole('button', { name: 'Add transaction', exact: true }).click();
    await form.waitFor();
    await page.getByRole('button', { name: 'Back to item details', exact: true }).click();
    await page.locator('.item-details').waitFor();
    assert.match(page.url(), /item\/food/);
    await page.getByRole('button', { name: 'Budget', exact: true }).click();
    await page.getByRole('button', { name: 'Spent', exact: true }).click();
    await page.getByRole('button', { name: /^View Groceries details: Spent/ }).last().click();
    await page.locator('.item-details').waitFor();
    await page.getByRole('button', { name: 'Budget', exact: true }).click();
    await page.getByRole('button', { name: 'Remaining', exact: true }).click();
    await singleAmount('Rent').click();
    await payment.getByRole('textbox', { name: 'Amount (USD)', exact: true }).fill('60.00');
    await payment.locator('[name=date]').fill('2026-11-06');
    await payment.getByRole('switch', { name: 'Transfer remaining balance' }).check();
    await payment.getByRole('combobox', { name: 'Budget line' }).fill('Unplanned');
    await payment.getByRole('option', { name: 'Spending · Unplanned payment', exact: true }).click();
    await payment.getByRole('button', { name: 'Confirm payment', exact: true }).click(); await saved();
    assert.equal(current.plans['2026-11'].rent, 8000);
    assert.equal(current.plans['2026-11'].unplanned, 2000);
    assert.deepEqual(current.transactions.at(-1).singlePaymentRemainder, { targetId: 'unplanned', amountCents: 2000 });
    // Closed month amounts do not become entry shortcuts.
    await page.goto(`${base}/#/budget/item/food?month=2026-10`);
    await page.locator('.item-details').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Add transaction', exact: true }).isDisabled(), true);
    assert.equal(await page.getByRole('button', { name: /^(Add transaction for|Confirm single payment for).*:/ }).count(), 0);
    assert.equal(posts, 8); assert.deepEqual(errors, []);
    await page.getByRole('button', { name: 'Budget', exact: true }).click();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.close();
    console.log(`PASS transaction entry ${width} ${colorScheme}: search/category/group/keyboard/no-match validation, single-payment/receipt confirmation, keep/transfer, paid/zero guards, remaining/Favorites preselection, sticky CTA/scroll, cancel/focus, expense/refund/income saves/reload, zero/negative, detail return, closed guards`);
  }
} finally { await browser.close(); }
