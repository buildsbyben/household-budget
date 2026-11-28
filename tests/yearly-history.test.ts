import test from 'node:test';
import assert from 'node:assert/strict';
import { yearlyHistory, historyPeriods } from '../src/shared/history.ts';
import { summary, type Budget } from '../src/shared/budget.ts';
import { allocationSlices } from '../src/shared/allocation.ts';
import { archiveFixture } from './historical-fixture.ts';

function fixture(): Budget {
  return { schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 14,
    lines: [
      { id: 'pay', name: 'Pay', section: 'Income', group: '', favorite: true, carryover: false, openingCents: 0, startMonth: '2025-01' },
      { id: 'fund', name: 'Fund', section: 'Investing', group: '', favorite: true, carryover: true, openingCents: 999999, startMonth: '2025-01' },
      { id: 'removed', name: 'Removed', section: 'Spending', group: '', favorite: false, carryover: false, openingCents: 0, startMonth: '2025-01', deletedFromMonth: '2026-12' },
    ],
    plans: { '2025-12': { pay: 100000, fund: 20000 }, '2026-11': { pay: 300000, fund: 40000, removed: 10000 }, '2026-12': { pay: 100000, fund: 30000 } },
    monthClosures: { '2026-11': { closedAt: '2026-12-01T00:00:00Z', incomeBasis: 'received', surplusCents: 0, templatePlan: {}, lineSnapshots: { fund: { name: 'Old fund', section: 'Savings', group: '' } } } },
    transactions: [
      { id: 'pay', lineId: 'pay', date: '2026-11-01', amountCents: 250000, kind: 'income', payee: '', note: '' },
      { id: 'spend', lineId: 'removed', date: '2026-11-02', amountCents: 6000, kind: 'expense', payee: '', note: '' },
      { id: 'refund', lineId: 'removed', date: '2026-11-03', amountCents: 1000, kind: 'refund', payee: '', note: '' },
    ], historicalMonths: { '2026-10': archiveFixture() } };
}
test('annual totals mix archives and working history exactly once, preserving snapshots and refunds', () => {
  const budget = fixture(), before = structuredClone(budget);
  const years = yearlyHistory(budget);
  assert.deepEqual(years.map(value => value.year), ['2026', '2025']);
  const year = years[0];
  assert.equal(year.months.length, 3);
  assert.deepEqual(year.totals, { income: 600000, allocated: 90000, received: 450000, used: 120000, left: 510000 });
  assert.deepEqual(summary(year.allocationBudget, year.month), { ...year.totals, received: 0, used: 0 });
  const slices = allocationSlices(year.allocationBudget, year.month);
  assert.deepEqual(Object.fromEntries(slices.map(s => [s.id, s.amount])), { Savings: 40000, Investing: 30000, Spending: 20000, unallocated: 510000 });
  assert.ok(Math.abs(slices.reduce((sum, slice) => sum + slice.fraction, 0) - 1) < 1e-12);
  assert.deepEqual(budget, before, 'history projections never mutate or save financial records');
});
test('empty, transaction-only, archive precedence, zero and overbudget years', () => {
  const budget = fixture(); budget.plans = {}; budget.transactions = []; delete budget.historicalMonths;
  assert.deepEqual(yearlyHistory(budget), []);
  budget.transactions = [{ id: 'refund', lineId: 'fund', date: '2027-01-01', amountCents: 123, kind: 'refund', payee: '', note: '' }];
  assert.equal(yearlyHistory(budget)[0].totals.used, -123);
  budget.plans = { '2027-01': { fund: 1000 }, '2027-02': {} };
  const year = yearlyHistory(budget)[0];
  assert.equal(year.months.length, 2);
  assert.equal(year.totals.left, -1000);
  assert.deepEqual(allocationSlices(year.allocationBudget, year.month).map(s => s.id), ['Investing']);
  budget.historicalMonths = { '2026-10': archiveFixture() }; budget.plans['2026-10'] = { pay: 1 };
  assert.equal(historyPeriods(budget).filter(p => p.month === '2026-10').length, 1);
  assert.equal(yearlyHistory(budget).find(y => y.year === '2026')!.totals.received, 200000);
});
