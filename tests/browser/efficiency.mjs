import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, headless: true, chromiumSandbox: true });
try {
 for (const width of [390,1440]) {
  const page = await browser.newPage({viewport:{width,height:950}});
  const errors=[];page.on('pageerror', e=>errors.push(e.message));
  let version=1, gets=0, posts=0, offline=false;
  let budget={schemaVersion:1,currency:'USD',timezone:'UTC',sessionDays:14,activeMonth:'2026-11',lines:[{id:'item',name:'Review item',section:'Spending',group:'',carryover:false,favorite:false,openingCents:0,startMonth:'2026-11'}],plans:{'2026-11':{item:10000}},transactions:[]};
  await page.route('**/api/config',r=>r.fulfill({json:{mode:'accounts',sessionDays:14}}));
  await page.route('**/api/session',r=>r.fulfill({json:{user:{id:'review',name:'Review',username:'review',role:'admin'},sessionDays:14}}));
  await page.route('**/api/budget',async r=>{
   if(r.request().method()==='POST'){posts++;budget=r.request().postDataJSON().budget;version++;return r.fulfill({json:{version}});}
   gets++; if(offline)return r.fulfill({status:503,json:{error:'Temporarily unavailable'}});
   return r.fulfill({json:r.request().headers()['x-budget-version']===String(version)?{unchanged:true,version}:{budget,version}});
  });
  await page.goto('http://127.0.0.1:4179/#/budget');await page.locator('.budget-main').waitFor();
  // An unchanged item edit must not create a revision/checkpoint.
  await page.goto('http://127.0.0.1:4179/#/settings/organization');await page.locator('.organization-panel').waitFor();
  await page.locator('[data-bucket="Spending"] .org-bucket-toggle').click();
  await page.locator('[data-item="item"] .org-item-name').click();
  await page.getByRole('button',{name:'Save changes',exact:true}).click();await page.waitForTimeout(600);
  assert.equal(posts,0,'unchanged edit writes nothing');
  await page.goto('http://127.0.0.1:4179/#/budget');await page.locator('.budget-main').waitFor();
  await page.clock.install({time:new Date()});
  await page.clock.pauseAt(new Date(Date.now()+1000));
  await page.reload();await page.locator('.budget-main').waitFor();
  const tick=async(ms=15000)=>{await page.clock.runFor(ms);await new Promise(r=>setTimeout(r,25));};
  const initial=gets;
  for(let i=0;i<240;i++)await tick();
  assert.equal(gets-initial,18,'idle traffic budget');
  version++;budget={...budget,lines:[{...budget.lines[0],name:'Remote update'}]};
  await page.evaluate(()=>{window.dispatchEvent(new Event('focus'));window.dispatchEvent(new Event('online'));});
  await page.getByText('Remote update',{exact:true}).first().waitFor();
  assert.equal(gets-initial,19,'coalesced immediate return-to-app refresh');
  const active=gets;
  for(let i=0;i<2;i++){await page.evaluate(()=>window.dispatchEvent(new Event('pointerdown')));await tick();}
  assert.equal(gets-active,2,'active refresh remains prompt');
  await page.evaluate(()=>Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'}));
  const hidden=gets;for(let i=0;i<8;i++)await tick();assert.equal(gets,hidden);
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});document.dispatchEvent(new Event('visibilitychange'));});
  await new Promise(r=>setTimeout(r,50));assert.equal(gets,hidden+1);
  // Failures back off without opening recovery or erasing the displayed budget.
  offline=true;const failedStart=gets;for(let i=0;i<20;i++)await tick();
  assert.ok(gets-failedStart<=5,`failure backoff: ${gets-failedStart}`);
  assert.equal(await page.getByRole('heading',{name:'Budget not saved yet'}).count(),0);
  offline=false;version++;budget={...budget,lines:[{...budget.lines[0],name:'Reconnected'}]};
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await page.getByText('Reconnected',{exact:true}).first().waitFor();
  await page.screenshot({path:`test-results/efficiency-${width}.png`,fullPage:true});
  assert.deepEqual(errors,[]);await page.close();console.log(`PASS ${width}: idle/hidden/focus/reconnect/no-op save`);
 }
} finally { await browser.close(); }
