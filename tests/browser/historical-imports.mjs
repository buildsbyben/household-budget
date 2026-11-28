import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {archiveFixture} from '../historical-fixture.ts';
await mkdir('test-results/historical-imports',{recursive:true});
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,headless:true,chromiumSandbox:true});
try{for(const [width,theme] of [[320,'light'],[390,'light'],[1440,'light'],[390,'dark']]){
 const page=await browser.newPage({viewport:{width,height:950},isMobile:width<721,hasTouch:width<721});page.setDefaultTimeout(8000);await page.addInitScript(theme=>localStorage.setItem('household-budget-theme',theme),theme);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));let writes=0;
 const archive=archiveFixture();archive.items.push({...archive.items[1],id:'negative',name:'Overdrawn fund',carriedInCents:-5000,plannedCents:0,allocations:[]});
 const current={schemaVersion:1,currency:'USD',timezone:'UTC',sessionDays:14,activeMonth:'2026-11',lines:[{id:'current',name:'Current reserve',section:'Savings',group:'Bank',carryover:true,openingCents:30000,favorite:false,startMonth:'2026-11'}],plans:{'2026-11':{current:10000}},transactions:[],historicalMonths:{'2026-10':archive}};
 await page.route('**/api/**',r=>r.abort());await page.route('**/api/config',r=>r.fulfill({json:{mode:'accounts',sessionDays:14}}));await page.route('**/api/session',r=>r.fulfill({json:{user:{id:'review',name:'Review',username:'review',role:'admin'},sessionDays:14}}));await page.route('**/api/budget',r=>{if(r.request().method()!=='GET'){writes++;return r.abort();}return r.fulfill({json:{budget:current,version:1}});});
 const base=process.env.BROWSER_BASE_URL??'http://127.0.0.1:4179';await page.goto(base+'/#/history');
 await page.locator('.history-month').first().waitFor();assert.equal(await page.locator('.history-month').count(),2);await page.getByRole('button',{name:'View imported October 2026 budget',exact:true}).click();
 await page.getByRole('heading',{name:'October 2026',exact:true}).waitFor();assert.match(await page.locator('.historical-budget').innerText(),/EveryDollar · Read-only/);assert.equal(await page.getByRole('button',{name:'Budget',exact:true}).getAttribute('aria-current'),'page');
 const salary=page.locator('.historical-budget-item').filter({hasText:'Salary'});await salary.locator('summary').click();assert.equal(await salary.locator('time').innerText(),'2026-09-29');assert.match(await salary.innerText(),/\+\$2,000.00/);
 const insurance=page.locator('.historical-budget-item').filter({has:page.locator('summary').filter({hasText:'Annual insurance'})});await insurance.locator('summary').click();assert.match(await insurance.innerText(),/Net spent\s*\$1,150.00/);assert.match(await insurance.locator('summary').innerText(),/\$150.00/);assert.match(await insurance.innerText(),/−\$1,200.00/);assert.match(await insurance.innerText(),/\+\$50.00/);
 const colors=await insurance.locator('.historical-activity li>span').evaluateAll(els=>els.map(el=>({text:el.textContent,color:getComputedStyle(el).color})));assert.equal(colors.find(x=>x.text.startsWith('−')).color,theme==='dark'?'rgb(255, 180, 168)':'rgb(175, 69, 56)');assert.equal(colors.find(x=>x.text.startsWith('+')).color,theme==='dark'?'rgb(231, 236, 233)':'rgb(22, 22, 22)');
 assert.match(await page.locator('.historical-budget-item').filter({hasText:'Overdrawn fund'}).locator('summary').innerText(),/-\$50.00/);
 for(const [mode,salaryAmount,insuranceAmount,sectionAmount] of [['Planned','$2,000.00','$100.00','$100.00'],['Spent','$2,000.00','$1,150.00','$1,150.00'],['Remaining','$0.00','$150.00','$100.00']]){
  await page.getByRole('button',{name:mode,exact:true}).click();
  assert.equal(await salary.locator('summary .line-amount').innerText(),salaryAmount);
  assert.equal(await insurance.locator('summary .line-amount').innerText(),insuranceAmount);
  assert.equal(await page.locator('[data-historical-section="Spending"] .section-total').innerText(),sectionAmount);
  assert.equal(await page.getByRole('button',{name:mode,exact:true}).getAttribute('aria-pressed'),'true');
  if(mode==='Planned') assert.equal(await page.locator('.historical-budget input').count(),0);
 }
 assert.equal(await page.getByRole('button',{name:'Add transaction',exact:true}).isDisabled(),true);
 assert.equal(await page.getByRole('button',{name:'Close this month',exact:true}).count(),0);
 assert.equal(await page.locator('.historical-budget input,.historical-budget select,.historical-budget textarea').count(),0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:`test-results/historical-imports/detail-${width}-${theme}.png`,fullPage:false,animations:'disabled'});
 await salary.locator('summary').click();await insurance.locator('summary').click();await page.screenshot({path:`test-results/historical-imports/budget-${width}-${theme}.png`,fullPage:true,animations:'disabled'});
 await page.reload();await page.getByRole('heading',{name:'October 2026',exact:true}).waitFor();
 await page.goBack();await page.getByRole('button',{name:'View imported October 2026 budget',exact:true}).waitFor();await page.goForward();await page.getByRole('heading',{name:'October 2026',exact:true}).waitFor();
 await page.getByRole('button',{name:'History',exact:true}).click();await page.getByRole('button',{name:'View imported October 2026 budget',exact:true}).waitFor();
 // Old shared links still open the new Budget reader; History can leave and re-enter archives.
 await page.goto(base+'/#/history?archive=2026-10');
 await page.getByRole('heading',{name:'October 2026',exact:true}).waitFor();
 await page.getByRole('button',{name:'Budget',exact:true}).click();
 await page.getByRole('heading',{name:'November 2026',exact:true}).waitFor();
 await page.getByRole('button',{name:'History',exact:true}).click();
 await page.getByRole('button',{name:'View imported October 2026 budget',exact:true}).click();
 await page.getByRole('heading',{name:'October 2026',exact:true}).waitFor();
 await page.getByRole('button',{name:'History',exact:true}).click();
 await page.screenshot({path:`test-results/historical-imports/list-${width}-${theme}.png`,fullPage:true});
 await page.getByRole('button',{name:'Budget',exact:true}).click();assert.equal(await page.getByRole('button',{name:'View Salary details',exact:true}).count(),0);await page.getByRole('button',{name:'View Current reserve details',exact:true}).click();assert.equal(await page.locator('.detail-remaining strong').innerText(),'$400.00');assert.equal(writes,0);assert.deepEqual(errors,[]);await page.close();console.log(`PASS historical imports ${width} ${theme}: source totals/signs/dates, read-only isolation, deep-link/reload/Back/Forward, unchanged current balance, no writes or overflow`);
}}finally{await browser.close();}
