import { assertMonthEditable, lineExistsInMonth, balance, addTransaction, removeTransaction, type Budget, type Line, type Transaction } from './budget.ts';
import { editBudgetItem } from './organization.ts';

/** A monthly plan shortcut, never a separate paid flag or a savings-goal balance. */
export function singlePaymentStatus(budget: Budget, line: Line, month: string) {
  const { planned, actual } = balance(budget, line, month);
  const entries = budget.transactions.filter(entry => entry.lineId === line.id && entry.date.startsWith(month));
  const shortcutIndex = entries.findLastIndex(entry => entry.singlePayment === true);
  const laterNet = entries.slice(shortcutIndex + 1).reduce((sum, entry) => sum + (entry.kind === 'refund' ? -entry.amountCents : entry.amountCents), 0);
  // A confirmed lower payment is still paid. A later net refund reopens it.
  return { remaining: Math.max(0, planned - actual), complete: (shortcutIndex >= 0 && laterNet >= 0) || (planned > 0 && actual >= planned), planned };
}
export function setSinglePayment(budget: Budget, id: string, month: string, enabled: boolean): Budget {
  assertMonthEditable(budget, month);
  const line = budget.lines.find(item => item.id === id && lineExistsInMonth(item, month));
  if (!line) throw new Error('Choose an available budget item.');
  if (!!line.singlePayment === enabled) return budget;
  const base = editBudgetItem(budget, id, line.name, line.section, line.group);
  return { ...base, lines: base.lines.map(item => item.id === id ? { ...item, singlePayment: enabled } : item) };
}

/** Never undo granular transactions: only the latest shortcut-created entry for this item/month. */
export function singlePaymentEntry(budget: Budget, lineId: string, month: string) {
  return budget.transactions.findLast(entry => entry.lineId === lineId && entry.date.startsWith(month) && entry.singlePayment === true);
}
export function recordSinglePayment(budget: Budget, lineId: string, month: string, id: string, date: string, addedBy?: Transaction['addedBy'], options?: { amountCents: number; remainderTargetId?: string }): Budget {
  assertMonthEditable(budget, month);
  if (budget.transactions.some(entry => entry.id === id)) return budget;
  const line = budget.lines.find(item => item.id === lineId && lineExistsInMonth(item, month));
  if (!line?.singlePayment) throw new Error('Enable Single payment for this item first.');
  const { remaining, complete } = singlePaymentStatus(budget, line, month);
  if (complete || !remaining) return budget;
  if (date.slice(0, 7) !== month) throw new Error('Payment date must be in the selected month.');
  const amountCents = options?.amountCents ?? remaining;
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > 1_000_000_000_000) throw new Error('Enter a positive payment amount within the supported range.');
  const remainder = Math.max(0, remaining - amountCents), targetId = options?.remainderTargetId;
  let next = budget;
  if (targetId) {
    const target = budget.lines.find(item => item.id === targetId && lineExistsInMonth(item, month));
    if (line.section === 'Income' || !remainder || !target || target.id === lineId || target.section === 'Income') throw new Error('Choose another non-income budget item for the remainder.');
    const plan = budget.plans[month] ?? {}, targetAmount = (plan[targetId] ?? 0) + remainder;
    if (remainder > (plan[lineId] ?? 0)) throw new Error('Only this item’s current monthly allocation can be moved.');
    if (targetAmount > 1_000_000_000_000) throw new Error('Destination plan is outside the supported range.');
    next = { ...budget, plans: { ...budget.plans, [month]: { ...plan, [lineId]: plan[lineId] - remainder, [targetId]: targetAmount } } };
  }
  return addTransaction(next, { id, lineId, date, amountCents, kind: line.section === 'Income' ? 'income' : 'expense', payee: line.name, note: '', singlePayment: true, ...(targetId ? { singlePaymentRemainder: { targetId, amountCents: remainder } } : {}), ...(addedBy ? { addedBy } : {}) });
}
export function undoSinglePayment(budget: Budget, lineId: string, month: string): Budget {
  assertMonthEditable(budget, month);
  const entry = singlePaymentEntry(budget, lineId, month);
  return entry ? removeTransaction(budget, entry.id) : budget;
}
