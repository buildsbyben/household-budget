import { restoreBudgetMonth } from '../src/shared/backups.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { addTransaction, balance, copyPlan, monthLines, summary, type Budget, type Section } from '../src/shared/budget.ts';
import { deleteBudgetItem, itemDeletionProblem } from '../src/shared/delete-item.ts';
import { validateBudget, validateTransition } from '../src/shared/budget-document.ts';
import { closeBudgetMonth, closeoutPreview, startBudgetMonth } from '../src/shared/closeout.ts';
import { allocationSlices } from '../src/shared/allocation.ts';
import { parseNavigation } from '../src/shared/navigation.ts';
import { groupedLines, editBudgetItem, restoreOrganization } from '../src/shared/organization.ts';
const line=(id:string,section:Section)=>({id,name:id,section,group:'',favorite:true,carryover:false,openingCents:0,startMonth:'2026-10'});
function fixture():Budget{return validateBudget({schemaVersion:1,currency:'USD',timezone:'UTC',sessionDays:14,activeMonth:'2026-11',lines:[line('pay','Income'),line('old','Investing'),line('other','Spending')],plans:{'2026-10':{pay:100000,old:10000},'2026-11':{pay:100000,old:15000,other:10000},'2026-12':{old:15000}},transactions:[{id:'past',lineId:'old',date:'2026-10-03',kind:'expense',amountCents:9000,payee:'',note:''}],lineNotes:{'2026-10':{old:'Keep this'},'2026-11':{old:'Remove this'}},monthClosures:{'2026-10':{closedAt:'2026-11-01T00:00:00Z',incomeBasis:'planned',surplusCents:0,templatePlan:{pay:100000,old:10000}}}});}
test('deleting an unused current item removes plans from now onward, preserves closed history and survives export/reload',()=>{
 const b=fixture(),past=monthLines(b,'2026-10'),pastSummary=summary(b,'2026-10'),slices=allocationSlices(b,'2026-10');
 const next=validateBudget(deleteBudgetItem(b,'old','2026-11'));validateTransition(b,next);
 assert.equal(next.lines.find(l=>l.id==='old')!.deletedFromMonth,'2026-11');assert.equal(next.lines.length,b.lines.length);
 assert.equal(next.plans['2026-11'].old,undefined);assert.equal(next.plans['2026-12'].old,undefined);assert.equal(next.lineNotes!['2026-11'].old,undefined);
 assert.deepEqual(next.plans['2026-10'],b.plans['2026-10']);assert.deepEqual(next.transactions,b.transactions);assert.deepEqual(next.lineNotes!['2026-10'],b.lineNotes!['2026-10']);
 assert.deepEqual(monthLines(next,'2026-10').map(({deletedFromMonth,...l})=>l),past);assert.deepEqual(summary(next,'2026-10'),pastSummary);assert.deepEqual(allocationSlices(next,'2026-10'),slices);
 assert.equal(monthLines(next,'2026-11').some(l=>l.id==='old'),false);assert.equal(monthLines(next,'2026-12').some(l=>l.id==='old'),false);assert.equal(summary(next,'2026-11').left,90000);
 assert.equal(groupedLines(next.lines,'Investing').length,0);assert.equal(parseNavigation('#/budget/item/old?month=2026-11',next).detailId,undefined);assert.equal(parseNavigation('#/budget/item/old?month=2026-10',next).detailId,'old');
 assert.deepEqual(validateBudget(JSON.parse(JSON.stringify(next))),next);assert.equal(b.lines.find(l=>l.id==='old')!.deletedFromMonth,undefined);
 assert.throws(()=>editBudgetItem(next,'old','Reactivated','Investing',''));
 assert.equal(restoreOrganization(next,b).lines.find(l=>l.id==='old')!.deletedFromMonth,'2026-11');
});
test('deletion blocks all current activity, not net-zero totals; checks payment destinations, future activity and carried money',()=>{
 const b=fixture();
 for(const kind of ['expense','refund','income'] as const){const id=kind==='income'?'pay':'old';const busy={...b,transactions:[...b.transactions,{id:'current',lineId:id,date:'2026-11-04',kind,amountCents:100,payee:'',note:''}]};assert.throws(()=>deleteBudgetItem(busy,id,'2026-11'),/transactions/);}
 const zero={...b,transactions:[...b.transactions,{id:'a',lineId:'old',date:'2026-11-04',kind:'expense' as const,amountCents:100,payee:'',note:''},{id:'b',lineId:'old',date:'2026-11-05',kind:'refund' as const,amountCents:100,payee:'',note:''}]};assert.throws(()=>deleteBudgetItem(zero,'old','2026-11'),/transactions/);
 const incoming={...b,transactions:[...b.transactions,{id:'remainder',lineId:'other',date:'2026-11-04',kind:'expense' as const,amountCents:100,payee:'',note:'',singlePayment:true,singlePaymentRemainder:{targetId:'old',amountCents:200}}]};assert.throws(()=>deleteBudgetItem(incoming,'old','2026-11'),/payment remainder/);
 const future={...b,transactions:[...b.transactions,{id:'future',lineId:'old',date:'2026-12-04',kind:'expense' as const,amountCents:100,payee:'',note:''}]};assert.throws(()=>deleteBudgetItem(future,'old','2026-11'),/later month/);
 for(const openingCents of [5000,-5000]){const carried={...b,lines:b.lines.map(l=>l.id==='old'?{...l,carryover:true,openingCents:Math.max(0,openingCents),startMonth:'2026-11'}:l),fundAdjustments:openingCents<0?{'2026-11':{old:openingCents}}:undefined};assert.throws(()=>deleteBudgetItem(carried,'old','2026-11'),/carried-in balance/);}
 assert.throws(()=>deleteBudgetItem(b,'old','2026-10'),/closed/);assert.throws(()=>deleteBudgetItem(b,'old','2026-12'),/Open this month/);assert.ok(itemDeletionProblem(b,'missing','2026-11'));
});
test('server rejects forged deletion, resurrection, hidden activity and bundled money changes',()=>{
 const b=fixture(),next=deleteBudgetItem(b,'old','2026-11');
 assert.throws(()=>validateTransition(b,{...next,plans:{...next.plans,'2026-11':{...next.plans['2026-11'],other:1}}}),/separately/);
 assert.throws(()=>validateTransition(b,{...b,lines:b.lines.map(l=>l.id==='old'?{...l,deletedFromMonth:'2026-12'}:l)}),/separately/);
 assert.throws(()=>validateTransition(next,b),/reactivated/);
 assert.throws(()=>validateBudget({...next,plans:{...next.plans,'2026-11':{old:100}}}),/unavailable/);
 assert.throws(()=>addTransaction(next,{id:'hidden',lineId:'old',date:'2026-11-06',kind:'expense',amountCents:100,payee:'',note:''}),/does not exist/);
 const busy={...b,transactions:[...b.transactions,{id:'busy',lineId:'old',date:'2026-11-03',kind:'expense' as const,amountCents:100,payee:'',note:''}]};assert.throws(()=>validateTransition(busy,next),/transactions/);
 assert.throws(()=>validateTransition(b,{...b,lines:b.lines.filter(l=>l.id!=='old')}),/identities/);
 const withDormant={...next,lines:next.lines.map(l=>l.id==='old'?{...l,carryover:true}:l),fundAdjustments:{'2026-11':{old:0}}};
 assert.throws(()=>validateTransition(withDormant,{...withDormant,fundAdjustments:{'2026-11':{old:100}}}),/available carryover/);assert.throws(()=>validateTransition(withDormant,{...withDormant,fundAdjustments:{'2026-11':{}}}),/available carryover/);
});
test('closeout and all next-month setup modes exclude deleted items; adding the same name with a fresh identity is allowed',()=>{
 const b=fixture(),next=deleteBudgetItem(b,'old','2026-11');
 assert.equal(closeoutPreview(next,'2026-11','planned').plan.old,undefined);
 const closed=closeBudgetMonth(next,'2026-11','planned',{id:'reserve',name:'Reserve'},'2026-12-01T00:00:00Z');validateTransition(next,closed);
 assert.equal(closed.monthClosures!['2026-11'].lineSnapshots!.old,undefined);
 for(const mode of ['previous','blank','existing'] as const){const started=startBudgetMonth(closed,'2026-12',mode);validateTransition(closed,started);assert.equal(started.plans['2026-12'].old,undefined);assert.equal(monthLines(started,'2026-12').some(l=>l.id==='old'),false);}
 const started=startBudgetMonth(closed,'2026-12','blank');const copied=copyPlan(started,'2026-12');assert.equal(copied.plans['2026-12'].old,undefined);
 const again={...started,lines:[...started.lines,{...line('new-id','Investing'),name:'old',startMonth:'2026-12'}]};validateTransition(started,again);assert.equal(monthLines(again,'2026-12').find(l=>l.name==='old')!.id,'new-id');
 assert.equal(balance(next,next.lines.find(l=>l.id==='old')!,'2026-10').actual,9000);
});

test('weekly recovery can undo open-month deletion without changing closed history',()=>{
 const b=fixture(),deleted=deleteBudgetItem(b,'old','2026-11');
 const restored=restoreBudgetMonth(deleted,b,{kind:'weekly',period:'2026-11',slot:'2026-11-16'});
 assert.equal(restored.lines.find(l=>l.id==='old')!.deletedFromMonth,undefined);assert.deepEqual(restored.plans['2026-11'],b.plans['2026-11']);assert.deepEqual(restored.plans['2026-12'],deleted.plans['2026-12']);assert.deepEqual(restored.monthClosures,b.monthClosures);
 const again=restoreBudgetMonth(restored,deleted,{kind:'weekly',period:'2026-11',slot:'2026-11-16'});
 assert.equal(again.lines.find(l=>l.id==='old')!.deletedFromMonth,'2026-11');assert.equal(again.plans['2026-11'].old,undefined);
 const historical=restoreBudgetMonth(deleted,b,{kind:'monthly',period:'2026-10',slot:'final'});
 assert.equal(historical.lines.find(l=>l.id==='old')!.deletedFromMonth,'2026-11');assert.deepEqual(historical.plans['2026-11'],deleted.plans['2026-11']);
});
