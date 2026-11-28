import type { HistoricalMonth } from './historical-imports.ts';
import { type Currency } from './preferences.ts';
export const sections = ['Income', 'Savings', 'Investing', 'Future Expenses', 'Spending', 'Giving', 'Debt'] as const;
export type Section = typeof sections[number];
export interface Line {
  id: string; name: string; section: Section; group: string; favorite: boolean;
  deletedFromMonth?: string; singlePayment?: boolean; carryover: boolean; openingCents: number; startMonth: string; targetCents?: number; rolloverKind?: 'fund' | 'spending';
}
export interface Transaction {
  id: string; lineId: string; date: string; amountCents: number;
  kind: 'income' | 'expense' | 'refund'; payee: string; note: string;
  singlePayment?: boolean;
  singlePaymentRemainder?: { targetId: string; amountCents: number };
  addedBy?: { id: string; name: string; username: string };
}
export type DeficitChoice = { mode: 'carry' } | { mode: 'savings'; fundId: string };
export interface ReserveTransfer { fromId: string; toId: string; amountCents: number }
export interface Budget {
  historicalMonths?: Record<string, HistoricalMonth>;
  schemaVersion: 1; currency: Currency; timezone: string; sessionDays: 7 | 14 | 30;
  lines: Line[]; plans: Record<string, Record<string, number>>; transactions: Transaction[];
  activeMonth?: string | null;
  sectionOrder?: Section[];
  fundAdjustments?: Record<string, Record<string, number>>;
  lineNotes?: Record<string, Record<string, string>>;
  monthClosures?: Record<string, { closedAt: string; incomeBasis: 'received' | 'planned'; surplusCents: number; targetFundId?: string; templatePlan: Record<string, number>; unspentAllocations?: Record<string, number>; deficitChoices?: Record<string, DeficitChoice>; reserveTransfers?: ReserveTransfer[]; lineSnapshots?: Record<string, Pick<Line, 'name' | 'section' | 'group' | 'rolloverKind' | 'targetCents' | 'singlePayment'> & { carryover?: boolean; carriedInCents?: number }>; lineOrder?: string[]; sectionOrder?: Section[] }>;
}
/** Stable identities remain available to earlier months after deletion. */
export function lineExistsInMonth(line: Line, month: string): boolean {
  return line.startMonth <= month && (!line.deletedFromMonth || month < line.deletedFromMonth);
}
/** Legacy carryover records keep their existing fund meaning until explicitly changed. */
export function isSavingsFund(line: Line): boolean {
  return line.carryover && line.section !== 'Income' && line.rolloverKind !== 'spending';
}
export function lineSnapshot(line: Line) {
  return { name: line.name, section: line.section, group: line.group, singlePayment: line.singlePayment ?? false, carryover: line.carryover, ...(line.carryover ? { rolloverKind: line.rolloverKind ?? 'fund' as const, targetCents: line.targetCents ?? 0 } : {}) };
}
export function closedLineSnapshots(budget: Budget, month: string) {
  const existing = budget.monthClosures?.[month]?.lineSnapshots;
  return Object.fromEntries(budget.lines.filter(line => lineExistsInMonth(line, month)).map(line => [line.id, { ...lineSnapshot(line), carriedInCents: balance(budget, line, month).opening, ...existing?.[line.id] }]));
}
export function orderedSections(budget: Budget, month?: string): Section[] {
  const order = month ? budget.monthClosures?.[month]?.sectionOrder ?? budget.sectionOrder : budget.sectionOrder;
  return [...new Set([...(order ?? []), ...sections])].filter(section => sections.includes(section));
}
export function monthLines(budget: Budget, month: string): Line[] {
  const record = budget.monthClosures?.[month];
  const lines = budget.lines.filter(line => lineExistsInMonth(line, month)).map(line => ({ ...line, ...record?.lineSnapshots?.[line.id], ...(record ? { singlePayment: record.lineSnapshots?.[line.id]?.singlePayment ?? false } : {}), ...(record && (record.lineSnapshots?.[line.id]?.carryover ?? line.carryover) ? { rolloverKind: record.lineSnapshots?.[line.id]?.rolloverKind ?? 'fund' as const } : {}) }));
  if (!record?.lineOrder) return lines;
  const order = new Map(record.lineOrder.map((id, index) => [id, index]));
  return lines.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
}
export function assertMonthEditable(budget: Budget, month: string) {
  if (budget.monthClosures?.[month]) throw new Error('This month is closed. Its budget and activity are read-only.');
  if (budget.activeMonth !== undefined && budget.activeMonth !== month) throw new Error('Open this month through the month-end closeout before changing it.');
}
export function cents(input: string): number {
  const value = input.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) throw new Error('Enter an amount with at most two decimal places.');
  const [whole, fraction = ''] = value.split('.');
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(result) || result > 1_000_000_000_000) throw new Error('Amount is too large.');
  return result;
}
const usdFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export function money(value: number, currency = 'USD') {
  return (currency === 'USD' ? usdFormat : new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2 })).format(value / 100);
}
export function dateInZone(timezone: string, date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const part = (type: string) => parts.find(value => value.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function monthInZone(timezone: string, date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit' }).formatToParts(date);
  return `${parts.find(p => p.type === 'year')!.value}-${parts.find(p => p.type === 'month')!.value}`;
}
export function nextMonth(month: string, offset: number) {
  const [year, index] = month.split('-').map(Number);
  return new Date(Date.UTC(year, index - 1 + offset, 1)).toISOString().slice(0, 7);
}
export function monthLabel(month: string) {
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T12:00:00Z`));
}
export function activity(budget: Budget, lineId: string, month: string) {
  return budget.transactions.filter(t => t.lineId === lineId && t.date.slice(0, 7) === month)
    .reduce((sum, t) => sum + (t.kind === 'refund' ? -t.amountCents : t.amountCents), 0);
}
export function balance(budget: Budget, line: Line, month: string) {
  const snapshot = budget.monthClosures?.[month]?.lineSnapshots?.[line.id];
  line = { ...line, ...snapshot };
  const planned = budget.plans[month]?.[line.id] ?? 0;
  const actual = activity(budget, line.id, month);
  let opening = 0;
  if (line.carryover && line.section !== 'Income' && month >= line.startMonth) {
    opening = line.openingCents;
    for (const [period, adjustments] of Object.entries(budget.fundAdjustments ?? {})) {
      if (period >= line.startMonth && period <= month) opening += adjustments[line.id] ?? 0;
    }
    // Derive from source activity: corrections to earlier months propagate forward.
    for (const [period, plan] of Object.entries(budget.plans)) {
      if (period >= line.startMonth && period < month) opening += plan[line.id] ?? 0;
    }
    for (const entry of budget.transactions) {
      const period = entry.date.slice(0, 7);
      if (entry.lineId === line.id && period >= line.startMonth && period < month) opening -= entry.kind === 'refund' ? -entry.amountCents : entry.amountCents;
    }
  }
  let transferred = 0;
  if (line.carryover && line.section !== 'Income') for (const [period, record] of Object.entries(budget.monthClosures ?? {})) {
    if (period < line.startMonth || period > month) continue;
    const net = (record.reserveTransfers ?? []).reduce((sum, transfer) => sum + (transfer.toId === line.id ? transfer.amountCents : 0) - (transfer.fromId === line.id ? transfer.amountCents : 0), 0);
    if (period === month) transferred += net; else opening += net;
  }
  if (line.carryover && snapshot?.carriedInCents !== undefined) opening = snapshot.carriedInCents;
  return { planned, actual, opening, transferred, remaining: line.section === 'Income' ? planned - actual : opening + planned - actual + transferred };
}
/** Manual reserve-account groups span Savings and Future Expenses; never linked bank balances. */
export function savingsAccounts(budget: Budget, month: string) {
  const accounts = new Map<string, { name: string; lineIds: string[]; expectedCents: number }>();
  for (const line of monthLines(budget, month)) {
    if (line.section !== 'Savings' && line.section !== 'Future Expenses') continue;
    const account = accounts.get(line.group) ?? { name: line.group, lineIds: [], expectedCents: 0 };
    account.lineIds.push(line.id);
    account.expectedCents += balance(budget, line, month).remaining;
    accounts.set(line.group, account);
  }
  return [...accounts.values()];
}
function activityTotals(budget: Budget) {
  const months = new Map<string, Map<string, number>>();
  for (const entry of budget.transactions) {
    const month = entry.date.slice(0, 7);
    const totals = months.get(month) ?? new Map<string, number>();
    totals.set(entry.lineId, (totals.get(entry.lineId) ?? 0) + (entry.kind === 'refund' ? -entry.amountCents : entry.amountCents));
    months.set(month, totals);
  }
  return months;
}
export function historySummaries(budget: Budget) {
  const activity = activityTotals(budget);
  const months = new Set([...Object.keys(budget.plans), ...activity.keys()]);
  return new Map([...months].map(month => [month, summary(budget, month, activity.get(month) ?? new Map())]));
}
export function summary(budget: Budget, month: string, totals = activityTotals(budget).get(month)) {
  let income = 0, allocated = 0, received = 0, used = 0;
  for (const line of monthLines(budget, month)) {
    const planned = budget.plans[month]?.[line.id] ?? 0, actual = totals?.get(line.id) ?? 0;
    if (line.section === 'Income') { income += planned; received += actual; }
    else { allocated += planned; used += actual; }
  }
  return { income, allocated, received, used, left: income - allocated };
}
/** Selected-month allocations, not carried balances or bank deposits. */
export function allocationReport(budget: Budget, month: string) {
  const lines = monthLines(budget, month);
  const planned = (section: Section) => lines.filter(line => line.section === section).reduce((sum, line) => sum + (budget.plans[month]?.[line.id] ?? 0), 0);
  const savings = planned('Savings'), futureExpenses = planned('Future Expenses'), income = planned('Income');
  const spending = planned('Spending') + futureExpenses;
  return { savings, spending, futureExpenses, savingsRate: income > 0 ? savings / income : null, spendingRate: income > 0 ? spending / income : null };
}
export function copyPlan(budget: Budget, month: string): Budget {
  assertMonthEditable(budget, month);
  if (Object.keys(budget.plans[month] ?? {}).length) throw new Error('This month already has a plan. Nothing was overwritten.');
  const previousMonth = nextMonth(month, -1);
  const previous = budget.monthClosures?.[previousMonth]?.templatePlan ?? budget.plans[previousMonth];
  if (!previous || !Object.keys(previous).length) throw new Error('There is no plan in the previous month to copy.');
  return { ...budget, plans: { ...budget.plans, [month]: Object.fromEntries(Object.entries(previous).filter(([id]) => budget.lines.some(line => line.id === id && lineExistsInMonth(line, month)))) } };
}
export function addTransaction(budget: Budget, entry: Transaction): Budget {
  if (budget.transactions.some(t => t.id === entry.id)) return budget;
  assertMonthEditable(budget, entry.date.slice(0, 7));
  const line = budget.lines.find(l => l.id === entry.lineId);
  if (!line || !Number.isSafeInteger(entry.amountCents) || entry.amountCents <= 0) throw new Error('Choose a valid line and positive amount.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date) || !Number.isFinite(Date.parse(`${entry.date}T12:00:00Z`)) || new Date(`${entry.date}T12:00:00Z`).toISOString().slice(0, 10) !== entry.date) throw new Error('Choose a valid date.');
  if (!lineExistsInMonth(line, entry.date.slice(0, 7))) throw new Error('This line does not exist in that month.');
  if ((line.section === 'Income') !== (entry.kind === 'income')) throw new Error('Entry type does not match this line.');
  return { ...budget, transactions: [...budget.transactions, entry] };
}

// Transactions are appended at creation; reverse before the stable date sort
// so the latest entry wins ties without changing persisted records.
export function newestTransactions(transactions: Transaction[]): Transaction[] {
  return [...transactions].reverse().sort((a, b) => b.date.localeCompare(a.date));
}
export function removeTransaction(budget: Budget, id: string): Budget {
  const entry = budget.transactions.find(transaction => transaction.id === id);
  if (!entry) throw new Error('Transaction not found.');
  assertMonthEditable(budget, entry.date.slice(0, 7));
  const move = entry.singlePaymentRemainder;
  let plans = budget.plans;
  if (move) {
    const month = entry.date.slice(0, 7), plan = plans[month] ?? {};
    if ((plan[move.targetId] ?? 0) < move.amountCents) throw new Error('Restore the moved remainder to the destination’s plan before undoing this payment.');
    const restored = (plan[entry.lineId] ?? 0) + move.amountCents;
    if (restored > 1_000_000_000_000) throw new Error('Restored plan is outside the supported range.');
    plans = { ...plans, [month]: { ...plan, [entry.lineId]: restored, [move.targetId]: plan[move.targetId] - move.amountCents } };
  }
  return { ...budget, plans, transactions: budget.transactions.filter(transaction => transaction.id !== id) };
}

/** Correct this month's carried-in amount without rewriting the fund's origin or closed history. */
export function setFundCarryover(budget: Budget, lineId: string, month: string, amountCents: number): Budget {
  assertMonthEditable(budget, month);
  const line = budget.lines.find(item => item.id === lineId);
  if (!line?.carryover || line.section === 'Income' || !lineExistsInMonth(line, month)) throw new Error('Choose an existing carryover fund.');
  if (!Number.isSafeInteger(amountCents) || Math.abs(amountCents) > 1_000_000_000_000) throw new Error('Carryover is outside the supported range.');
  const adjustment = (budget.fundAdjustments?.[month]?.[lineId] ?? 0) + amountCents - balance(budget, line, month).opening;
  if (!Number.isSafeInteger(adjustment) || Math.abs(adjustment) > 1_000_000_000_000) throw new Error('Carryover correction is outside the supported range.');
  return { ...budget, fundAdjustments: { ...budget.fundAdjustments, [month]: { ...budget.fundAdjustments?.[month], [lineId]: adjustment } } };
}
