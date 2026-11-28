import test from 'node:test';
import assert from 'node:assert/strict';
import { dateInZone, addTransaction, type Budget } from '../src/shared/budget.ts';
import { validateBudget, validateTransition } from '../src/shared/budget-document.ts';
test('today follows the household date across midnight, year boundaries and daylight saving', () => {
  assert.equal(dateInZone('America/New_York', new Date('2026-11-11T02:30:00Z')), '2026-11-10');
  assert.equal(dateInZone('Pacific/Auckland', new Date('2026-12-31T12:30:00Z')), '2027-01-01');
  assert.equal(dateInZone('UTC', new Date('2026-11-11T02:30:00Z')), '2026-11-11');
  assert.equal(dateInZone('America/New_York', new Date('2026-03-08T07:30:00Z')), '2026-03-08');
});
test('creator metadata roundtrips, stays immutable, and legacy creators are not invented', () => {
  const before: Budget = { schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 14, activeMonth: '2026-11', lines: [{ id: 'item', name: 'Item', section: 'Spending', group: '', favorite: false, carryover: false, openingCents: 0, startMonth: '2026-11' }], plans: { '2026-11': { item: 1000 } }, transactions: [] };
  const entry = { id: 'entry', lineId: 'item', date: '2026-11-10', amountCents: 100, kind: 'expense' as const, payee: '', note: '', addedBy: { id: 'member', name: 'Member Name', username: 'member' } };
  const next = validateBudget(addTransaction(before, entry)); validateTransition(before, next);
  assert.deepEqual(validateBudget(JSON.parse(JSON.stringify(next))), next);
  for (const addedBy of [undefined, { ...entry.addedBy, id: 'another' }, { ...entry.addedBy, name: 'Renamed' }]) assert.throws(() => validateTransition(next, { ...next, transactions: [{ ...entry, addedBy }] }), /cannot be changed/);
  const { addedBy, ...legacyEntry } = entry;
  const legacy = validateBudget({ ...before, transactions: [legacyEntry] });
  assert.equal(legacy.transactions[0].addedBy, undefined);
  assert.throws(() => validateTransition(legacy, next), /cannot be changed/);
  assert.throws(() => addTransaction(before, { ...entry, date: '2026-12-01' }), /month/);
});
