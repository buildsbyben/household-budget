import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
await mkdir('test-results/future-expenses', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, headless: true, chromiumSandbox: true });
try {
 for (const [width,theme] of [[320,'light'],[390,'light'],[1440,'light'],[390,'dark']]) {
  const page = await browser.newPage({viewport:{width,height:950},isMobile:width<721,hasTouch:width<721});page.setDefaultTimeout(8000);
  await page.addInitScript(theme=>localStorage.setItem('household-budget-theme',theme),theme);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const line=(id,name,section,carryover=false)=>({id,name,section,group:section==='Savings'?'Reserve account':'',carryover,favorite:true,openingCents:carryover?100000:0,startMonth:'2026-10',...(carryover?{rolloverKind:'fund',targetCents:200000}:{})});
  let current={schemaVersion:1,currency:'USD',timezone:'UTC',sessionDays:14,activeMonth:'2026-11',lines:[line('income','Paycheck','Income'),line('reserve','Emergency reserve','Savings',true),line('annual','Annual insurance','Savings',true),line('retirement','Retirement','Savings'),line('food','Food','Spending'),line('giving','Giving','Giving'),line('debt','Debt payment','Debt')],plans:{'2026-10':{income:100000,annual:10000},'2026-11':{income:100000,reserve:20000,annual:10000,retirement:5000,food:30000,giving:5000,debt:5000}},transactions:[{id:'bill',lineId:'annual',date:'2026-11-02',kind:'expense',amountCents:12000,payee:'Insurer',note:'Policy renewal'}],monthClosures:{'2026-10':{closedAt:'2026-11-01T00:00:00Z',incomeBasis:'planned',surplusCents:0,templatePlan:{income:100000,annual:10000}}}};
  const original=structuredClone(current);let version=1,posts=0;
  await page.route('**/api/**',r=>r.abort());
  await page.route('**/api/config',r=>r.fulfill({json:{mode:'accounts',sessionDays:14}}));
  await page.route('**/api/session',r=>r.fulfill({json:{user:{id:'review',name:'Review',username:'review',role:'admin'},sessionDays:14}}));
  await page.route('**/api/budget',r=>{
   if(r.request().method()==='GET')return r.fulfill({json:{budget:current,version}});
   const body=r.request().postDataJSON();assert.equal(body.expectedVersion,version);current=body.budget;version++;posts++;return r.fulfill({json:{version}});
  });
  const saved=()=>page.waitForFunction(()=>localStorage.getItem('household-budget-unsaved:review')===null);
  const base='http://127.0.0.1:4179';
  await page.goto(base+'/#/settings/organization');
  await page.getByRole('button',{name:'Separate future expenses',exact:true}).click();
  await page.getByRole('checkbox',{name:'Annual insurance',exact:true}).check();
  await page.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(posts,0);
  await page.getByRole('button',{name:'Separate future expenses',exact:true}).click();
  assert.equal(await page.getByRole('checkbox',{name:'Annual insurance',exact:true}).isChecked(),false);
  await page.getByRole('checkbox',{name:'Annual insurance',exact:true}).check();
  await page.getByRole('button',{name:'Move 1 to Future Expenses',exact:true}).click();await saved();
  assert.equal(current.lines[2].section,'Future Expenses');assert.deepEqual({...current.lines[2],section:'Savings'},original.lines[2]);assert.deepEqual(current.plans,original.plans);assert.deepEqual(current.transactions,original.transactions);
  await page.getByRole('button',{name:'Undo',exact:true}).click();await saved();assert.equal(current.lines[2].section,'Savings');
  await page.getByRole('button',{name:'Separate future expenses',exact:true}).click();await page.getByRole('checkbox',{name:'Annual insurance',exact:true}).check();await page.getByRole('button',{name:'Move 1 to Future Expenses',exact:true}).click();await saved();
  await page.goto(base+'/#/budget');
  if(width<721)await page.locator('.allocation-toggle').click();
  const slices=page.locator('.allocation-pie');assert.equal(await slices.locator('[data-slice="Savings"]').getAttribute('data-fraction'),'0.25');assert.equal(await slices.locator('[data-slice="Future Expenses"]').getAttribute('data-fraction'),'0.1');assert.equal(await slices.locator('[data-slice="Spending"]').getAttribute('data-fraction'),'0.3');
  assert.equal(await page.locator('[data-savings-rate], [data-allocation-basis]').count(),0);
  const bucket=page.locator('.budget-main > .card').filter({has:page.getByRole('heading',{name:'Future Expenses',exact:true})});
  assert.equal(await bucket.locator('.section-total').innerText(),'$100.00');
  for(const mode of ['Planned','Spent','Remaining']){await page.getByRole('button',{name:mode,exact:true}).click();assert.equal(await bucket.locator('.section-total').innerText(),'$100.00');assert.equal(await slices.locator('[data-slice="Future Expenses"]').getAttribute('data-fraction'),'0.1');assert.equal(await slices.locator('[data-slice="Spending"]').getAttribute('data-fraction'),'0.3');}
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:`test-results/future-expenses/budget-${width}-${theme}.png`,fullPage:true});
  await page.reload();assert.equal(current.lines[2].section,'Future Expenses');
  await page.getByRole('button',{name:'View Annual insurance details',exact:true}).last().click();
  const detail=page.locator('.item-details');await detail.locator('.detail-activity li').first().waitFor();assert.match(await detail.innerText(),/Policy renewal/);assert.equal(await detail.locator('.detail-remaining strong').innerText(),'$1,080.00');
  await detail.getByText('Monthly breakdown',{exact:true}).click();assert.match(await detail.innerText(),/Future Expenses[\s\S]*Reserve account/);assert.match(await detail.innerText(),/expected bills and planned purchases/);
  await page.screenshot({path:`test-results/future-expenses/detail-${width}-${theme}.png`,fullPage:true});
  await page.getByRole('button',{name:'History',exact:true}).click();
  const history=page.locator('.history-month[data-month="2026-11"]');assert.equal(await history.locator('button.allocation-toggle').getAttribute('aria-expanded'),'false');assert.match(await history.innerText(),/Recorded income\s*\$0.00/);assert.match(await history.innerText(),/Recorded outgoings\s*-\$120.00/);await history.locator('button.allocation-toggle').click();await history.locator('.allocation-pie').waitFor();assert.equal(await history.locator('[data-slice="Savings"]').getAttribute('data-fraction'),'0.25');assert.equal(await history.locator('[data-slice="Future Expenses"]').getAttribute('data-fraction'),'0.1');assert.equal(await history.locator('.history-allocation dl').count(),0);
  await page.screenshot({path:`test-results/future-expenses/history-${width}-${theme}.png`,fullPage:true});
  const prior=page.locator('.history-month[data-month="2026-10"]');await prior.locator('button.allocation-toggle').click();await prior.locator('.allocation-pie').waitFor();assert.equal(await prior.locator('[data-slice="Savings"]').getAttribute('data-fraction'),'0.1');assert.equal(await prior.locator('[data-slice="Future Expenses"]').count(),0);
  assert.equal(posts,3);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.close();console.log(`PASS future expenses ${width} ${theme}: explicit move/cancel/undo/reload, unchanged money/accounts, allocation/rate, amount modes, details/activity, closed history`);
 }
}finally{await browser.close();}
