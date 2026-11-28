import test from 'node:test';
import assert from 'node:assert/strict';
import { allocationReport, orderedSections, balance, monthLines, savingsAccounts, summary, type Budget, type Line } from '../src/shared/budget.ts';
import { allocationSlices } from '../src/shared/allocation.ts';
import { separateFutureExpenses, restoreOrganization } from '../src/shared/organization.ts';
import { validateBudget, validateTransition } from '../src/shared/budget-document.ts';
import { closeoutPreview, closeBudgetMonth } from '../src/shared/closeout.ts';
function fixture(): Budget {
 const line = (id: string, section: Line['section'], carryover = false): Line => ({ id, name: id, section, group: section === 'Savings' ? 'Reserve account' : '', carryover, favorite: true, openingCents: carryover ? 100000 : 0, startMonth: '2026-10', ...(carryover ? { rolloverKind: 'fund', targetCents: 200000 } : {}) });
 return validateBudget({ schemaVersion:1,currency:'USD',timezone:'UTC',sessionDays:14,activeMonth:'2026-11',lines:[line('pay','Income'),line('reserve','Savings',true),line('annual','Savings',true),line('retirement','Savings'),line('food','Spending')],plans:{'2026-10':{pay:100000,annual:10000},'2026-11':{pay:100000,reserve:20000,annual:10000,retirement:5000,food:30000}},transactions:[{id:'bill',lineId:'annual',date:'2026-11-02',kind:'expense',amountCents:12000,payee:'Provider',note:'Annual bill'},{id:'refund',lineId:'annual',date:'2026-11-03',kind:'refund',amountCents:1000,payee:'Provider',note:''}],monthClosures:{'2026-10':{closedAt:'2026-11-01T00:00:00Z',incomeBasis:'planned',surplusCents:0,templatePlan:{pay:100000,annual:10000}}}});
}
test('explicit future-expense separation changes classification only and freezes closed reporting',()=>{
 const before=fixture(), oldClosed=allocationSlices(before,'2026-10'), oldBalance=balance(before,before.lines[2],'2026-11');
 const after=validateBudget(separateFutureExpenses(before,['annual']));validateTransition(before,after);
 assert.equal(after.lines[2].section,'Future Expenses');assert.equal(orderedSections(after)[orderedSections(after).indexOf('Savings')+1],'Future Expenses');assert.deepEqual({...after.lines[2],section:'Savings'},before.lines[2]);
 assert.deepEqual(after.plans,before.plans);assert.deepEqual(after.transactions,before.transactions);assert.deepEqual(balance(after,after.lines[2],'2026-11'),oldBalance);
 assert.deepEqual(summary(after,'2026-11'),summary(before,'2026-11'));assert.deepEqual(allocationSlices(after,'2026-10'),oldClosed);assert.equal(monthLines(after,'2026-10')[2].section,'Savings');
 assert.deepEqual(savingsAccounts(after,'2026-11'),savingsAccounts(before,'2026-11'));
 assert.deepEqual(allocationReport(after,'2026-11'),{savings:25000,spending:40000,futureExpenses:10000,savingsRate:0.25,spendingRate:0.4});
 const slices=allocationSlices(after,'2026-11');assert.equal(slices.find(s=>s.id==='Future Expenses')!.fraction,0.1);assert.equal(slices.find(s=>s.id==='Spending')!.fraction,0.3);assert.equal(slices.find(s=>s.id==='Savings')!.fraction,0.25);assert.equal(slices.reduce((n,s)=>n+s.amount,0),100000);
 assert.deepEqual(restoreOrganization(after,before).lines,before.lines);
 const prior=closeoutPreview(before,'2026-11','planned'),next=closeoutPreview(after,'2026-11','planned');assert.deepEqual(next,prior);
 assert.throws(()=>closeBudgetMonth(after,'2026-11','planned','annual','2026-12-01T00:00:00Z'),/savings fund/);
 const closed=closeBudgetMonth(after,'2026-11','planned','reserve','2026-12-01T00:00:00Z');assert.equal(closed.monthClosures!['2026-11'].lineSnapshots!.annual.section,'Future Expenses');
});
test('classification requires explicit available IDs and an open month, with no automatic legacy changes',()=>{
 const b=fixture();assert.equal(validateBudget(b).lines[2].section,'Savings');
 for(const ids of [[],['annual','annual'],['pay'],['missing'],['food']])assert.throws(()=>separateFutureExpenses(b,ids));
 assert.throws(()=>separateFutureExpenses({...b,activeMonth:null},['annual']));
 assert.deepEqual(allocationReport({...b,plans:{}},'2026-11'),{savings:0,spending:0,futureExpenses:0,savingsRate:null,spendingRate:null});
 const over=separateFutureExpenses({...b,plans:{...b.plans,'2026-11':{pay:10000,reserve:20000,annual:10000}}},['annual']);
 assert.equal(allocationReport(over,'2026-11').savingsRate,2);assert.equal(allocationSlices(over,'2026-11').find(s=>s.id==='Savings')!.fraction,2/3);
});

test('future expenses keep a separate slice without ordinary spending or duplicate allocations',()=>{
 const b=separateFutureExpenses(fixture(),['annual']);b.plans['2026-11']={pay:100000,annual:10000};
 const slices=allocationSlices(b,'2026-11');assert.deepEqual(slices.map(s=>[s.name,s.amount,s.fraction]),[['Future Expenses',10000,0.1],['Unallocated',90000,0.9]]);
 assert.equal(allocationReport(b,'2026-11').spending,10000);assert.equal(summary(b,'2026-11').allocated,10000);
 b.plans['2026-11'].pay=5000;assert.equal(allocationSlices(b,'2026-11')[0].fraction,1);assert.equal(allocationReport(b,'2026-11').spendingRate,2);
 b.plans['2026-11'].pay=0;assert.equal(allocationReport(b,'2026-11').spendingRate,null);
});
