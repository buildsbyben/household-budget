import { assertMonthEditable, balance, lineExistsInMonth, type Budget } from './budget.ts';

/** No netting: even an expense fully offset by a refund counts as activity. */
export function itemDeletionProblem(budget: Budget, id: string, month: string): string | null {
  try { assertMonthEditable(budget, month); } catch (error) { return (error as Error).message; }
  const line = budget.lines.find(item => item.id === id);
  if (!line || !lineExistsInMonth(line, month)) return 'This item is not available in the selected month.';
  if (budget.transactions.some(entry => entry.date.slice(0, 7) === month && (entry.lineId === id || entry.singlePaymentRemainder?.targetId === id))) return 'This item has transactions or a payment remainder this month. Remove that activity before deleting it.';
  if (budget.transactions.some(entry => entry.date.slice(0, 7) > month && (entry.lineId === id || entry.singlePaymentRemainder?.targetId === id))) return 'This item has activity in a later month. Remove that activity before deleting it.';
  if (line.carryover && balance(budget, line, month).opening !== 0) return 'This item has a carried-in balance. Resolve and save that balance before deleting it.';
  if (Object.entries(budget.fundAdjustments ?? {}).some(([period, values]) => period > month && values[id])) return 'This item has a carryover correction in a later month. Resolve it before deleting the item.';
  return null;
}

/** Delete from the open month onward without erasing identities or past money. */
export function deleteBudgetItem(budget: Budget, id: string, month: string): Budget {
  const problem = itemDeletionProblem(budget, id, month);
  if (problem) throw new Error(problem);
  const strip = (values: Record<string, Record<string, number>> | undefined) => values && Object.fromEntries(Object.entries(values).map(([period, entries]) => [period, period < month ? entries : Object.fromEntries(Object.entries(entries).filter(([key]) => key !== id))]));
  return { ...budget,
    lines: budget.lines.map(line => line.id === id ? { ...line, deletedFromMonth: month } : line),
    plans: strip(budget.plans)!,
    ...(budget.lineNotes ? { lineNotes: Object.fromEntries(Object.entries(budget.lineNotes).map(([period, entries]) => [period, period < month ? entries : Object.fromEntries(Object.entries(entries).filter(([key]) => key !== id))])) } : {}),
  };
}
