import test from 'node:test';
import assert from 'node:assert/strict';
import { balance, activity, money, type Budget, type Line } from '../src/shared/budget.ts';
test('single-pass carryover matches source-month arithmetic across long histories and refunds', () => {
  const line: Line = { id: 'fund', name: 'Fund', section: 'Savings', group: '', carryover: true, favorite: false, openingCents: 1000, startMonth: '2020-01' };
  const budget: Budget = { schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 14, lines: [line], plans: {}, transactions: [], fundAdjustments: { '2022-01': { fund: -500 }, '2024-01': { fund: 900 } } };
  for (let year = 2019; year <= 2026; year++) for (let m = 1; m <= 12; m++) {
    const month = `${year}-${String(m).padStart(2, '0')}`;
    if (m % 3) budget.plans[month] = { fund: year + m };
    budget.transactions.push({ id: `${month}-expense`, lineId: 'fund', date: `${month}-03`, amountCents: m * 100, kind: 'expense', payee: '', note: '' }, { id: `${month}-refund`, lineId: 'fund', date: `${month}-04`, amountCents: m * 10, kind: 'refund', payee: '', note: '' });
  }
  for (const month of ['2020-01', '2022-07', '2024-02', '2026-12']) {
    let opening = line.openingCents;
    for (const [period, values] of Object.entries(budget.fundAdjustments!)) if (period <= month) opening += values.fund;
    for (const prior of new Set([...Object.keys(budget.plans), ...budget.transactions.map(t => t.date.slice(0, 7))])) if (prior >= line.startMonth && prior < month) opening += (budget.plans[prior]?.fund ?? 0) - activity(budget, line.id, prior);
    assert.equal(balance(budget, line, month).opening, opening);
  }
  assert.equal(money(-1234), '-$12.34'); assert.equal(money(1234, 'EUR'), '€12.34');
});
