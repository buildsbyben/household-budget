import { type Budget } from '../src/shared/budget.ts';
import { validateBudget } from '../src/shared/budget-document.ts';
export function recoveryFixture(): Budget {
  const line = { id: 'fund', name: 'Savings', section: 'Savings' as const, group: 'Bank', favorite: false, carryover: true, openingCents: 10000, startMonth: '2026-09' };
  const close = (carriedInCents: number) => ({ closedAt: '2026-11-01T00:00:00Z', incomeBasis: 'received' as const, surplusCents: 0, templatePlan: { fund: 10000 }, lineSnapshots: { fund: { name: line.name, section: line.section, group: line.group, carryover: true, carriedInCents } } });
  return validateBudget({ schemaVersion: 1, currency: 'EUR', timezone: 'America/New_York', sessionDays: 14, activeMonth: '2026-11', lines: [line], plans: { '2026-09': { fund: 10000 }, '2026-10': { fund: 10000 }, '2026-11': { fund: 5000 } }, transactions: ['09', '10', '11'].map((month, index) => ({ id: `entry-${month}`, lineId: 'fund', date: `2026-${month}-15`, amountCents: [2000, 3000, 1000][index], kind: 'expense', payee: '', note: '', addedBy: { id: 'author', name: 'Original', username: 'original' } })), monthClosures: { '2026-09': close(10000), '2026-10': close(18000) } });
}
