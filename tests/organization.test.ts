import test from 'node:test';
import assert from 'node:assert/strict';
import { demoBudget } from '../src/shared/demo.ts';
import { balance, monthLines, nextMonth, orderedSections, summary, type Budget } from '../src/shared/budget.ts';
import { activeBudgetMonth, closeBudgetMonth, startBudgetMonth } from '../src/shared/closeout.ts';
import { allocationSlices } from '../src/shared/allocation.ts';
import { editBudgetItem, groupedLines, moveBudgetGroup, moveBudgetItem, renameBudgetGroup, reorderBucket, restoreOrganization } from '../src/shared/organization.ts';
const monthOf=(b:Budget)=>activeBudgetMonth(b)!;
test('bucket reordering normalizes old settings and leaves all plans and actual totals unchanged',()=>{
 const b=demoBudget(),month=monthOf(b),next=reorderBucket(b,'Spending','Income');assert.deepEqual(orderedSections(next),['Spending','Income','Savings','Investing','Future Expenses','Giving','Debt']);assert.equal(next.plans,b.plans);assert.equal(next.transactions,b.transactions);assert.deepEqual(summary(next,month),summary(b,month));
 const bad={...b,sectionOrder:['Spending','Spending','Fake'] as Budget['sectionOrder']};assert.deepEqual(orderedSections(bad),['Spending','Income','Savings','Investing','Future Expenses','Giving','Debt']);
});
test('moving a funded item between non-income buckets preserves stable identity, transactions, money and future carryover',()=>{
 const b=demoBudget(),month=monthOf(b),fund=b.lines[1],before=balance(b,fund,month),next=moveBudgetItem(b,fund.id,'Spending','sample-2','Essentials'),moved=next.lines.find(l=>l.id===fund.id)!;
 assert.equal(moved.carryover,true);assert.equal(moved.openingCents,fund.openingCents);assert.equal(moved.favorite,fund.favorite);assert.deepEqual(balance(next,moved,month),before);assert.equal(next.plans,b.plans);assert.equal(next.transactions,b.transactions);assert.deepEqual(summary(next,month),summary(b,month));assert.equal(next.lines.filter(l=>l.id===fund.id).length,1);
});
test('item reorder stays visible in grouped order and moving to empty buckets does not lose or duplicate items',()=>{
 const b=demoBudget(),next=moveBudgetItem(b,'sample-4','Spending','sample-3','Everyday');assert.deepEqual(groupedLines(next.lines,'Spending').filter(l=>l.group==='Everyday').map(l=>l.id),['sample-4','sample-3','sample-5']);
 const empty={...b,lines:b.lines.filter(l=>l.section!=='Giving')},moved=moveBudgetItem(empty,'sample-3','Giving');assert.equal(moved.lines.find(l=>l.id==='sample-3')!.group,'');assert.equal(moved.lines.length,empty.lines.length);assert.equal(groupedLines(moved.lines,'Giving')[0].id,'sample-3');
});
test('renaming and moving income to an expense bucket is rejected without reclassifying money',()=>{
 const b=demoBudget();assert.throws(()=>moveBudgetItem(b,'sample-0','Spending'),/Income/);assert.throws(()=>editBudgetItem(b,'sample-3','Food','Income',''),/Income/);assert.throws(()=>editBudgetItem(b,'sample-3','  ','Spending',''),/name/);assert.equal(editBudgetItem(b,'sample-3','  Food  ','Giving','Community').lines.find(l=>l.id==='sample-3')!.name,'Food');
});
test('whole-group rename and order preserve individual records and allow case-only renaming',()=>{
 const b=demoBudget(),renamed=renameBudgetGroup(b,'Spending','Everyday','daily');assert.equal(renamed.lines.filter(l=>l.group==='daily').length,3);assert.equal(renamed.transactions,b.transactions);assert.equal(renameBudgetGroup(b,'Spending','Everyday','everyday').lines.filter(l=>l.group==='everyday').length,3);assert.throws(()=>renameBudgetGroup(b,'Spending','Everyday','Essentials'),/already exists/);
 const moved=moveBudgetGroup(b,'Spending','Everyday','Essentials');assert.deepEqual([...new Set(groupedLines(moved.lines,'Spending').map(l=>l.group))],['Everyday','Essentials','Looking ahead']);
});
test('legacy closed months gain frozen labels, buckets and order before organization changes; open/future months use new layout',()=>{
 const b=demoBudget(),month=monthOf(b),closed=closeBudgetMonth(b,month,'received','sample-1','2026-11-30T22:00:00Z');delete closed.monthClosures![month].lineSnapshots;delete closed.monthClosures![month].lineOrder;delete closed.monthClosures![month].sectionOrder;
 const originalPie=allocationSlices(closed,month),originalSummary=summary(closed,month);const next=editBudgetItem(reorderBucket(closed,'Spending','Income'),'sample-1','Reserve','Spending','Funds');
 assert.equal(monthLines(next,month).find(l=>l.id==='sample-1')!.name,'Rainy day fund');assert.equal(monthLines(next,month).find(l=>l.id==='sample-1')!.section,'Savings');assert.deepEqual(allocationSlices(next,month),originalPie);assert.deepEqual(summary(next,month),originalSummary);assert.deepEqual(orderedSections(next,month),orderedSections(b));
 assert.equal(next.lines.find(l=>l.id==='sample-1')!.name,'Reserve');assert.equal(orderedSections(next)[0],'Spending');assert.equal(next.plans,closed.plans);assert.equal(next.transactions,closed.transactions);
});
test('new closeouts capture organization and copying the next month retains identity/carryover without duplicated allocation',()=>{
 const b=demoBudget(),month=monthOf(b),renamed=editBudgetItem(b,'sample-3','Food','Giving',''),closed=closeBudgetMonth(renamed,month,'received','sample-1','2026-11-30T22:00:00Z');assert.equal(closed.monthClosures![month].lineSnapshots!['sample-3'].section,'Giving');const following=nextMonth(month,1);const next=startBudgetMonth(closed,following,'previous');assert.equal(next.lines.find(l=>l.id==='sample-3')!.name,'Food');assert.equal(next.transactions.length,b.transactions.length);assert.equal(next.plans[following]['sample-1'],35000);
});
test('Undo restores organization only, preserving newer financial changes, lifecycle records, and newly added items',()=>{
 const b=demoBudget(),month=monthOf(b),organized=editBudgetItem(reorderBucket(b,'Debt','Income'),'sample-3','Food','Giving',''),newer={...organized,plans:{...organized.plans,[month]:{...organized.plans[month],'sample-3':99999}},transactions:[...organized.transactions,{...organized.transactions[1],id:'new'}],lines:[...organized.lines,{...organized.lines[2],id:'new-line',name:'New item'}]};const undone=restoreOrganization(newer,b);assert.equal(undone.lines.find(l=>l.id==='sample-3')!.name,'Groceries');assert.deepEqual(orderedSections(undone),orderedSections(b));assert.equal(undone.plans,newer.plans);assert.equal(undone.transactions,newer.transactions);assert.ok(undone.lines.some(l=>l.id==='new-line'));
});

test('current chart follows item moves and bucket ordering while keeping bucket colors and exact planned totals',()=>{
 const b=demoBudget(),month=monthOf(b),original=allocationSlices(b,month),moved=editBudgetItem(reorderBucket(b,'Giving','Savings'),'sample-3','Food','Giving','');const slices=allocationSlices(moved,month);assert.equal(slices[0].id,'Giving');assert.equal(slices.find(s=>s.id==='Giving')!.amount,75000);assert.equal(slices.find(s=>s.id==='Spending')!.amount,210000);assert.equal(slices.find(s=>s.id==='Spending')!.color,original.find(s=>s.id==='Spending')!.color);assert.equal(slices.find(s=>s.id==='unallocated')!.amount,75000);assert.equal(slices.reduce((sum,s)=>sum+s.amount,0),420000);
});
