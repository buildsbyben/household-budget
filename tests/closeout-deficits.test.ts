import test from 'node:test';
import assert from 'node:assert/strict';
import { balance, type Budget } from '../src/shared/budget.ts';
import { closeBudgetMonth, closeoutPreview, startBudgetMonth, reopenLastBudgetMonth } from '../src/shared/closeout.ts';
import { validateBudget, validateTransition } from '../src/shared/budget-document.ts';
const month = '2026-11', now = '2026-12-01T00:00:00Z';
function fixture(): Budget {
  const line = (id: string, section: 'Income'|'Spending'|'Savings', carryover: boolean, openingCents = 0) => ({ id, name: id, section, group: '', favorite: false, carryover, openingCents, startMonth: month });
  return { schemaVersion:1,currency:'USD',timezone:'UTC',sessionDays:14,activeMonth:month,
    lines:[line('income','Income',false),line('fun','Spending',false),{...line('carried','Spending',true),rolloverKind:'spending'},line('reserve','Savings',true,20000)],
    plans:{[month]:{income:100000,fun:6646,carried:10000,reserve:83354}},
    transactions:[{id:'income',lineId:'income',date:'2026-11-01',kind:'income',amountCents:100000,payee:'',note:''},{id:'expense',lineId:'carried',date:'2026-11-02',kind:'expense',amountCents:14990,payee:'',note:''}] };
}
test('fully allocated budget is not unallocated: trace unspent monthly allocation and separate negative carryover',()=>{
 const b=fixture(),p=closeoutPreview(b,month,'received');assert.equal(p.unallocated,0);assert.equal(p.surplus,6646);assert.deepEqual(p.unused,[{id:'fun',name:'fun',amountCents:6646}]);assert.deepEqual(p.deficits,[{id:'carried',name:'carried',amountCents:4990}]);assert.throws(()=>closeBudgetMonth(b,month,'received','reserve',now),/negative carried/);
});
test('explicit borrow-next-month preserves negative balance, source money, transactions and original starting plan',()=>{
 const b=fixture(),c=closeBudgetMonth(b,month,'received','reserve',now,{carried:{mode:'carry'}});validateTransition(b,validateBudget(c));
 assert.equal(balance(c,b.lines[2],month).remaining,-4990);assert.equal(c.monthClosures![month].reserveTransfers,undefined);
 const next=startBudgetMonth(c,'2026-12','previous');assert.equal(balance(next,b.lines[2],'2026-12').opening,-4990);assert.equal(balance(next,b.lines[2],'2026-12').remaining,5010);assert.deepEqual(next.plans['2026-12'],b.plans[month]);assert.deepEqual(c.transactions,b.transactions);
});
test('cover from savings conserves exact reserve totals, survives reload/next close, and reopening reverses it once',()=>{
 const b=fixture(),c=closeBudgetMonth(b,month,'received','reserve',now,{carried:{mode:'savings',fundId:'reserve'}});validateTransition(b,validateBudget(c));
 assert.deepEqual(c.monthClosures![month].reserveTransfers,[{fromId:'reserve',toId:'carried',amountCents:4990}]);assert.equal(balance(c,b.lines[2],month).remaining,0);assert.equal(balance(c,b.lines[3],month).remaining,105010);
 assert.equal(balance(c,b.lines[3],month).remaining+balance(c,b.lines[2],month).remaining,20000+83354+6646-4990);
 const next=startBudgetMonth(validateBudget(JSON.parse(JSON.stringify(c))),'2026-12','blank');assert.equal(balance(next,b.lines[2],'2026-12').opening,0);assert.equal(balance(next,b.lines[3],'2026-12').opening,105010);
 const twice=closeBudgetMonth(next,'2026-12','received',null,'2027-01-01T00:00:00Z');assert.equal(balance(twice,b.lines[3],'2026-12').opening,105010);assert.equal(balance(twice,b.lines[3],'2027-01').opening,105010);
 const reopened=reopenLastBudgetMonth(c,month);validateTransition(c,validateBudget(reopened));assert.deepEqual(reopened.plans,b.plans);assert.equal(balance(reopened,b.lines[2],month).remaining,-4990);assert.equal(balance(reopened,b.lines[3],month).remaining,103354);assert.deepEqual(c.transactions,b.transactions);assert.throws(()=>closeBudgetMonth(c,month,'received','reserve',now),/Only the open/);
});
test('source availability is shared across deficits; never overdraw a source or borrow not-yet-assigned surplus',()=>{
 const b=fixture();b.plans[month].reserve=0;b.lines[3].openingCents=6000;
 b.lines.push({...b.lines[2],id:'second',name:'Second'});b.plans[month].second=0;b.transactions.push({...b.transactions[1],id:'second-spend',lineId:'second',amountCents:2000});
 assert.throws(()=>closeBudgetMonth(b,month,'received','reserve',now,{carried:{mode:'savings',fundId:'reserve'},second:{mode:'savings',fundId:'reserve'}}),/enough/);
 assert.throws(()=>closeBudgetMonth(b,month,'received','reserve',now,{carried:{mode:'savings',fundId:'fun'},second:{mode:'carry'}}),/Choose a savings/);
 assert.throws(()=>closeBudgetMonth(b,month,'received','reserve',now,{carried:{mode:'savings',fundId:'carried'},second:{mode:'carry'}}),/Choose a savings/);
 assert.throws(()=>closeBudgetMonth(b,month,'received','reserve',now,{carried:{mode:'carry'},second:{mode:'carry'},missing:{mode:'carry'}}),/no longer matches/);
});
test('server recomputes transfers, rejects extra changes and protects closed records',()=>{
 const b=fixture(),c=closeBudgetMonth(b,month,'received','reserve',now,{carried:{mode:'savings',fundId:'reserve'}});
 const forged=structuredClone(c);forged.monthClosures![month].reserveTransfers![0].amountCents++;assert.throws(()=>validateTransition(b,validateBudget(forged)),/Finish saving/);
 const next=startBudgetMonth(c,'2026-12','blank');const changed=structuredClone(next);changed.monthClosures![month].deficitChoices!.carried={mode:'carry'};assert.throws(()=>validateTransition(next,validateBudget(changed)),/Closed month summaries/);
});
test('unspent can cover a deficit directly and save only the remainder without double counting',()=>{
 const b=fixture(), c=closeBudgetMonth(b,month,'received','reserve',now,{}, {carried:4990});
 validateTransition(b,validateBudget(c));assert.equal(c.plans[month].carried,14990);assert.equal(c.plans[month].reserve,85010);
 assert.equal(balance(c,b.lines[2],month).remaining,0);assert.equal(balance(c,b.lines[3],month).remaining,105010);
 assert.equal(c.monthClosures![month].surplusCents,1656);assert.equal(c.monthClosures![month].reserveTransfers,undefined);
 assert.deepEqual(c.monthClosures![month].unspentAllocations,{carried:4990});assert.deepEqual(c.transactions,b.transactions);
 const reload=validateBudget(JSON.parse(JSON.stringify(c))), next=startBudgetMonth(reload,'2026-12','previous');
 assert.equal(balance(next,b.lines[2],'2026-12').opening,0);assert.deepEqual(next.plans['2026-12'],b.plans[month]);
 const reopened=reopenLastBudgetMonth(reload,month);validateTransition(reload,validateBudget(reopened));assert.deepEqual(reopened.plans,b.plans);
 assert.equal(balance(reopened,b.lines[2],month).remaining,-4990);assert.throws(()=>closeBudgetMonth(c,month,'received','reserve',now,{}, {carried:4990}),/Only the open/);
});
test('partial unspent contributions combine with savings or negative rollover and conserve reserves',()=>{
 const b=fixture();
 for(const mode of ['carry','savings'] as const){
 const choices={carried:mode==='carry'?{mode} as const:{mode,fundId:'reserve'} as const};
 const p=closeoutPreview(b,month,'received',choices,{carried:2000});assert.equal(p.surplus,4646);
 const c=closeBudgetMonth(b,month,'received','reserve',now,choices,{carried:2000});validateTransition(b,validateBudget(c));
 assert.equal(balance(c,b.lines[2],month).remaining,mode==='carry'?-2990:0);
 assert.equal(balance(c,b.lines[3],month).remaining,mode==='carry'?108000:105010);
 assert.equal(balance(c,b.lines[2],month).remaining+balance(c,b.lines[3],month).remaining,105010);
 assert.deepEqual(c.monthClosures![month].templatePlan,b.plans[month]);assert.deepEqual(c.transactions,b.transactions);
 }
});
test('unspent allocation guards shared availability, exact amounts, stale recipients and server tampering',()=>{
 const b=fixture();b.lines.push({...b.lines[2],id:'second',name:'second'});b.transactions.push({...b.transactions[1],id:'second-spend',lineId:'second',amountCents:3000});
 const choices={carried:{mode:'carry'} as const,second:{mode:'carry'} as const};
 for(const allocations of [{carried:4990,second:3000},{carried:4991},{carried:-1},{carried:0},{carried:0.1},{carried:NaN},{carried:Infinity},{fun:100},{missing:100}] as Record<string, number>[])assert.throws(()=>closeBudgetMonth(b,month,'received','reserve',now,choices,allocations));
 const c=closeBudgetMonth(b,month,'received',null,now,choices,{carried:4990,second:1656});validateTransition(b,validateBudget(c));
 assert.equal(c.monthClosures![month].surplusCents,0);assert.equal(c.monthClosures![month].targetFundId,undefined);
 assert.equal(balance(c,b.lines[4],month).remaining,-1344);
 const forged=structuredClone(c);forged.monthClosures![month].unspentAllocations!.carried--;assert.throws(()=>validateTransition(b,validateBudget(forged)),/leftover budget/);
 const next=startBudgetMonth(c,'2026-12','blank'), changed=structuredClone(next);changed.monthClosures![month].unspentAllocations!.carried--;assert.throws(()=>validateTransition(next,validateBudget(changed)),/Closed month summaries/);
});
test('ordinary monthly overspending is already netted before unspent contributions',()=>{
 const b=fixture();b.transactions.push({...b.transactions[1],id:'fun-spend',lineId:'fun',amountCents:7646});
 const p=closeoutPreview(b,month,'received',{carried:{mode:'carry'}});assert.equal(p.availableUnspent,-1000);assert.equal(p.unused[0].amountCents,-1000);
 assert.throws(()=>closeBudgetMonth(b,month,'received',null,now,{carried:{mode:'carry'}},{carried:1}),/exceed/);
});
