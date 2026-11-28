import { balance, dateInZone, nextMonth, type Budget } from './budget.ts';
import { validateBudget } from './budget-document.ts';

export type BackupReference = { kind: 'weekly' | 'monthly'; period: string; slot: string };
export type BudgetBackup = BackupReference & { version: number; updatedAt: number; updatedBy: string };
export function backupPath(backup: BackupReference) {
  return `/api/budget/backups/${backup.kind}/${backup.period}/${backup.slot}`;
}
export function backupCalendar(timezone: string, now = new Date()) {
  const day = dateInZone(timezone, now), date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return { day, week: date.toISOString().slice(0, 10), oldestMonth: nextMonth(day.slice(0, 7), -23) };
}
/** Restore one period while keeping household settings, identities and later work. */
export function restoreBudgetMonth(current: Budget, archived: Budget, backup: BackupReference): Budget {
  const period = backup.period, monthly = backup.kind === 'monthly';
  if (monthly ? !current.monthClosures?.[period] || !archived.monthClosures?.[period] : current.activeMonth !== period || archived.activeMonth !== period || !!archived.monthClosures?.[period]) {
    throw new Error(monthly ? 'Only a currently closed month can be recovered from a finalized snapshot.' : 'Only the open month can be recovered from a weekly snapshot.');
  }
  const sourceEntries = archived.transactions.filter(entry => entry.date.startsWith(period));
  const ids = new Set([...Object.keys(archived.plans[period] ?? {}), ...sourceEntries.map(entry => entry.lineId), ...Object.keys(archived.lineNotes?.[period] ?? {}), ...Object.keys(archived.fundAdjustments?.[period] ?? {}), ...Object.keys(archived.monthClosures?.[period]?.lineSnapshots ?? {}), ...Object.keys(archived.monthClosures?.[period]?.templatePlan ?? {})]);
  if ([...ids].some(id => !current.lines.some(line => line.id === id))) throw new Error('This snapshot references unavailable items. Download it for manual recovery; no changes were made.');
  const laterEntries = current.transactions.filter(entry => !entry.date.startsWith(period));
  if (sourceEntries.some(entry => laterEntries.some(other => other.id === entry.id))) throw new Error('A transaction identity is already used in another month. No changes were made.');
  const replace = <T,>(values: Record<string, T> | undefined, source: Record<string, T> | undefined) => {
    const next = { ...values }; delete next[period];
    if (source?.[period] !== undefined) next[period] = source[period];
    return next;
  };
  // Weekly recovery may undo/reapply this open month's deletion. Closed-month
  // recovery must never reactivate an item in a later working budget.
  const lines = monthly ? current.lines : current.lines.map(line => {
    const source = archived.lines.find(item => item.id === line.id);
    if (!source || (line.deletedFromMonth !== period && source.deletedFromMonth !== period)) return line;
    if (source.deletedFromMonth && source.deletedFromMonth !== period) return line;
    const { deletedFromMonth: _deleted, ...identity } = line;
    return { ...identity, ...(source.deletedFromMonth ? { deletedFromMonth: source.deletedFromMonth } : {}) };
  });
  let next: Budget = { ...current, lines, plans: replace(current.plans, archived.plans),
    transactions: [...laterEntries, ...sourceEntries],
    ...(current.lineNotes || archived.lineNotes ? { lineNotes: replace(current.lineNotes, archived.lineNotes) } : {}),
    ...(current.fundAdjustments || archived.fundAdjustments ? { fundAdjustments: replace(current.fundAdjustments, archived.fundAdjustments) } : {}),
    ...(monthly ? { monthClosures: { ...current.monthClosures, [period]: archived.monthClosures![period] } } : {}),
  };
  const hasLaterWork = [current.activeMonth ?? '', ...Object.keys(current.plans), ...Object.keys(current.monthClosures ?? {}), ...current.transactions.map(entry => entry.date.slice(0, 7))].some(month => month > period);
  if (hasLaterWork) {
    const following = nextMonth(period, 1);
    // Closed months use frozen carried-in snapshots. Compare the underlying forward
    // calculation instead, then neutralize the restored month's delta once.
    const raw = (budget: Budget) => { const closures = { ...budget.monthClosures }; delete closures[following]; return { ...budget, monthClosures: closures }; };
    for (const line of current.lines.filter(line => line.carryover && line.section !== 'Income' && line.startMonth <= period)) {
      const difference = balance(raw(current), line, following).opening - balance(raw(next), line, following).opening;
      if (difference) next = { ...next, fundAdjustments: { ...next.fundAdjustments, [following]: { ...next.fundAdjustments?.[following], [line.id]: (next.fundAdjustments?.[following]?.[line.id] ?? 0) + difference } } };
    }
  }
  return validateBudget(next);
}
