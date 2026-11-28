import test from 'node:test';
import assert from 'node:assert/strict';
import { addTransaction, removeTransaction, monthLines, balance, type Budget } from '../src/shared/budget.ts';
import { singlePaymentStatus, setSinglePayment, recordSinglePayment, undoSinglePayment, singlePaymentEntry } from '../src/shared/single-payment.ts';
import { validateBudget, validateTransition } from '../src/shared/budget-document.ts';
const fixture = (): Budget => validateBudget({schemaVersion:1,currency:'USD',timezone:'UTC',sessionDays:14,activeMonth:'2026-11',lines:[{id:'item',name:'Water',section:'Spending',group:'',favorite:false,carryover:false,openingCents:0,startMonth:'2026-10'}],plans:{'2026-10':{item:4000},'2026-11':{item:5000}},transactions:[],monthClosures:{'2026-10':{closedAt:'2026-11-01T00:00:00Z',incomeBasis:'planned',surplusCents:0,templatePlan:{item:4000}}}});
const transaction = (id:string, amountCents:number, kind:'expense'|'refund'|'income'='expense') => ({id,lineId:'item',date:'2026-11-13',amountCents,kind,payee:'Water',note:''});
test('Single payment is opt-in, round-trips without altering money and freezes closed settings',()=>{
 const before=fixture(), next=validateBudget(setSinglePayment(before,'item','2026-11',true));validateTransition(before,next);
 assert.equal(before.lines[0].singlePayment,undefined);assert.equal(next.lines[0].singlePayment,true);
 assert.equal(monthLines(next,'2026-10')[0].singlePayment,false);assert.equal(monthLines(next,'2026-11')[0].singlePayment,true);
 assert.deepEqual(balance(next,next.lines[0],'2026-11'),balance(before,before.lines[0],'2026-11'));
 assert.deepEqual(next.transactions,before.transactions);assert.deepEqual(next.plans,before.plans);
 assert.deepEqual(validateBudget(JSON.parse(JSON.stringify(next))),next);
 const off=validateBudget(setSinglePayment(next,'item','2026-11',false));validateTransition(next,off);assert.equal(off.lines[0].singlePayment,false);
 assert.throws(()=>setSinglePayment(next,'item','2026-10',false),/closed/);
 assert.throws(()=>setSinglePayment(next,'item','2026-12',false),/Open this month/);
 assert.throws(()=>validateBudget({...next,lines:[{...next.lines[0],singlePayment:'yes'}]}),/invalid/);
});
test('completion derives from monthly net activity, partial/extra payments, refunds and removal',()=>{
 let budget=setSinglePayment(fixture(),'item','2026-11',true);const state=()=>singlePaymentStatus(budget,budget.lines[0],'2026-11');
 assert.deepEqual(state(),{remaining:5000,complete:false,planned:5000});
 budget=addTransaction(budget,transaction('partial',2000));assert.equal(state().remaining,3000);assert.equal(state().complete,false);
 const payment=transaction('rest',3000);budget=addTransaction(budget,payment);assert.equal(state().complete,true);
 assert.deepEqual(addTransaction(budget,payment),budget,'same confirmation cannot duplicate a transaction');
 budget=addTransaction(budget,transaction('extra',1000));assert.equal(state().remaining,0);assert.equal(state().complete,true);
 budget=addTransaction(budget,transaction('refund',2000,'refund'));assert.equal(state().remaining,1000);assert.equal(state().complete,false);
 budget=removeTransaction(budget,'rest');assert.equal(state().remaining,4000);
 assert.equal(singlePaymentStatus(budget,budget.lines[0],'2026-12').complete,false);
});
test('income and carryover use the monthly plan, never old balances or savings targets',()=>{
 for(const section of ['Income','Spending','Savings'] as const){
  const b=fixture();b.lines[0]={...b.lines[0],section,carryover:section!=='Income',openingCents:section==='Income'?0:100000,...(section==='Savings'?{targetCents:500000,rolloverKind:'fund' as const}:{})};
  const next=addTransaction(b,transaction('part',1234,section==='Income'?'income':'expense'));
  assert.equal(singlePaymentStatus(next,next.lines[0],'2026-11').remaining,3766);
 }
 const b=fixture();b.plans['2026-11'].item=0;assert.deepEqual(singlePaymentStatus(b,b.lines[0],'2026-11'),{remaining:0,complete:false,planned:0});
});

test('one-tap pays only the remainder, persists provenance and undo preserves manual activity',()=>{
 for (const section of ['Spending','Income','Savings'] as const) {
  let b=setSinglePayment(fixture(),'item','2026-11',true);b.lines[0].section=section;
  b=addTransaction(b,transaction('manual',2000,section==='Income'?'income':'expense'));
  const paid=validateBudget(recordSinglePayment(b,'item','2026-11','shortcut','2026-11-13'));
  validateTransition(b,paid);assert.equal(paid.transactions[1].amountCents,3000);
  assert.equal(paid.transactions[1].kind,section==='Income'?'income':'expense');
  assert.equal(singlePaymentStatus(paid,paid.lines[0],'2026-11').complete,true);
  assert.deepEqual(recordSinglePayment(paid,'item','2026-11','shortcut','2026-11-13'),paid);
  assert.deepEqual(recordSinglePayment(paid,'item','2026-11','different','2026-11-13'),paid);
  const reloaded=validateBudget(JSON.parse(JSON.stringify(paid)));
  assert.equal(singlePaymentEntry(reloaded,'item','2026-11')?.id,'shortcut');
  const undone=undoSinglePayment(reloaded,'item','2026-11');validateTransition(reloaded,undone);
  assert.deepEqual(undone,b);assert.equal(singlePaymentEntry(undone,'item','2026-10'),undefined);
  assert.deepEqual(undoSinglePayment(b,'item','2026-11'),b);
  const changed=structuredClone(paid);delete changed.transactions[1].singlePayment;
  assert.throws(()=>validateTransition(paid,changed),/origin/);
 }
});
test('refunds reopen one-tap remainder; undo targets latest shortcut only',()=>{
 let b=setSinglePayment(fixture(),'item','2026-11',true);
 b=recordSinglePayment(b,'item','2026-11','first','2026-11-13');
 b=addTransaction(b,transaction('refund',1000,'refund'));
 b=recordSinglePayment(b,'item','2026-11','second','2026-11-13');
 assert.equal(b.transactions.at(-1)?.amountCents,1000);
 b=undoSinglePayment(b,'item','2026-11');assert.deepEqual(b.transactions.map(t=>t.id),['first','refund']);
 assert.equal(singlePaymentStatus(b,b.lines[0],'2026-11').remaining,1000);
});
test('one-tap guards zero plans, inactive/closed months, dates and disabled items',()=>{
 const off=fixture();assert.throws(()=>recordSinglePayment(off,'item','2026-11','x','2026-11-13'),/Enable/);
 const b=setSinglePayment(off,'item','2026-11',true);
 assert.throws(()=>recordSinglePayment(b,'item','2026-10','x','2026-10-13'),/closed/);
 assert.throws(()=>undoSinglePayment(b,'item','2026-10'),/closed/);
 assert.throws(()=>recordSinglePayment(b,'item','2026-12','x','2026-12-13'),/Open this month/);
 assert.throws(()=>recordSinglePayment(b,'item','2026-11','x','2026-12-13'),/selected month/);
 b.plans['2026-11'].item=0;assert.deepEqual(recordSinglePayment(b,'item','2026-11','x','2026-11-13'),b);
});

test('confirmed lower payments remain paid, receipts can differ, and later refunds reopen completion',()=>{
 for (const section of ['Spending','Income'] as const) {
  const b=setSinglePayment(fixture(),'item','2026-11',true);b.lines[0].section=section;
  const paid=validateBudget(recordSinglePayment(b,'item','2026-11','paid','2026-11-11',undefined,{amountCents:3500}));
  validateTransition(b,paid);assert.equal(singlePaymentStatus(paid,paid.lines[0],'2026-11').complete,true);
  assert.equal(singlePaymentEntry(paid,'item','2026-11')?.date,'2026-11-11');
  assert.equal(singlePaymentStatus(paid,paid.lines[0],'2026-11').remaining,1500);
  assert.deepEqual(undoSinglePayment(paid,'item','2026-11'),b);
  const higher=recordSinglePayment(b,'item','2026-11','higher','2026-11-12',undefined,{amountCents:6000});
  assert.equal(singlePaymentStatus(higher,higher.lines[0],'2026-11').complete,true);
  if(section==='Spending') {
   const refund=addTransaction(paid,transaction('refund',1000,'refund'));
   assert.equal(singlePaymentStatus(refund,refund.lines[0],'2026-11').complete,false);
  }
 }
});
test('payment and remainder reallocation save atomically, conserve allocations and undo after reload',()=>{
 let b=setSinglePayment(fixture(),'item','2026-11',true);
 b.lines.push({...b.lines[0],id:'target',name:'Groceries',singlePayment:false});b.plans['2026-11'].target=1000;
 b=addTransaction(b,transaction('manual',1000));
 const paid=validateBudget(recordSinglePayment(b,'item','2026-11','paid','2026-11-11',undefined,{amountCents:2500,remainderTargetId:'target'}));
 validateTransition(b,paid);assert.deepEqual(paid.plans['2026-11'],{item:3500,target:2500});
 assert.equal(paid.transactions.at(-1)?.amountCents,2500);
 assert.deepEqual(paid.transactions.at(-1)?.singlePaymentRemainder,{targetId:'target',amountCents:1500});
 assert.deepEqual(recordSinglePayment(paid,'item','2026-11','paid','2026-11-11',undefined,{amountCents:2500,remainderTargetId:'target'}),paid);
 const restored=undoSinglePayment(validateBudget(JSON.parse(JSON.stringify(paid))),'item','2026-11');
 validateTransition(paid,restored);assert.deepEqual(restored,b);
 assert.deepEqual(removeTransaction(paid,'paid'),b,'activity deletion also reverses its allocation move');
 const edited=structuredClone(paid);edited.plans['2026-11'].target+=700;edited.plans['2026-11'].item+=200;
 const undone=undoSinglePayment(edited,'item','2026-11');assert.deepEqual(undone.plans['2026-11'],{item:5200,target:1700});
 edited.plans['2026-11'].target=0;assert.throws(()=>undoSinglePayment(edited,'item','2026-11'),/Restore/);assert.equal(edited.transactions.length,2);
 const tampered=structuredClone(paid);tampered.transactions.at(-1)!.singlePaymentRemainder!.amountCents=100;
 assert.throws(()=>validateTransition(paid,tampered),/origin/);
 for(const target of ['item','missing']) assert.throws(()=>recordSinglePayment(b,'item','2026-11','bad','2026-11-11',undefined,{amountCents:2500,remainderTargetId:target}),/another/);
 for(const amountCents of [0,-1,1.5,Infinity]) assert.throws(()=>recordSinglePayment(b,'item','2026-11','bad','2026-11-11',undefined,{amountCents}),/positive/);
 b.lines[1].section='Income';assert.throws(()=>recordSinglePayment(b,'item','2026-11','bad','2026-11-11',undefined,{amountCents:2500,remainderTargetId:'target'}),/non-income/);
 assert.throws(()=>recordSinglePayment(b,'item','2026-11','bad','2026-11-31',undefined,{amountCents:2500}),/valid date/);
});
