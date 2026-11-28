import test from 'node:test';
import assert from 'node:assert/strict';
import { allocationSlices, pieSector } from '../src/shared/allocation.ts';
import { demoBudget } from '../src/shared/demo.ts';
import { monthInZone } from '../src/shared/budget.ts';

test('major buckets use exact income shares, excluding favorites duplication and carryover', () => {
  const budget = demoBudget(), month = monthInZone(budget.timezone);
  budget.plans[month] = { 'sample-0': 40000, 'sample-1': 10000, 'sample-2': 15000, 'sample-3': 5000 };
  const slices = allocationSlices(budget, month);
  assert.deepEqual(slices.map(s => [s.name, s.fraction, s.start, s.end]), [
    ['Savings', 0.25, 0, 0.25], ['Spending', 0.5, 0.25, 0.75], ['Unallocated', 0.25, 0.75, 1],
  ]);
  assert.match(pieSector(0, 0.25), /^M50 50 L50 2 A48 48 0 0 1 98 50 Z$/);
});

test('empty, all unallocated, full-circle and over-budget pies stay valid', () => {
  const budget = demoBudget(), month = monthInZone(budget.timezone);
  budget.plans[month] = {};
  assert.deepEqual(allocationSlices(budget, month), []);
  budget.plans[month] = { 'sample-0': 40000 };
  assert.equal(allocationSlices(budget, month)[0].fraction, 1);
  assert.equal((pieSector(0, 1).match(/A48/g) ?? []).length, 2);
  budget.plans[month] = { 'sample-0': 10000, 'sample-1': 30000, 'sample-2': 10000 };
  assert.deepEqual(allocationSlices(budget, month).map(s => s.fraction), [0.75, 0.25]);
  assert.match(pieSector(0, 0.75), /A48 48 0 1 1/);
  budget.plans[month]['sample-0'] = 0;
  assert.deepEqual(allocationSlices(budget, month).map(s => s.fraction), [0.75, 0.25]);
  budget.lines[1].startMonth = '2099-01';
  assert.equal(allocationSlices(budget, month).length, 1);
  assert.equal(allocationSlices(budget, month)[0].fraction, 1);
});
