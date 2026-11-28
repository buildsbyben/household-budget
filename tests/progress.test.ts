import test from 'node:test';
import assert from 'node:assert/strict';
import { balance, setFundCarryover, type Line, type Budget } from '../src/shared/budget.ts';
import { lineProgress } from '../src/shared/progress.ts';
const fund: Line = { id: 'fund', name: 'Savings', section: 'Savings', group: '', favorite: true, carryover: true, openingCents: 40000, startMonth: '2026-11', targetCents: 100000 };
test('fund progress uses carryover plus contributions minus activity against full target, not monthly spend', () => {
  let budget: Budget = { schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 14, activeMonth: '2026-11', lines: [fund], plans: { '2026-11': { fund: 20000 } }, transactions: [{ id: 'expense', lineId: 'fund', date: '2026-11-01', amountCents: 10000, kind: 'expense', payee: '', note: '' }] };
  assert.equal(lineProgress(fund, balance(budget, fund, '2026-11')).fraction, .5);
  budget.transactions.push({ ...budget.transactions[0], id: 'refund', kind: 'refund', amountCents: 5000 });
  assert.equal(lineProgress(fund, balance(budget, fund, '2026-11')).fraction, .55);
  budget = setFundCarryover(budget, 'fund', '2026-11', 65000);
  assert.equal(lineProgress(fund, balance(budget, fund, '2026-11')).fraction, .8);
  assert.equal(lineProgress(fund, balance(budget, fund, '2026-12')).fraction, .8);
});
test('fund bars handle missing targets, zero, negative balances and reaching/exceeding target without hiding balances', () => {
  for (const targetCents of [undefined, 0]) assert.equal(lineProgress({ ...fund, targetCents }, { planned: 100, actual: 100, remaining: 50000 }).fraction, 0);
  for (const [remaining, expected] of [[-5000, 0], [0, 0], [100000, 1], [120000, 1]]) {
    const progress = lineProgress(fund, { planned: 100, actual: 100, remaining });
    assert.equal(progress.fraction, expected); assert.equal(progress.amount, remaining);
  }
});
test('spending bars show remaining allowance, including the grocery example', () => {
  const line = { ...fund, carryover: false, section: 'Spending' as const };
  assert.deepEqual(lineProgress(line, { actual: 59800, planned: 73000, remaining: 13200 }), { fraction: 132 / 730, amount: 13200, total: 73000, saved: false });
  for (const [actual, remaining, fraction] of [[0, 73000, 1], [73000, 0, 0], [80000, -7000, 0], [-1000, 74000, 1]]) {
    const progress = lineProgress(line, { actual, planned: 73000, remaining });
    assert.equal(progress.fraction, fraction); assert.equal(progress.amount, remaining);
  }
  assert.equal(lineProgress(line, { actual: 100, planned: 0, remaining: -100 }).fraction, 0);
});
test('carryover spending includes carried money and monthly allowance without becoming a savings target', () => {
  const line = { ...fund, rolloverKind: 'spending' as const };
  assert.deepEqual(lineProgress(line, { planned: 20000, actual: 7500, remaining: 22500 }), { fraction: .75, amount: 22500, total: 30000, saved: false });
  assert.equal(lineProgress(line, { planned: 0, actual: 0, remaining: 10000 }).fraction, 1);
  assert.equal(lineProgress(line, { planned: 0, actual: 10000, remaining: -10000 }).fraction, 0);
});
test('income still measures money received against plan', () => {
  const line = { ...fund, carryover: false, section: 'Income' as const };
  assert.deepEqual(lineProgress(line, { actual: 2500, planned: 10000, remaining: 7500 }), { fraction: .25, amount: 2500, total: 10000, saved: false });
  assert.equal(lineProgress(line, { actual: 0, planned: 10000, remaining: 10000 }).fraction, 0);
  assert.equal(lineProgress(line, { actual: 12000, planned: 10000, remaining: -2000 }).fraction, 1);
  assert.equal(lineProgress(line, { actual: 100, planned: 0, remaining: -100 }).fraction, 0);
});
