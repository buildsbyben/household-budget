import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
await mkdir('test-results/transactions', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, headless: true, chromiumSandbox: true });
try { for (const [width, theme] of [[320,'light'],[390,'light'],[721,'light'],[1440,'light'],[390,'dark'],[1440,'dark']]) {
  const page = await browser.newPage({ viewport: { width, height: 850 }, isMobile: width < 721, hasTouch: width < 721 });
  page.setDefaultTimeout(8000);
  await page.addInitScript(theme => localStorage.setItem('household-budget-theme', theme), theme);
  const errors = []; page.on('pageerror', error => errors.push(error.message)); let writes = 0;
  const line = (id,name,section) => ({id,name,section,group:'',carryover:false,favorite:false,openingCents:0,startMonth:'2026-10'});
  const transaction = (id,lineId,date,kind,amountCents,payee,note='') => ({id,lineId,date,kind,amountCents,payee,note,addedBy:{id:'review',name:'Review',username:'review'}});
  const budget = {schemaVersion:1,currency:'USD',timezone:'UTC',sessionDays:14,activeMonth:'2026-11',
    lines:[line('food','Groceries','Spending'),line('income','Paycheck','Income')],
    plans:{'2026-10':{food:10000},'2026-11':{food:10000,income:100000}},
    monthClosures:{'2026-10':{closedAt:'2026-11-01T00:00:00Z',incomeBasis:'planned',surplusCents:0,templatePlan:{food:10000},lineSnapshots:{food:{name:'Old food name',section:'Spending',group:''}}}},
    transactions:[transaction('old','food','2026-10-04','expense',1234,'Old market','Weekend supplies'),transaction('wages','income','2026-11-01','income',50000,'Wages'),transaction('first','food','2026-11-02','expense',1000,'Market','Weekly shop'),transaction('last','food','2026-11-02','expense',2000,'Market','Extra food'),transaction('refund','food','2026-11-03','refund',500,'','Returned item')]};
  const original = JSON.stringify(budget);
  await page.route('**/api/**', route => route.abort());
  await page.route('**/api/config', route => route.fulfill({json:{mode:'accounts',sessionDays:14}}));
  await page.route('**/api/session', route => route.fulfill({json:{user:{id:'review',name:'Review',username:'review',role:'admin'},sessionDays:14}}));
  await page.route('**/api/budget', route => { if (route.request().method() !== 'GET') { writes++; return route.abort(); } return route.fulfill({json:{budget,version:1}}); });
  await page.goto((process.env.BROWSER_BASE_URL ?? 'http://127.0.0.1:4179')+'/#/transactions');
  const input = page.getByRole('searchbox',{name:'Search transactions',exact:true}); await input.waitFor();
  const rows = page.locator('.transaction'); const names = () => rows.locator('div>strong').allTextContents();
  await rows.first().waitFor(); assert.deepEqual(await names(),['Groceries','Market','Market','Wages']);
  assert.equal(await rows.first().locator('.transaction-meta').innerText(),'2026-11-03 · Returned item');
  assert.equal(await rows.last().locator('.transaction-meta').innerText(),'2026-11-01');
  assert.match(await rows.first().innerText(),/Added by Review/);
  const titleBox=await page.locator('#page-title').boundingBox(),inputBox=await input.boundingBox();
  assert.ok(inputBox.y >= titleBox.y+titleBox.height,'Search sits below title');
  assert.equal(await input.inputValue(),''); assert.match(await page.locator('#transactions-context').innerText(),/November 2026/);
  await input.fill('  MARKET  '); assert.deepEqual(await names(),['Market','Market','Old market']);
  assert.match(await page.locator('#transactions-context').innerText(),/All months · 3 transactions found/);
  assert.equal(await rows.last().getByRole('button').isDisabled(),true,'Closed month remains read-only during all-month search');
  assert.equal(await rows.first().getByRole('button').isDisabled(),false);
  await input.fill('market weekend'); assert.deepEqual(await names(),['Old market']);
  await input.fill('old food name'); assert.deepEqual(await names(),['Old market'],'Closed-month name snapshot is searchable');
  await input.fill('12.34'); assert.deepEqual(await names(),['Old market']);
  await input.fill('2026-10'); assert.deepEqual(await names(),['Old market']);
  await input.fill('October'); assert.deepEqual(await names(),['Old market']);
  await input.fill('groceries'); assert.deepEqual(await names(),['Groceries','Market','Market']);
  await page.screenshot({path:`test-results/transactions/search-${width}-${theme}.png`});
  await input.fill('not-a-match'); await page.getByText('No transactions match your search.',{exact:true}).waitFor(); assert.equal(await rows.count(),0);
  await page.getByRole('button',{name:'Clear transaction search',exact:true}).click();
  assert.equal(await input.evaluate(el=>document.activeElement===el),true); assert.equal(await rows.count(),4);
  await input.fill('market'); await input.press('Escape'); assert.equal(await input.inputValue(),''); assert.equal(await rows.count(),4);
  const normal=theme==='dark'?'rgb(231, 236, 233)':'rgb(22, 22, 22)', negative=theme==='dark'?'rgb(255, 180, 168)':'rgb(175, 69, 56)';
  assert.equal(await rows.first().locator(':scope>span').evaluate(el=>getComputedStyle(el).color),normal);
  assert.equal(await rows.nth(1).locator(':scope>span').evaluate(el=>getComputedStyle(el).color),negative);
  await page.screenshot({path:`test-results/transactions/default-${width}-${theme}.png`});
  await input.fill('market'); await page.getByRole('button',{name:'Budget',exact:true}).click();
  await page.getByRole('button',{name:'View Groceries details',exact:true}).click(); await page.locator('.detail-activity li').first().waitFor();
  assert.equal(await page.locator('.detail-activity li').count(),3,'Detail activity remains selected-month only');
  await page.getByRole('button',{name:'Transactions',exact:true}).click(); await input.waitFor(); assert.equal(await input.inputValue(),''); assert.equal(await rows.count(),4);
  await input.fill('market'); await page.reload(); await input.waitFor(); await rows.first().waitFor(); assert.equal(await input.inputValue(),'');
  assert.equal(writes,0); assert.equal(JSON.stringify(budget),original); assert.deepEqual(errors,[]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow');
  await page.close(); console.log(`PASS transaction search ${width}/${theme}: all-month matches, historical labels, clean metadata, clear/Escape, order/colors, guards, navigation and zero writes`);
} } finally { await browser.close(); }
