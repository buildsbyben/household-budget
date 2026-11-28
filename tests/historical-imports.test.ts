import { archiveFixture } from './historical-fixture.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { addHistoricalMonths, historicalSummary, historicalItemBalance } from '../src/shared/historical-imports.ts';
import { validateBudget, validateTransition } from '../src/shared/budget-document.ts';
import { balance, summary, type Budget } from '../src/shared/budget.ts';
function working():Budget{return {schemaVersion:1,currency:'USD',timezone:'UTC',sessionDays:14,activeMonth:'2026-11',lines:[{id:'current',name:'Current reserve',section:'Savings',group:'Bank',favorite:true,carryover:true,openingCents:30000,startMonth:'2026-11'}],plans:{'2026-11':{current:10000}},transactions:[]};}
test('historical snapshots preserve source signs, real dates, month assignment, plan and balances without touching current money',()=>{
 const before=working(),archive=archiveFixture(),next=validateBudget(addHistoricalMonths(before,[archive],'2026-11'));validateTransition(before,next);
 assert.deepEqual({...next,historicalMonths:undefined},{...before,historicalMonths:undefined});
 assert.deepEqual(balance(next,next.lines[0],'2026-11'),balance(before,before.lines[0],'2026-11'));assert.deepEqual(summary(next,'2026-11'),summary(before,'2026-11'));
 assert.deepEqual(historicalSummary(archive),{income:200000,allocated:10000,received:200000,used:115000,left:190000});
 assert.deepEqual(historicalItemBalance(archive.items[1]),{planned:10000,actual:115000,remaining:15000});
 assert.equal(archive.items[0].allocations[0].date,'2026-09-29');assert.equal(archive.month,'2026-10');assert.equal(archive.sourceStatus,'OPEN');assert.equal(archive.items[1].allocations[0].whole,false);assert.equal(archive.items[1].startingBalanceCents,80000);
 assert.deepEqual(validateBudget(JSON.parse(JSON.stringify(next))).historicalMonths,next.historicalMonths);
});
test('import exclusion, overlap, duplicate identity and strict source validation fail without overwrites',()=>{
 const b=working(),archive=archiveFixture(),next=addHistoricalMonths(b,[archive],'2026-11');
 assert.throws(()=>addHistoricalMonths(next,[archive],'2026-11'),/already imported/);
 assert.throws(()=>addHistoricalMonths(b,[{...archive,month:'2026-11'}],'2026-11'),/excluded/);
 assert.throws(()=>addHistoricalMonths({...b,plans:{...b.plans,'2026-10':{}}},[archive],'2026-11'),/replace/);
 assert.throws(()=>validateBudget({...next,historicalMonths:{'2026-09':archive}}));
 assert.throws(()=>addHistoricalMonths(b,[{...archive,items:[archive.items[0],archive.items[0]]}],'2026-11'),/unique/);
 const modified=structuredClone(next);modified.historicalMonths!['2026-10'].items[0].plannedCents=1;assert.throws(()=>validateTransition(next,modified),/read-only/);
 assert.throws(()=>validateTransition(b,{...next,plans:{'2026-11':{current:1}}}),/separately/);
 const invalid=structuredClone(archive);invalid.items[0].allocations[0].date='2026-02-30';assert.throws(()=>addHistoricalMonths(b,[invalid],'2026-11'));
});

test('historical allocation projection keeps source categories and plans without carrying old money into the chart', async () => {
 const { historicalAllocationBudget } = await import('../src/shared/historical-imports.ts');
 const { allocationReport } = await import('../src/shared/budget.ts');
 const { parseNavigation } = await import('../src/shared/navigation.ts');
 const archive=archiveFixture(), before=JSON.stringify(archive), workingBudget=working();
 const projection=historicalAllocationBudget(archive,workingBudget);
 assert.deepEqual(summary(projection,archive.month),{income:200000,allocated:10000,left:190000,used:0,received:0});
 assert.equal(allocationReport(projection,archive.month).spending,10000);
 assert.equal(JSON.stringify(archive),before);
 const stored=addHistoricalMonths(workingBudget,[archive],'2026-11');
 for(const hash of ['#/budget?archive=2026-10','#/history?archive=2026-10']) assert.deepEqual(parseNavigation(hash,stored),{tab:'budget',settingsPage:'menu',archiveMonth:'2026-10'});
 assert.equal(parseNavigation('#/budget?archive=2026-11',stored).archiveMonth,undefined);
 assert.equal(parseNavigation('#/settings?archive=2026-10',stored).archiveMonth,undefined);
 assert.equal(parseNavigation('#/budget?archive=toString',stored).archiveMonth,undefined);
});
