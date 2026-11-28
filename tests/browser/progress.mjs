import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { archiveFixture } from '../historical-fixture.ts';
await mkdir('test-results/progress', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, headless: true, chromiumSandbox: true });
try { for (const [width, theme] of [[320,'light'],[390,'light'],[1440,'light'],[390,'dark'],[1440,'dark']]) {
 const page=await browser.newPage({viewport:{width,height:950},isMobile:width<721,hasTouch:width<721});page.setDefaultTimeout(8000);
 await page.addInitScript(theme=>localStorage.setItem('household-budget-theme',theme),theme);
 const errors=[];page.on('pageerror',error=>errors.push(error.message));let writes=0;
 const line=(id,name,section,extra={})=>({id,name,section,group:'',favorite:false,carryover:false,openingCents:0,startMonth:'2026-11',...extra});
 const tx=(lineId,kind,amountCents)=>({id:lineId,lineId,date:'2026-11-02',kind,amountCents,payee:'Synthetic activity',note:''});
 const archive=archiveFixture();archive.items.push({...archive.items[1],id:'food',name:'Groceries',type:'expense',carriedInCents:0,plannedCents:73000,targetCents:null,allocations:[{...archive.items[1].allocations[0],id:'archive-food',amountCents:-59800}]});
 const current={historicalMonths:{'2026-10':archive},schemaVersion:1,currency:'USD',timezone:'UTC',sessionDays:14,activeMonth:'2026-11',lines:[line('pay','Paycheck','Income'),line('bonus','Bonus','Income'),line('food','Groceries','Spending',{favorite:true}),line('goal','Emergency goal','Savings',{carryover:true,openingCents:40000,targetCents:100000}),line('fun','Fun money','Spending',{carryover:true,rolloverKind:'spending',openingCents:10000}),line('fresh','Unspent allowance','Spending'),line('over','Overspent','Spending'),line('empty','No allowance','Spending'),line('no-goal','Targetless savings','Savings',{carryover:true,openingCents:5000})],plans:{'2026-11':{pay:100000,bonus:10000,food:73000,goal:20000,fun:20000,fresh:10000,over:1000}},transactions:[tx('food','expense',59800),tx('goal','expense',10000),tx('fun','expense',7500),tx('pay','income',25000),tx('bonus','income',12500),tx('over','expense',1500)]};
 await page.route('**/api/**',r=>r.abort());await page.route('**/api/config',r=>r.fulfill({json:{mode:'accounts',sessionDays:14}}));await page.route('**/api/session',r=>r.fulfill({json:{user:{id:'review',name:'Review',username:'review',role:'admin'},sessionDays:14}}));await page.route('**/api/budget',r=>{if(r.request().method()!=='GET'){writes++;return r.abort();}return r.fulfill({json:{budget:current,version:1}});});
 await page.goto((process.env.BROWSER_BASE_URL??'http://127.0.0.1:4179')+'/#/budget');await page.getByRole('heading',{name:'November 2026',exact:true}).waitFor();
 const expected=[['Groceries',132/730],['Emergency goal',.5],['Fun money',.75],['Paycheck',.25],['Bonus',1],['Unspent allowance',1],['Overspent',0],['No allowance',0],['Targetless savings',0]];
 for(const mode of ['Planned','Spent','Remaining']){
  await page.getByRole('button',{name:mode,exact:true}).click();
  for(const [name,fraction] of expected){
   const rows=page.locator('.line').filter({has:page.getByRole('button',{name:`View ${name} details`,exact:true})});
   assert.equal(await rows.count(),name==='Groceries'?2:1);
   for(const row of await rows.all()){
    if(name==='Bonus')assert.equal(await row.locator('.progress').evaluate(el=>el.classList.contains('overdrawn')),false,'Over-plan receipts remain green money, not overspending');
    await row.locator('.progress').evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(animation=>animation.finished)));
    const rendered=await row.locator('.progress').evaluate(el=>el.firstElementChild.getBoundingClientRect().width/el.getBoundingClientRect().width);
    assert.ok(Math.abs(rendered-fraction)<.002,`${name} ${mode}: expected ${fraction}, saw ${rendered}`);
   }
  }
 }
 await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:`test-results/progress/list-${width}-${theme}.png`,fullPage:true,animations:'disabled'});
 for(const [name,fraction,label] of [['Groceries',132/730,'Budget remaining'],['Emergency goal',.5,'Fund target saved'],['Fun money',.75,'Budget remaining'],['Paycheck',.25,'Plan received'],['Targetless savings',0,'Fund target saved']]){
  await page.getByRole('button',{name:`View ${name} details`,exact:true}).first().click();
  const bar=page.getByRole('progressbar',{name:label,exact:true});await bar.waitFor();assert.equal(await bar.getAttribute('aria-valuenow'),String(Math.round(fraction*100)));
  const actual=await bar.evaluate(el=>el.firstElementChild.getBoundingClientRect().width/el.getBoundingClientRect().width);assert.ok(Math.abs(actual-fraction)<.002);
  if(name==='Groceries'){assert.equal(await bar.getAttribute('aria-valuetext'),'$132.00 remaining of $730.00 allowance');assert.match(await page.locator('.detail-plan-summary').innerText(),/\$132.00 remaining of \$730.00/);await page.screenshot({path:`test-results/progress/groceries-${width}-${theme}.png`,animations:'disabled'});}
  if(name==='Emergency goal')assert.equal(await bar.getAttribute('aria-valuetext'),'$500.00 saved of $1,000.00 target');
  if(name==='Fun money')assert.equal(await bar.getAttribute('aria-valuetext'),'$225.00 remaining of $300.00 allowance');
  if(name==='Targetless savings')assert.equal(await bar.getAttribute('aria-valuetext'),'$50.00 available; no target set');
  await page.getByRole('button',{name:width<721?'Close dialog':'Close item details',exact:true}).click();
 }
 await page.goto((process.env.BROWSER_BASE_URL??'http://127.0.0.1:4179')+'/#/history?archive=2026-10');await page.locator('.historical-budget').waitFor();
 for(const mode of ['Planned','Spent','Remaining']){
  await page.getByRole('button',{name:mode,exact:true}).click();
  for(const [id,fraction] of [['food',132/730],['insurance',.1],['pay',1]]){
   const bar=page.locator(`[data-source-item="${id}"] .progress`);await bar.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(animation=>animation.finished)));
   const actual=await bar.evaluate(el=>el.firstElementChild.getBoundingClientRect().width/el.getBoundingClientRect().width);assert.ok(Math.abs(actual-fraction)<.002,`Archived ${id}: ${actual} vs ${fraction}`);
  }
 }
 assert.equal(writes,0);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.close();
 console.log(`PASS money progress ${width} ${theme}: grocery 18%, savings 50%, carryover 75%, income 25%, zero/negative/targetless, Favorites/all amount modes, details and zero writes`);
}}finally{await browser.close();}
