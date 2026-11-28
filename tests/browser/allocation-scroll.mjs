import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
await mkdir('test-results/allocation-scroll', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, headless: true, chromiumSandbox: true });
try {
  for (const [width, theme] of [[320, 'light'], [390, 'light'], [1440, 'light'], [390, 'dark'], [1440, 'dark']]) {
    const page = await browser.newPage({ viewport: { width, height: 850 }, isMobile: width < 721, hasTouch: width < 721 });
    page.setDefaultTimeout(8000);
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(theme => localStorage.setItem('household-budget-theme', theme), theme);
    const line = (id, name, section) => ({ id, name, section, group: '', favorite: false, carryover: false, openingCents: 0, startMonth: '2026-11' });
    let current = { schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 14, activeMonth: '2026-11',
      lines: [line('pay', 'Paycheck', 'Income'), ...Array.from({ length: 20 }, (_, i) => line(`item${i}`, `Expense ${i}`, 'Spending'))],
      plans: { '2026-11': { pay: 100000, ...Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`item${i}`, 1000])) } }, transactions: [] };
    let version = 1;
    await page.route('**/api/**', route => route.abort());
    await page.route('**/api/config', route => route.fulfill({ json: { mode: 'accounts', sessionDays: 14 } }));
    await page.route('**/api/session', route => route.fulfill({ json: { user: { id: 'review', name: 'Review', username: 'review', role: 'admin' }, sessionDays: 14 } }));
    await page.route('**/api/budget', route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { budget: current, version } });
      const body = route.request().postDataJSON(); assert.equal(body.expectedVersion, version);
      current = body.budget; version++;
      return route.fulfill({ json: { version } });
    });
    await page.goto((process.env.BROWSER_BASE_URL ?? 'http://127.0.0.1:4179') + '/#/budget');
    await page.getByRole('button', { name: 'Planned', exact: true }).click();
    const compact = page.locator('.allocation-strip');
    assert.equal(await compact.count(), 0);
    const strip = width<721?compact:page.locator('.overview figcaption');
    const originalOverview = await page.locator('.overview').boundingBox();
    await page.screenshot({ path: `test-results/allocation-scroll/top-${width}-${theme}.png` });
    const originalColumn = await page.locator('.budget-main').boundingBox();
    const edit = page.getByRole('button', { name: 'Edit Expense 10 plan', exact: true });
    await edit.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await strip.waitFor();
    assert.match(await strip.innerText(), /20% allocated/);
    assert.match(await strip.innerText(), /\$800\.00\s*unallocated/i);
    if(width<721)assert.equal(await strip.locator('button,a,input,[tabindex]').count(), 0);
    else { assert.equal(await compact.count(),0);assert.equal(await page.locator('.overview .allocation-content').isVisible(),true);assert.equal((await page.locator('.overview').boundingBox()).height,originalOverview.height,'Desktop allocation never minimizes'); }
    const geometry = await strip.evaluate(el => ({ top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom, height: el.getBoundingClientRect().height, header: document.querySelector('.month-header').getBoundingClientRect().bottom }));
    if(width<721)assert.ok(Math.abs(geometry.top - geometry.header) <= 1);
    else {const column=await page.locator('.budget-main').boundingBox(),side=await page.locator('.budget-sidebar').boundingBox();assert.equal(column.width,originalColumn.width,'Scrolling preserves left column width');assert.equal(column.x,originalColumn.x);assert.ok(side.x>=column.x+column.width);assert.ok(geometry.top>=geometry.header,'Right summary clears header');}
    if(width<721)assert.ok(geometry.height <= 32, `Strip must stay skinny: ${geometry.height}`);
    await page.screenshot({ path: `test-results/allocation-scroll/under-${width}-${theme}.png` });
    const setPlan = async value => {
      await edit.click();
      const field = page.getByRole('textbox', { name: 'Expense 10 planned amount', exact: true });
      await field.fill(value); await field.press('Enter');
      await page.waitForFunction(() => localStorage.getItem('household-budget-unsaved:review') === null);
    };
    await setPlan('810.00');
    assert.match(await strip.innerText(), /100% allocated/);
    await setPlan('910.00');
    assert.match(await strip.innerText(), /110% allocated/);
    assert.match(await strip.innerText(), /\$100\.00\s*over budget/i);
    if(width<721)assert.equal(await strip.evaluate(el => el.classList.contains('is-over')), true);
    await page.screenshot({ path: `test-results/allocation-scroll/over-${width}-${theme}.png` });
    if (width > 720) {
      assert.equal(await page.locator('.budget-sidebar > .overview').isVisible(), true);
      await page.getByRole('button', { name: 'View Expense 10 details', exact: true }).click();
      const details = page.locator('.inline-item-details'); await details.waitFor();
      assert.ok((await details.boundingBox()).y >= geometry.bottom);
      await page.screenshot({ path: `test-results/allocation-scroll/details-${width}-${theme}.png` });
      await page.getByRole('button', { name: 'Close item details', exact: true }).click();
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    if(width<721)await strip.waitFor({ state: 'detached' });
    assert.equal(await page.locator('.budget-sidebar > .overview').isVisible(), true);
    if(width<721){
    // Crossing the collapse threshold in either direction must be stable.
    const threshold = await page.evaluate(() => {
      const grid = document.querySelector('.budget-grid'), overview = grid.querySelector('.overview');
      return grid.getBoundingClientRect().top + scrollY + parseFloat(getComputedStyle(overview).paddingTop) + overview.querySelector('figcaption').getBoundingClientRect().height - document.querySelector('.month-header').getBoundingClientRect().height;
    });
    await page.evaluate(y => scrollTo(0, y), threshold + 3); await strip.waitFor();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await strip.count(), 1);
    await page.evaluate(y => scrollTo(0, y), threshold - 3); if(width<721)await strip.waitFor({ state: 'detached' });
    } else {assert.equal(await compact.count(),0);assert.equal(await page.locator('.overview .allocation-content').isVisible(),true);}
    await page.getByRole('button', { name: 'History', exact: true }).click();
    assert.equal(await compact.count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS allocation strip ${width} ${theme}: scrolling, under/balanced/over, live edits, no interaction, restored card, details, navigation`);
  }
} finally { await browser.close(); }
