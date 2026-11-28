import test from 'node:test';
import assert from 'node:assert/strict';
import { balance, isSavingsFund, monthLines, setFundCarryover, summary, type Budget } from '../src/shared/budget.ts';
import { lineProgress } from '../src/shared/progress.ts';
import { closeBudgetMonth, closeoutPreview, startBudgetMonth } from '../src/shared/closeout.ts';
import { editBudgetItem } from '../src/shared/organization.ts';
import { validateBudget, validateTransition } from '../src/shared/budget-document.ts';
const fixture = (): Budget => ({ schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 14, activeMonth: '2026-11', lines: [
  { id: 'income', name: 'Income', section: 'Income', group: '', favorite: false, carryover: false, openingCents: 0, startMonth: '2026-11' },
  { id: 'fund', name: 'Emergency fund', section: 'Savings', group: '', favorite: true, carryover: true, openingCents: 40000, startMonth: '2026-11', targetCents: 100000 },
  { id: 'fun', name: 'Fun money', section: 'Spending', group: '', favorite: true, carryover: true, rolloverKind: 'spending', openingCents: 10000, startMonth: '2026-11' },
], plans: { '2026-11': { income: 100000, fund: 20000, fun: 20000 } }, transactions: [{ id: 'fun-expense', lineId: 'fun', date: '2026-11-01', amountCents: 7500, kind: 'expense', payee: '', note: '' }] });
test('savings goals and carryover spending use distinct progress without changing balances or income', () => {
  const b = validateBudget(fixture()), fund = b.lines[1], fun = b.lines[2];
  assert.equal(isSavingsFund(fund), true); assert.equal(isSavingsFund(fun), false);
  assert.equal(lineProgress(fund, balance(b, fund, '2026-11')).fraction, .6);
  assert.deepEqual(lineProgress(fun, balance(b, fun, '2026-11')), { fraction: .75, amount: 22500, total: 30000, saved: false });
  assert.equal(balance(b, fun, '2026-12').opening, 22500);
  const corrected = setFundCarryover(b, 'fun', '2026-11', -5000);
  assert.equal(balance(corrected, fun, '2026-12').opening, 7500);
  assert.deepEqual(summary(corrected, '2026-11'), summary(b, '2026-11'));
});
test('carryover spending reserves its monthly allocation at closeout and cannot receive savings surplus', () => {
  const b = fixture(), preview = closeoutPreview(b, '2026-11', 'planned');
  assert.equal(preview.contributions, 40000); assert.equal(preview.surplus, 60000);
  const wrongBucket = { ...b, lines: b.lines.map(l => l.id === 'fun' ? { ...l, section: 'Savings' as const } : l) };
  assert.throws(() => closeBudgetMonth(wrongBucket, '2026-11', 'planned', 'fun', '2026-12-01T00:00:00Z'), /savings fund/);
  const closed = closeBudgetMonth(b, '2026-11', 'planned', 'fund', '2026-12-01T00:00:00Z');
  assert.equal(closed.plans['2026-11'].fun, 20000);
  assert.equal(balance(closed, closed.lines[2], '2026-12').opening, 22500);
  assert.equal(summary(closed, '2026-11').left, 0);
});
test('individual fund-to-carryover conversion preserves closed labels, target, balances, source activity and identity', () => {
  const before = validateBudget(startBudgetMonth(closeBudgetMonth(fixture(), '2026-11', 'planned', 'fund', '2026-12-01T00:00:00Z'), '2026-12', 'previous'));
  const prepared = editBudgetItem(before, 'fund', 'Emergency fund', 'Savings', '');
  const after = validateBudget({ ...prepared, lines: prepared.lines.map(l => { if (l.id !== 'fund') return l; const { targetCents, ...rest } = l; return { ...rest, rolloverKind: 'spending' as const }; }) });
  validateTransition(before, after);
  assert.equal(isSavingsFund(monthLines(after, '2026-11')[1]), true);
  assert.equal(monthLines(after, '2026-11')[1].targetCents, 100000);
  assert.equal(isSavingsFund(monthLines(after, '2026-12')[1]), false);
  assert.deepEqual(balance(before, before.lines[1], '2026-12'), balance(after, after.lines[1], '2026-12'));
  assert.deepEqual(before.transactions, after.transactions); assert.deepEqual(before.plans, after.plans);
  const tampered = structuredClone(after); tampered.monthClosures!['2026-11'].lineSnapshots!.fund.rolloverKind = 'spending';
  assert.throws(() => validateTransition(before, tampered), /summaries/);
});
test('invalid item types/targets are rejected and legacy funds remain funds', () => {
  const b = fixture(); assert.equal(isSavingsFund(validateBudget(b).lines[1]), true);
  assert.throws(() => validateBudget({ ...b, lines: b.lines.map(l => l.id === 'fun' ? { ...l, targetCents: 10000 } : l) }), /Only savings/);
  assert.throws(() => validateBudget({ ...b, lines: b.lines.map(l => l.id === 'income' ? { ...l, rolloverKind: 'fund' } : l) }), /Only carried/);
  assert.throws(() => validateBudget({ ...b, lines: b.lines.map(l => l.id === 'fun' ? { ...l, rolloverKind: 'unknown' } : l) }));
});
