import test from 'node:test';
import assert from 'node:assert/strict';
import { backupCalendar, restoreBudgetMonth } from '../src/shared/backups.ts';
import { balance, type Budget } from '../src/shared/budget.ts';
import { recoveryFixture } from './backup-fixture.ts';

test('backup weeks follow the household calendar across Monday/year/timezone boundaries', () => {
  assert.deepEqual(backupCalendar('America/New_York', new Date('2026-01-01T01:00:00Z')), { day: '2025-12-31', week: '2025-12-29', oldestMonth: '2024-01' });
  assert.equal(backupCalendar('Asia/Tokyo', new Date('2026-01-04T16:00:00Z')).week, '2026-01-05');
});
test('monthly recovery preserves later plans/activity/frozen and forward carryover plus household identity', () => {
  const current = recoveryFixture(), source = structuredClone(current);
  source.currency = 'USD'; source.lines[0].name = 'Old name'; source.plans['2026-09'].fund = 5000; source.transactions[0].amountCents = 1000;
  source.lineNotes = { '2026-09': { fund: 'Recovered note' } };
  const ref = { kind: 'monthly' as const, period: '2026-09', slot: 'final' };
  const next = restoreBudgetMonth(current, source, ref);
  assert.equal(next.plans['2026-09'].fund, 5000);
  assert.equal(next.transactions.find(entry => entry.id === 'entry-09')!.amountCents, 1000);
  assert.equal(next.lineNotes!['2026-09'].fund, 'Recovered note');
  assert.deepEqual(next.lines, current.lines); assert.equal(next.currency, current.currency); assert.equal(next.timezone, current.timezone);
  for (const month of ['2026-10', '2026-11']) {
    assert.deepEqual(next.plans[month], current.plans[month]);
    assert.deepEqual(next.transactions.filter(entry => entry.date.startsWith(month)), current.transactions.filter(entry => entry.date.startsWith(month)));
    assert.deepEqual(balance(next, next.lines[0], month), balance(current, current.lines[0], month));
  }
  assert.deepEqual(next.monthClosures!['2026-10'], current.monthClosures!['2026-10']);
  assert.equal(next.fundAdjustments!['2026-10'].fund, 4000);
  assert.deepEqual(restoreBudgetMonth(next, source, ref), next, 'recovery cannot accumulate carryover compensation');
});
test('weekly recovery changes only the open period and rejects phase/missing-identity mistakes', () => {
  const current = recoveryFixture(), source = structuredClone(current);
  source.plans['2026-11'].fund = 1000;
  const ref = { kind: 'weekly' as const, period: '2026-11', slot: '2026-11-09' };
  const next = restoreBudgetMonth(current, source, ref);
  assert.equal(next.plans['2026-11'].fund, 1000); assert.deepEqual(next.monthClosures, current.monthClosures);
  assert.throws(() => restoreBudgetMonth(current, source, { ...ref, period: '2026-10' }));
  assert.throws(() => restoreBudgetMonth(current, source, { ...ref, kind: 'monthly' }));
  assert.throws(() => restoreBudgetMonth({ ...current, lines: [] }, source, ref));
});
