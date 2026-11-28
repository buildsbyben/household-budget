import test from 'node:test';
import assert from 'node:assert/strict';
import { addTransaction, newestTransactions, removeTransaction, balance, cents, copyPlan, monthInZone, nextMonth, summary, type Budget } from '../src/shared/budget.ts';
import worker from '../src/server/index.ts';
function fixture(): Budget {
  return { schemaVersion: 1, currency: 'USD', timezone: 'America/New_York', sessionDays: 30,
    lines: [
      { id: 'income', name: 'Income', section: 'Income', group: '', favorite: false, carryover: false, openingCents: 0, startMonth: '2026-01' },
      { id: 'fund', name: 'Fund', section: 'Savings', group: '', favorite: true, carryover: true, openingCents: 5000, startMonth: '2026-01' },
      { id: 'food', name: 'Food', section: 'Spending', group: '', favorite: true, carryover: false, openingCents: 0, startMonth: '2026-01' },
    ], plans: { '2026-01': { income: 20000, fund: 3000, food: 7000 } }, transactions: [] };
}
const expense = { id: 'one', lineId: 'fund', amountCents: 2000, date: '2026-01-03', kind: 'expense' as const, payee: 'Example', note: '' };
test('decimal parsing is exact and rejects rounding, negative and unsafe amounts', () => {
  assert.equal(cents('12.34'), 1234); assert.equal(cents('0.1'), 10);
  for (const value of ['1.001', '-5', 'NaN', '1e3', '', '999999999999999']) assert.throws(() => cents(value));
});
test('year boundaries and household timezone determine month correctly', () => {
  assert.equal(nextMonth('2026-12', 1), '2027-01'); assert.equal(nextMonth('2026-01', -1), '2025-12');
  assert.equal(monthInZone('America/New_York', new Date('2026-02-01T02:00:00Z')), '2026-01');
});
test('favorites, opening funds and actual income do not inflate plan totals', () => {
  const b = fixture(); b.transactions.push({ ...expense, lineId: 'income', kind: 'income', amountCents: 10000 });
  assert.deepEqual(summary(b, '2026-01'), { income: 20000, allocated: 10000, received: 10000, used: 0, left: 10000 });
});
test('fund carryover accumulates across missing months without copying transactions', () => {
  const b = addTransaction(fixture(), expense); b.plans['2026-03'] = { fund: 1000 };
  assert.equal(balance(b, b.lines[1], '2026-03').opening, 6000);
  assert.equal(balance(b, b.lines[1], '2026-03').remaining, 7000);
});
test('ordinary lines reset without carryover', () => {
  const b = fixture(); assert.equal(balance(b, b.lines[2], '2026-02').remaining, 0);
});
test('earlier corrections propagate and negative fund balances remain visible', () => {
  let b = addTransaction(fixture(), { ...expense, amountCents: 9000 });
  assert.equal(balance(b, b.lines[1], '2026-02').opening, -1000);
  b = addTransaction(b, { ...expense, id: 'refund', amountCents: 500, kind: 'refund' });
  assert.equal(balance(b, b.lines[1], '2026-02').opening, -500);
});
test('month copy is independent and refuses to overwrite an existing plan', () => {
  const b = addTransaction(fixture(), expense); const copied = copyPlan(b, '2026-02');
  assert.equal(copied.transactions.length, 1); assert.notEqual(copied.plans['2026-01'], copied.plans['2026-02']);
  assert.equal(balance(copied, copied.lines[1], '2026-02').opening, 6000);
  assert.throws(() => copyPlan(copied, '2026-02')); assert.throws(() => copyPlan(b, '2026-04'));
});
test('repeat submission ID creates one entry; invalid dates/types are rejected', () => {
  const b = addTransaction(fixture(), expense); assert.equal(addTransaction(b, expense).transactions.length, 1);
  assert.throws(() => addTransaction(b, { ...expense, id: 'bad', date: '2026-02-30' }));
  assert.throws(() => addTransaction(b, { ...expense, id: 'bad', kind: 'income' }));
  assert.throws(() => addTransaction(b, { ...expense, id: 'bad', amountCents: -1 }));
});
test('unconfigured Worker fails closed for API requests without reaching assets', async () => {
  const response = await worker.fetch(new Request('https://example.test/api/budget'), { ASSETS: { fetch: async () => { throw new Error('Must not serve assets'); } } });
  assert.equal(response.status, 503); assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('newest transactions sort by date then newest appended, without mutating storage', () => {
  const entries = [{ ...expense, id: 'old', date: '2026-01-02' }, { ...expense, id: 'first' }, { ...expense, id: 'latest' }];
  assert.deepEqual(newestTransactions(entries).map(t => t.id), ['latest', 'first', 'old']);
  assert.deepEqual(entries.map(t => t.id), ['old', 'first', 'latest']);
});
test('removal recalculates activity and future carryover, and guards closed/unopened months', () => {
  const budget = addTransaction(fixture(), expense);
  const removed = removeTransaction(budget, expense.id);
  assert.equal(summary(removed, '2026-01').used, 0);
  assert.equal(balance(removed, removed.lines[1], '2026-02').opening, 8000);
  assert.equal(budget.transactions.length, 1);
  assert.throws(() => removeTransaction({ ...budget, activeMonth: '2026-02' }, expense.id));
  assert.throws(() => removeTransaction({ ...budget, monthClosures: { '2026-01': { closedAt: '', incomeBasis: 'received', surplusCents: 0, templatePlan: {} } } }, expense.id));
  assert.throws(() => removeTransaction(removed, expense.id));
});
