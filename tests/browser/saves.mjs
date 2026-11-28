import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,headless:true,chromiumSandbox:true});
browser.on("disconnected",()=>console.log("browser closed"));
const base='http://127.0.0.1:4179';
const errors=[];
try {
for(const reload of [false,true]) {
 const p=await browser.newPage({viewport:{width:reload?390:1440,height:950}});p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));
 let current={schemaVersion:1,currency:'USD',timezone:'UTC',sessionDays:14,activeMonth:'2026-11',lines:[{id:'item',name:'Review item',section:'Spending',group:'',carryover:false,favorite:false,openingCents:0,startMonth:'2026-11'}],plans:{'2026-11':{item:10000}},transactions:[]};
 let version=1,firstRoute,firstBody; const posts=[],accepted=new Map();
 await p.route('**/api/budget/backups', r => r.fulfill({json:{backups:[]}}));
 await p.route('**/api/config',r=>r.fulfill({json:{mode:'accounts',sessionDays:14}}));
 await p.route('**/api/session',r=>r.fulfill({json:{user:{id:'review',name:'Review',username:'review',role:'admin'},sessionDays:14}}));
 await p.route('**/api/budget',async r=>{
  if(r.request().method()==='GET') return r.fulfill({json:{budget:current,version}});
  const body=r.request().postDataJSON();posts.push(body);
  if(accepted.has(body.operationId)) return r.fulfill({json:{version:accepted.get(body.operationId),repeated:true}});
  if(body.expectedVersion!==version)return r.fulfill({status:409,json:{error:'Conflict'}});
  current=body.budget;version++;accepted.set(body.operationId,version);
  if(!firstBody){firstBody=body;firstRoute=r;return;}
  return r.fulfill({json:{version}});
 });
 console.log('start',reload);await p.goto(base+'/#/budget/item/item?month=2026-11');console.log('loaded');
 const note=p.getByRole('textbox',{name:'Item note'});await note.fill('First saved note');console.log('first edit');
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem('household-budget-unsaved:review')||'null')?.retry);
 console.log('request pending');await note.fill('Newer queued note');console.log('new edit');
 assert.ok(firstRoute);await firstRoute.abort('failed');console.log('response aborted');
 await p.getByRole('heading',{name:'Budget not saved yet'}).waitFor();
 if(reload){await p.reload();await p.getByRole('heading',{name:'Recover unsaved changes'}).waitFor();}
 await p.getByRole('button',{name:'Retry save',exact:true}).click();console.log('retry');
 await p.waitForFunction(()=>localStorage.getItem('household-budget-unsaved:review')===null);
 assert.equal(posts.length,3);assert.deepEqual(posts[1],posts[0]);assert.equal(posts[2].expectedVersion,2);assert.equal(version,3);
 assert.equal(current.lineNotes['2026-11'].item,'Newer queued note');assert.equal(await note.inputValue(),'Newer queued note');
 // Navigate every main page and Settings destinations, then exercise organization Undo.
 console.log('save verified');await p.goto(base+'/#/settings/organization');await p.locator('.organization-panel').waitFor();
 await p.locator('[data-bucket="Spending"] .org-bucket-toggle').click();
 await p.locator('[data-item="item"] .org-item-name').click();
 await p.locator('input[name="name"]').fill('Renamed item');await p.getByRole('button',{name:'Save changes',exact:true}).click();
 assert.equal(await p.getByRole('button',{name:'Undo',exact:true}).isEnabled(),true);
 await p.getByRole('button',{name:'Undo',exact:true}).click();
 await p.waitForFunction(()=>localStorage.getItem('household-budget-unsaved:review')===null);
 assert.equal(current.lines[0].name,'Review item');
 for(const destination of ['budget','transactions','history','settings','settings/preferences','settings/export','settings/profile']) {
  if(destination==='settings/export')await p.route('**/api/budget/revisions',r=>r.fulfill({json:{revisions:[]}}));
  await p.goto(base+'/#/'+destination);await p.locator('main').waitFor();
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 await p.goto(base+'/#/budget');await p.locator('.budget-main').waitFor();
 await p.screenshot({path:`test-results/budget-${reload?'390':'1440'}.png`,fullPage:true});await p.close();
 console.log(`PASS save-response-loss + queued edit${reload?' + reload':''}; organization Undo; page navigation`);
}
assert.deepEqual(errors,[]);
}finally{await browser.close();}
