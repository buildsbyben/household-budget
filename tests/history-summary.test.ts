import test from 'node:test';
import assert from 'node:assert/strict';
import { historySummaries, monthLines, activity, type Budget } from '../src/shared/budget.ts';
import { recoveryFixture } from './backup-fixture.ts';

test('aggregated history matches source activity, including refunds and closed-month snapshots', () => {
  const budget: Budget = recoveryFixture();
  budget.transactions.push({ ...budget.transactions[0], id: 'refund', kind: 'refund', amountCents: 125 });
  const summaries = historySummaries(budget);
  assert.ok(summaries.size > 0);
  for (const [month, actual] of summaries) {
    let income = 0, allocated = 0, received = 0, used = 0;
    for (const line of monthLines(budget, month)) {
      const planned = budget.plans[month]?.[line.id] ?? 0;
      const value = activity(budget, line.id, month);
      if (line.section === 'Income') { income += planned; received += value; }
      else { allocated += planned; used += value; }
    }
    assert.deepEqual(actual, { income, allocated, received, used, left: income - allocated });
  }
});
