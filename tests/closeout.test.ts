import test from 'node:test';
import assert from 'node:assert/strict';
import { activeBudgetMonth, nextBudgetMonth, closeoutPreview, closeBudgetMonth, startBudgetMonth, reopenLastBudgetMonth } from '../src/shared/closeout.ts';
import { addTransaction, balance, copyPlan, summary, type Budget } from '../src/shared/budget.ts';
function fixture(): Budget {
  return { schemaVersion:1,currency:'USD',timezone:'UTC',sessionDays:30,activeMonth:'2026-01',lines:[
    {id:'income',name:'Income',section:'Income',group:'',favorite:false,carryover:false,openingCents:0,startMonth:'2026-01'},
    {id:'food',name:'Food',section:'Spending',group:'',favorite:true,carryover:false,openingCents:0,startMonth:'2026-01'},
    {id:'fund',name:'Reserve',section:'Savings',group:'',favorite:true,carryover:true,openingCents:20000,startMonth:'2026-01'},
    {id:'debt',name:'Debt',section:'Debt',group:'',favorite:false,carryover:false,openingCents:0,startMonth:'2026-01'},
  ],plans:{'2026-01':{income:100000,food:60000,fund:10000,debt:20000}},transactions:[
    {id:'i',lineId:'income',kind:'income',date:'2026-01-02',amountCents:90000,payee:'',note:''},
    {id:'e',lineId:'food',kind:'expense',date:'2026-01-02',amountCents:40000,payee:'',note:''},
    {id:'f',lineId:'fund',kind:'expense',date:'2026-01-02',amountCents:2000,payee:'',note:''},
    {id:'d',lineId:'debt',kind:'expense',date:'2026-01-02',amountCents:10000,payee:'',note:''},
  ]};
}
const now='2026-02-01T00:00:00Z';
test('next month is gated; closed month rejects changes and duplicate closure',()=>{
 const b=fixture();assert.throws(()=>startBudgetMonth(b,'2026-02','previous'),/Close the open month/);
 const closed=closeBudgetMonth(b,'2026-01','received','fund',now);assert.equal(activeBudgetMonth(closed),null);assert.equal(nextBudgetMonth(closed),'2026-02');
 assert.throws(()=>closeBudgetMonth(closed,'2026-01','received','fund',now));
 assert.throws(()=>copyPlan(closed,'2026-01'),/closed/);assert.throws(()=>addTransaction(closed,{...b.transactions[1],id:'new'}),/closed/);
 assert.throws(()=>startBudgetMonth(closed,'2026-03','blank'),/consecutive/);
});
test('closeout uses received income, nets ordinary activity, reserves funds and assigns surplus exactly once',()=>{
 const b=fixture(), preview=closeoutPreview(b,'2026-01','received');assert.deepEqual([preview.income,preview.expenses,preview.contributions,preview.surplus],[90000,50000,10000,30000]);
 const closed=closeBudgetMonth(b,'2026-01','received','fund',now);
 assert.deepEqual(closed.plans['2026-01'],{income:90000,food:40000,fund:40000,debt:10000});
 assert.equal(summary(closed,'2026-01').left,0);assert.equal(balance(closed,b.lines[2],'2026-01').remaining,58000);
 assert.deepEqual(closed.transactions,b.transactions);assert.deepEqual(b.plans['2026-01'],{income:100000,food:60000,fund:10000,debt:20000});
});
test('copy starts from the regular prior plan, carries final funds forward and never copies transactions or surplus again',()=>{
 const b=fixture(), closed=closeBudgetMonth(b,'2026-01','received','fund',now), next=startBudgetMonth(closed,'2026-02','previous');
 assert.deepEqual(next.plans['2026-02'],b.plans['2026-01']);assert.notEqual(next.plans['2026-02'],closed.monthClosures!['2026-01'].templatePlan);
 assert.equal(next.transactions.length,4);assert.equal(balance(next,b.lines[2],'2026-02').opening,58000);assert.equal(balance(next,b.lines[2],'2026-02').remaining,68000);
 assert.equal(balance(next,b.lines[1],'2026-02').remaining,60000);
 assert.throws(()=>addTransaction(next,{...b.transactions[1],id:'wrong',date:'2026-03-01'}),/closeout/);
});
test('blank plan retains derived carryover, while existing future data is preserved rather than overwritten',()=>{
 const b=fixture(), closed=closeBudgetMonth(b,'2026-01','received','fund',now), blank=startBudgetMonth(closed,'2026-02','blank');assert.deepEqual(blank.plans['2026-02'],{});assert.equal(balance(blank,b.lines[2],'2026-02').remaining,58000);
 assert.deepEqual(copyPlan(blank,'2026-02').plans['2026-02'],b.plans['2026-01']);
 const existing={...closed,plans:{...closed.plans,'2026-02':{food:1234}}};assert.throws(()=>startBudgetMonth(existing,'2026-02','previous'),/already has saved data/);
 assert.deepEqual(startBudgetMonth(existing,'2026-02','existing').plans['2026-02'],{food:1234});
});
test('planned-income choice is explicit; normal refunds are netted without inventing transactions',()=>{
 const b=fixture();b.transactions.push({...b.transactions[1],id:'r',kind:'refund',amountCents:5000});const p=closeoutPreview(b,'2026-01','planned');assert.equal(p.surplus,45000);
 const c=closeBudgetMonth(b,'2026-01','planned','fund',now);assert.equal(c.plans['2026-01'].food,35000);assert.equal(c.plans['2026-01'].income,100000);assert.equal(summary(c,'2026-01').left,0);assert.equal(c.transactions.length,b.transactions.length);
});
test('shortfalls, negative fund balances, excess refunds and invalid destination funds require review',()=>{
 const b=fixture();assert.throws(()=>closeBudgetMonth(b,'2026-01','received','food',now),/savings fund/);assert.throws(()=>closeBudgetMonth(b,'2026-01','received',null,now),/savings fund/);
 b.transactions[0].amountCents=20000;assert.throws(()=>closeBudgetMonth(b,'2026-01','received','fund',now),/exceed/);
 b.transactions[0].amountCents=90000;b.transactions[2].amountCents=50000;assert.throws(()=>closeBudgetMonth(b,'2026-01','received','fund',now),/negative carried/);
 b.transactions[2].amountCents=2000;b.transactions.push({...b.transactions[1],id:'refund',kind:'refund',amountCents:50000});assert.throws(()=>closeBudgetMonth(b,'2026-01','received','fund',now),/refunds exceeding/);
});
test('new savings fund carries surplus and reopening latest close restores the starting plan without changing activity',()=>{
 const b=fixture(), c=closeBudgetMonth(b,'2026-01','received',{id:'new-fund',name:'New reserve'},now);const fund=c.lines.find(l=>l.id==='new-fund')!;
 assert.equal(fund.carryover,true);assert.equal(balance(c,fund,'2026-02').opening,30000);
 const reopened=reopenLastBudgetMonth(c,'2026-01');assert.deepEqual(reopened.plans['2026-01'],b.plans['2026-01']);assert.deepEqual(reopened.transactions,b.transactions);assert.equal(balance(reopened,fund,'2026-01').remaining,0);
 assert.throws(()=>reopenLastBudgetMonth(startBudgetMonth(c,'2026-02','blank'),'2026-01'),/active month/);
});
test('zero-surplus closure needs no destination and legacy data is not silently marked closed',()=>{
 const b=fixture();b.transactions[0].amountCents=60000;const c=closeBudgetMonth(b,'2026-01','received',null,now);assert.equal(c.monthClosures!['2026-01'].surplusCents,0);
 delete b.activeMonth;assert.equal(activeBudgetMonth(b),'2026-01');assert.equal(b.monthClosures,undefined);
});
