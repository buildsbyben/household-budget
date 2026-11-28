import test from 'node:test';
import assert from 'node:assert/strict';
import { balance, monthLines, type Budget } from '../src/shared/budget.ts';
import { setItemType } from '../src/shared/item-type.ts';
import { validateBudget, validateTransition } from '../src/shared/budget-document.ts';
import { closeBudgetMonth, reopenLastBudgetMonth, startBudgetMonth } from '../src/shared/closeout.ts';
const fixture = (): Budget => validateBudget({ schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 14, activeMonth: '2026-02', lines: [{ id: 'item', name: 'Item', section: 'Spending', group: '', favorite: true, carryover: false, openingCents: 0, startMonth: '2026-01' }], plans: { '2026-01': { item: 5000 }, '2026-02': { item: 2000 } }, transactions: [{ id: 'spent', lineId: 'item', date: '2026-01-02', amountCents: 3000, kind: 'expense', payee: '', note: '' }], monthClosures: { '2026-01': { closedAt: '2026-02-01T00:00:00Z', incomeBasis: 'planned', surplusCents: 0, templatePlan: { item: 5000 } } } });
const convert = (before: Budget, type: 'monthly' | 'spending' | 'fund', opening = 0, target = 0) => {
  const next = validateBudget(setItemType(before, 'item', before.activeMonth!, type, opening, target));
  validateTransition(before, next);
  return next;
};
test('monthly to carryover starts in the open month, preserving activity and closed meaning', () => {
  const before = fixture(), next = convert(before, 'spending');
  assert.equal(next.lines[0].id, before.lines[0].id);
  assert.deepEqual(next.plans, before.plans); assert.deepEqual(next.transactions, before.transactions);
  assert.equal(balance(next, next.lines[0], '2026-02').opening, 0);
  assert.equal(balance(next, next.lines[0], '2026-03').opening, 2000);
  assert.deepEqual(balance(next, next.lines[0], '2026-01'), balance(before, before.lines[0], '2026-01'));
  assert.equal(monthLines(next, '2026-01')[0].carryover, false);
  assert.equal(monthLines(next, '2026-02')[0].rolloverKind, 'spending');
  assert.deepEqual(validateBudget(JSON.parse(JSON.stringify(next))), next);
});
test('explicit negative carried-in amounts and fund targets work in either direction', () => {
  const before = fixture(), fund = convert(before, 'fund', -1500, 100000);
  assert.equal(balance(fund, fund.lines[0], '2026-02').opening, -1500);
  assert.equal(balance(fund, fund.lines[0], '2026-03').opening, 500);
  const spending = convert(fund, 'spending', -1500);
  assert.equal(spending.lines[0].targetCents, undefined);
  assert.deepEqual(balance(spending, spending.lines[0], '2026-02'), balance(fund, fund.lines[0], '2026-02'));
  const monthly = convert(spending, 'monthly');
  assert.equal(balance(monthly, monthly.lines[0], '2026-02').opening, 0);
  assert.deepEqual(monthly.fundAdjustments, spending.fundAdjustments);
  assert.equal(convert(monthly, 'spending').lines[0].carryover, true);
});
test('fund to monthly retains origin and historical corrections without changing closed balances', () => {
  const before = fixture(); before.lines[0].carryover = true; before.lines[0].openingCents = 10000;
  before.fundAdjustments = { '2026-01': { item: -1000 }, '2026-02': { item: 2000 } };
  const monthly = convert(before, 'monthly');
  assert.equal(monthly.lines[0].openingCents, 10000);
  assert.equal(monthLines(monthly, '2026-01')[0].carryover, true);
  assert.deepEqual(balance(monthly, monthly.lines[0], '2026-01'), balance(before, before.lines[0], '2026-01'));
  assert.equal(balance(monthly, monthly.lines[0], '2026-03').opening, 0);
  const again = convert(monthly, 'spending', 7000);
  assert.equal(balance(again, again.lines[0], '2026-03').opening, 9000);
});
test('conversion survives closeout, next month and reopening without duplicate carryover', () => {
  const fund = convert(fixture(), 'spending', 1000);
  // No income: set contributions to zero for a valid zero-surplus closeout.
  fund.plans['2026-02'].item = 0;
  const closed = closeBudgetMonth(fund, '2026-02', 'planned', null, '2026-03-01T00:00:00Z');
  const reopened = validateBudget(reopenLastBudgetMonth(closed, '2026-02'));
  validateTransition(validateBudget(closed), reopened);
  assert.equal(balance(reopened, reopened.lines[0], '2026-02').opening, 1000);
  const march = startBudgetMonth(closed, '2026-03', 'blank');
  const monthly = validateBudget(setItemType(march, 'item', '2026-03', 'monthly'));
  validateTransition(validateBudget(march), monthly);
  assert.equal(balance(monthly, monthly.lines[0], '2026-02').opening, 1000);
  assert.equal(monthLines(monthly, '2026-02')[0].carryover, true);
});
test('closed/unopened conversion, income reclassification and historical snapshot tampering are denied', () => {
  const before = fixture();
  assert.throws(() => setItemType(before, 'item', '2026-01', 'spending'));
  assert.throws(() => setItemType(before, 'item', '2026-03', 'spending'));
  for (const target of [-1, 1.5, Infinity]) assert.throws(() => setItemType(before, 'item', '2026-02', 'fund', 0, target));
  const income = fixture(); income.lines[0].section = 'Income';
  assert.throws(() => setItemType(income, 'item', '2026-02', 'spending'));
  const next = convert(before, 'spending'); next.monthClosures!['2026-01'].lineSnapshots!.item.carriedInCents = 1;
  assert.throws(() => validateTransition(before, next), /summaries/);
  const unfrozen = { ...before, lines: next.lines };
  assert.throws(() => validateTransition(before, unfrozen), /summaries/);
});

test('savings funds can be converted without targets, add a goal later and clear it without losing money or history', () => {
 const before=fixture(), fund=convert(before,'fund',7000);
 assert.equal(fund.lines[0].targetCents,undefined);
 assert.equal(fund.lines[0].rolloverKind,'fund');assert.equal(fund.lines[0].id,before.lines[0].id);
 assert.deepEqual(fund.transactions,before.transactions);assert.deepEqual(fund.plans,before.plans);
 assert.equal(balance(fund,fund.lines[0],'2026-02').opening,7000);
 assert.deepEqual(balance(fund,fund.lines[0],'2026-01'),balance(before,before.lines[0],'2026-01'));
 const targeted=convert(fund,'fund',7000,100000), cleared=convert(targeted,'fund',7000);
 assert.equal(targeted.lines[0].targetCents,100000);assert.equal(cleared.lines[0].targetCents,undefined);
 assert.deepEqual(balance(cleared,cleared.lines[0],'2026-02'),balance(fund,fund.lines[0],'2026-02'));
 assert.deepEqual(cleared.transactions,before.transactions);
 assert.deepEqual(validateBudget(JSON.parse(JSON.stringify(cleared))),cleared);
});
