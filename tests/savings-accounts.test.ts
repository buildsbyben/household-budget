import test from 'node:test';
import assert from 'node:assert/strict';
import { savingsAccounts, summary, type Budget } from '../src/shared/budget.ts';
import { closeBudgetMonth, startBudgetMonth } from '../src/shared/closeout.ts';
import { editBudgetItem, renameBudgetGroup } from '../src/shared/organization.ts';
import { validateBudget, validateTransition } from '../src/shared/budget-document.ts';
const fixture = (): Budget => ({ schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 14, activeMonth: '2026-11', lines: [
  { id: 'emergency', name: 'Emergency fund', section: 'Savings', group: 'Main savings', favorite: true, carryover: true, openingCents: 40000, startMonth: '2026-11', targetCents: 100000 },
  { id: 'car', name: 'Car fund', section: 'Savings', group: 'Main savings', favorite: true, carryover: true, openingCents: 20000, startMonth: '2026-11', targetCents: 500000 },
  { id: 'home', name: 'Down payment', section: 'Savings', group: 'House account', favorite: false, carryover: true, openingCents: 100000, startMonth: '2026-11' },
  { id: 'other', name: 'Other savings', section: 'Savings', group: '', favorite: false, carryover: true, openingCents: 5000, startMonth: '2026-11' },
  { id: 'fun', name: 'Fun money', section: 'Spending', group: 'Main savings', favorite: true, carryover: true, rolloverKind: 'spending', openingCents: 9000, startMonth: '2026-11' },
], plans: { '2026-11': { emergency: 10000, car: 5000 } }, transactions: [
  { id: 'expense', lineId: 'emergency', date: '2026-11-01', amountCents: 3000, kind: 'expense', payee: '', note: '' },
  { id: 'refund', lineId: 'emergency', date: '2026-11-02', amountCents: 1000, kind: 'refund', payee: '', note: '' },
] });
test('manual account totals aggregate assigned Savings balances once, including plans/activity but not spending or favorites twice', () => {
  assert.deepEqual(savingsAccounts(fixture(), '2026-11'), [
    { name: 'Main savings', lineIds: ['emergency', 'car'], expectedCents: 73000 },
    { name: 'House account', lineIds: ['home'], expectedCents: 100000 },
    { name: '', lineIds: ['other'], expectedCents: 5000 },
  ]);
});
test('account assignment and renaming regroup totals without moving or allocating money', () => {
  const before = validateBudget(fixture());
  const assigned = validateBudget(editBudgetItem(before, 'car', 'Car fund', 'Savings', 'House account'));
  validateTransition(before, assigned);
  assert.equal(savingsAccounts(assigned, '2026-11')[0].expectedCents, 48000);
  assert.equal(savingsAccounts(assigned, '2026-11')[1].expectedCents, 125000);
  assert.deepEqual(summary(assigned, '2026-11'), summary(before, '2026-11'));
  assert.deepEqual(assigned.plans, before.plans); assert.deepEqual(assigned.transactions, before.transactions);
  const renamed = renameBudgetGroup(assigned, 'Savings', 'House account', 'Long-term savings');
  assert.equal(savingsAccounts(renamed, '2026-11')[1].name, 'Long-term savings');
  assert.equal(savingsAccounts(renamed, '2026-11')[1].expectedCents, 125000);
});
test('negative expected balances, future items, missing months and unassigned money remain truthful', () => {
  const b = fixture(); b.lines.push({ ...b.lines[0], id: 'future', openingCents: 99999, startMonth: '2027-01' });
  b.transactions.push({ ...b.transactions[0], id: 'large-expense', amountCents: 100000 });
  assert.equal(savingsAccounts(b, '2026-11')[0].expectedCents, -27000);
  assert.equal(savingsAccounts(b, '2026-12')[0].expectedCents, -27000);
  assert.equal(savingsAccounts({ ...b, lines: [] }, '2026-11').length, 0);
});
test('closed-month account names and totals stay frozen when open-month account assignment changes', () => {
  let b = fixture(); b.lines.push({ ...b.lines[0], id: 'income', section: 'Income', group: '', carryover: false, openingCents: 0, targetCents: undefined }); b.plans['2026-11'].income = 15000;
  const closed = closeBudgetMonth(b, '2026-11', 'planned', null, '2026-12-01T00:00:00Z');
  const open = validateBudget(startBudgetMonth(closed, '2026-12', 'previous'));
  const renamed = validateBudget(renameBudgetGroup(open, 'Savings', 'Main savings', 'New account'));
  validateTransition(open, renamed);
  assert.deepEqual(savingsAccounts(renamed, '2026-11'), savingsAccounts(open, '2026-11'));
  assert.equal(savingsAccounts(renamed, '2026-12')[0].name, 'New account');
});
