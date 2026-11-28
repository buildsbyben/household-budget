import { historicalMonthSchema, validateHistoricalMonths } from './historical-imports.ts';
import { deleteBudgetItem } from './delete-item.ts';
import { z } from 'zod';
import { currencies } from './preferences.ts';
import { isSavingsFund, lineExistsInMonth, closedLineSnapshots, sections, orderedSections, type Budget } from './budget.ts';
import { closeBudgetMonth, reopenLastBudgetMonth, startBudgetMonth } from './closeout.ts';
const month = z.string().regex(/^(19|20|21|22)\d{2}-(0[1-9]|1[0-2])$/);
const id = z.string().regex(/^[a-zA-Z0-9_.-]{1,100}$/).refine(value => !['__proto__', 'constructor', 'prototype'].includes(value));
const amount = z.number().int().min(0).max(1_000_000_000_000);
const text = (max: number) => z.string().max(max).refine(value => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value));
const label = text(80).refine(value => value.trim().length > 0);
const section = z.enum(sections);
const plan = z.record(id, amount);
const rolloverKind = z.enum(['fund', 'spending']).optional();
const snapshots = z.record(id, z.object({ name: label, section, group: text(80), singlePayment: z.boolean().optional(), rolloverKind, targetCents: amount.optional(), carryover: z.boolean().optional(), carriedInCents: z.number().int().min(-1_000_000_000_000_000).max(1_000_000_000_000_000).optional() }).strict());
const schema = z.object({
  historicalMonths: z.record(month, historicalMonthSchema).optional(),
  schemaVersion: z.literal(1), currency: z.enum(currencies), timezone: z.string().max(100).refine(value => { try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; } }),
  sessionDays: z.union([z.literal(7), z.literal(14), z.literal(30)]),
  lines: z.array(z.object({ id, name: label, section, group: text(80), favorite: z.boolean(), deletedFromMonth: month.optional(), singlePayment: z.boolean().optional(), carryover: z.boolean(), openingCents: amount, startMonth: month, targetCents: amount.optional(), rolloverKind }).strict()).max(1000),
  plans: z.record(month, plan),
  transactions: z.array(z.object({ id, lineId: id, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => { try { return new Date(value + 'T12:00:00Z').toISOString().slice(0, 10) === value; } catch { return false; } }), amountCents: amount.positive(), kind: z.enum(['income', 'expense', 'refund']), payee: text(120), note: text(300), singlePayment: z.boolean().optional(), singlePaymentRemainder: z.object({ targetId: id, amountCents: amount.positive() }).strict().optional(), addedBy: z.object({ id: text(128).min(1), name: text(100), username: text(30) }).strict().optional() }).strict()).max(5000),
  activeMonth: month.nullable().optional(), sectionOrder: z.array(section).max(sections.length).optional(),
  fundAdjustments: z.record(month, z.record(id, z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000))).optional(),
  lineNotes: z.record(month, z.record(id, text(500))).optional(),
  monthClosures: z.record(month, z.object({ closedAt: z.string().max(40).refine(value => Number.isFinite(Date.parse(value))), incomeBasis: z.enum(['received', 'planned']), surplusCents: amount, targetFundId: id.optional(), templatePlan: plan, unspentAllocations: z.record(id, amount.positive()).optional(), deficitChoices: z.record(id, z.discriminatedUnion('mode', [z.object({ mode: z.literal('carry') }).strict(), z.object({ mode: z.literal('savings'), fundId: id }).strict()])).optional(), reserveTransfers: z.array(z.object({ fromId: id, toId: id, amountCents: amount.positive() }).strict()).max(1000).optional(), lineSnapshots: snapshots.optional(), lineOrder: z.array(id).max(1000).optional(), sectionOrder: z.array(section).max(sections.length).optional() }).strict()).optional(),
}).strict();
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, child) => child && typeof child === 'object' && !Array.isArray(child) ? Object.fromEntries(Object.keys(child).sort().map(key => [key, child[key]])) : child);
}
export function validateBudget(value: unknown): Budget {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new Error('Budget data is invalid. Check names, dates, amounts and required fields.');
  const budget: Budget = parsed.data;
  validateHistoricalMonths(budget);
  const lines = new Map(budget.lines.map(line => [line.id, line]));
  if (lines.size !== budget.lines.length || new Set(budget.transactions.map(entry => entry.id)).size !== budget.transactions.length) throw new Error('Budget identities must be unique.');
  const checkPlan = (items: Record<string, number>, period: string) => {
    if (Object.keys(items).length > 1000 || Object.keys(items).some(key => !lines.has(key) || !lineExistsInMonth(lines.get(key)!, period))) throw new Error('A plan references an unavailable item.');
  };
  if (Object.keys(budget.plans).length > 1200 || Object.keys(budget.monthClosures ?? {}).length > 1200 || Object.keys(budget.lineNotes ?? {}).length > 1200 || Object.keys(budget.fundAdjustments ?? {}).length > 1200) throw new Error('Too many budget periods.');
  for (const [period, items] of Object.entries(budget.plans)) checkPlan(items, period);
  for (const [period, notes] of Object.entries(budget.lineNotes ?? {})) if (Object.keys(notes).length > 1000 || Object.keys(notes).some(key => !lines.has(key) || !lineExistsInMonth(lines.get(key)!, period))) throw new Error('A note references an unavailable item.');
  for (const entry of budget.transactions) {
    const line = lines.get(entry.lineId);
    if (!line || !lineExistsInMonth(line, entry.date.slice(0, 7)) || !month.safeParse(entry.date.slice(0, 7)).success || (line.section === 'Income') !== (entry.kind === 'income')) throw new Error('A transaction references an unavailable or incompatible item.');
    if (entry.singlePaymentRemainder) {
      const target = lines.get(entry.singlePaymentRemainder.targetId);
      if (!entry.singlePayment || entry.kind !== 'expense' || !target || target.id === entry.lineId || target.section === 'Income' || !lineExistsInMonth(target, entry.date.slice(0, 7))) throw new Error('Payment remainder references an incompatible budget item.');
    }
  }
  for (const line of budget.lines) if (line.deletedFromMonth && line.deletedFromMonth < line.startMonth) throw new Error('An item cannot be deleted before it starts.');
  // Keep an expense item's original fund records dormant if it is changed to monthly.
  for (const line of budget.lines) if (line.section === 'Income' && (line.carryover || line.openingCents)) throw new Error('Income items cannot carry an opening balance.');
  for (const line of budget.lines) if (line.targetCents && !isSavingsFund(line)) throw new Error('Only savings funds can have a target.');
  for (const line of budget.lines) if (line.rolloverKind && (!line.carryover || line.section === 'Income')) throw new Error('Only carried items can have a fund or carryover type.');
  for (const [period, adjustments] of Object.entries(budget.fundAdjustments ?? {})) {
    if (Object.keys(adjustments).length > 1000 || Object.keys(adjustments).some(key => !lines.has(key) || lines.get(key)!.section === 'Income' || lines.get(key)!.startMonth > period)) throw new Error('Carryover correction references an unavailable fund.');
  }
  const unique = (items?: string[]) => !items || new Set(items).size === items.length;
  if (!unique(budget.sectionOrder)) throw new Error('Bucket ordering contains duplicates.');
  for (const [period, record] of Object.entries(budget.monthClosures ?? {})) {
    checkPlan(record.templatePlan, period);
    if (!unique(record.lineOrder) || !unique(record.sectionOrder) || record.lineOrder?.some(key => !lines.has(key)) || Object.keys(record.lineSnapshots ?? {}).some(key => !lines.has(key)) || (record.targetFundId && !lines.has(record.targetFundId))) throw new Error('Closeout references unavailable items or duplicate ordering.');
    for (const key of Object.keys(record.unspentAllocations ?? {})) if (!lines.has(key) || !lineExistsInMonth(lines.get(key)!, period)) throw new Error('Closeout unspent contributions reference unavailable carried items.');
    for (const [key, choice] of Object.entries(record.deficitChoices ?? {})) if (!lines.has(key) || !lineExistsInMonth(lines.get(key)!, period) || (choice.mode === 'savings' && !lines.has(choice.fundId))) throw new Error('Closeout overspending choices reference unavailable items.');
    for (const transfer of record.reserveTransfers ?? []) if (transfer.fromId === transfer.toId || !lines.has(transfer.fromId) || !lines.has(transfer.toId) || !lineExistsInMonth(lines.get(transfer.fromId)!, period) || !lineExistsInMonth(lines.get(transfer.toId)!, period)) throw new Error('Closeout transfer references unavailable items.');
    if (budget.activeMonth && period >= budget.activeMonth) throw new Error('Closed months must precede the open month.');
  }
  if (budget.monthClosures) budget.monthClosures = Object.fromEntries(Object.entries(budget.monthClosures).map(([period, record]) => [period, {
    ...record, lineSnapshots: record.lineSnapshots ?? Object.fromEntries(budget.lines.filter(line => lineExistsInMonth(line, period)).map(({ id, name, section, group }) => [id, { name, section, group }])), lineOrder: record.lineOrder ?? budget.lines.map(line => line.id), sectionOrder: record.sectionOrder ?? orderedSections(budget),
  }]));
  // Bound aggregate calculations as well as individual integer minor-unit values.
  const total = Object.values(budget.monthClosures ?? {}).reduce((sum, record) => sum + (record.reserveTransfers ?? []).reduce((a, transfer) => a + transfer.amountCents, 0), 0) + Object.values(budget.fundAdjustments ?? {}).reduce((sum, items) => sum + Object.values(items).reduce((a, b) => a + Math.abs(b), 0), 0) + budget.lines.reduce((sum, line) => sum + line.openingCents, 0) + budget.transactions.reduce((sum, entry) => sum + entry.amountCents, 0) + Object.values(budget.plans).reduce((sum, items) => sum + Object.values(items).reduce((a, b) => a + b, 0), 0);
  if (!Number.isSafeInteger(total) || total > 1_000_000_000_000_000) throw new Error('Budget totals exceed the supported range.');
  return budget;
}
const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);
export function validateTransition(previous: Budget, next: Budget) {
  for(const [period, archive] of Object.entries(previous.historicalMonths ?? {})) if(!same(archive,next.historicalMonths?.[period])) throw new Error('Imported historical months are read-only.');
  const importsAdded=Object.keys(next.historicalMonths ?? {}).some(period=>!previous.historicalMonths?.[period]);
  if(importsAdded && !same(previous,{...next,historicalMonths:previous.historicalMonths})) throw new Error('Import history separately without changing the working budget.');
  const before = previous.monthClosures ?? {}, after = next.monthClosures ?? {};
  const added = Object.keys(after).filter(period => !before[period]), removed = Object.keys(before).filter(period => !after[period]);
  if (added.length || removed.length || previous.activeMonth !== next.activeMonth) {
    let expected: Budget;
    if (added.length === 1 && !removed.length) {
      const period = added[0], record = after[period];
      const newFund = next.lines.find(line => line.id === record.targetFundId && !previous.lines.some(old => old.id === line.id));
      expected = closeBudgetMonth(previous, period, record.incomeBasis, newFund ? { id: newFund.id, name: newFund.name } : record.targetFundId ?? null, record.closedAt, record.deficitChoices, record.unspentAllocations);
    } else if (removed.length === 1 && !added.length) expected = reopenLastBudgetMonth(previous, removed[0]);
    else if (!added.length && !removed.length && !previous.activeMonth && next.activeMonth) {
      const modes = ['blank', 'previous', 'existing'] as const;
      const candidates = modes.flatMap(mode => { try { return [startBudgetMonth(previous, next.activeMonth!, mode)]; } catch { return []; } });
      if (candidates.some(candidate => same(candidate, next))) return;
      throw new Error('Use the next-month setup without changing other data.');
    } else throw new Error('Change only one month state at a time.');
    if (!same(expected, next)) throw new Error('Finish saving other edits before changing month state.');
    return;
  }
  const deletionChanges = previous.lines.filter(line => line.deletedFromMonth !== next.lines.find(item => item.id === line.id)?.deletedFromMonth);
  if (deletionChanges.length) {
    let expected = previous;
    for (const line of deletionChanges) {
      if (line.deletedFromMonth || !previous.activeMonth) throw new Error('Deleted items cannot be reactivated through ordinary edits. Add a new item instead.');
      expected = deleteBudgetItem(expected, line.id, previous.activeMonth);
    }
    if (!same(expected, next)) throw new Error('Delete items separately without changing other budget data.');
    return;
  }
  for (const line of next.lines) if (line.deletedFromMonth && !previous.lines.some(old => old.id === line.id)) throw new Error('New items cannot start deleted.');
  for (const line of previous.lines) if (line.deletedFromMonth && !same(line, next.lines.find(item => item.id === line.id))) throw new Error('Deleted item identities must be preserved.');
  for (const line of previous.lines) {
    const current = next.lines.find(item => item.id === line.id);
    if (!current || current.openingCents !== line.openingCents || current.startMonth !== line.startMonth || (current.section === 'Income') !== (line.section === 'Income')) throw new Error('Existing item identities and fund configuration must be preserved.');
  }
  const typeChanged = previous.lines.some(line => line.carryover !== next.lines.find(item => item.id === line.id)?.carryover || (line.rolloverKind ?? 'fund') !== (next.lines.find(item => item.id === line.id)?.rolloverKind ?? 'fund'));
  if (typeChanged && !previous.activeMonth) throw new Error('Open a budget month before changing an item type.');
  for (const line of next.lines) if (!previous.lines.some(item => item.id === line.id) && line.startMonth !== previous.activeMonth) throw new Error('New items belong to the open month.');
  for (const period of new Set([...Object.keys(previous.fundAdjustments ?? {}), ...Object.keys(next.fundAdjustments ?? {})])) {
    const before = previous.fundAdjustments?.[period] ?? {}, after = next.fundAdjustments?.[period] ?? {};
    for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) if (before[id] !== after[id]) {
      const line = next.lines.find(item => item.id === id);
      if (!line || !lineExistsInMonth(line, period) || (after[id] !== undefined && !line.carryover)) throw new Error('Only available carryover items can change carried-in amounts.');
    }
  }
  for (const line of next.lines) if (!previous.lines.some(item => item.id === line.id) && !line.carryover && line.openingCents) throw new Error('Monthly items start without a carried-in balance.');
  const oldTransactions = new Map(previous.transactions.map(entry => [entry.id, entry]));
  for (const entry of next.transactions) {
    const old = oldTransactions.get(entry.id);
    if (old && (old.singlePayment !== entry.singlePayment || !same(old.singlePaymentRemainder, entry.singlePaymentRemainder))) throw new Error('A transaction’s single-payment origin cannot be changed.');
    if (old && !same(old.addedBy, entry.addedBy)) throw new Error('The user who added a transaction cannot be changed.');
  }
  const periods = new Set([...Object.keys(previous.fundAdjustments ?? {}), ...Object.keys(next.fundAdjustments ?? {}), ...Object.keys(previous.plans), ...Object.keys(next.plans), ...Object.keys(previous.lineNotes ?? {}), ...Object.keys(next.lineNotes ?? {}), ...previous.transactions.map(entry => entry.date.slice(0, 7)), ...next.transactions.map(entry => entry.date.slice(0, 7))]);
  for (const period of periods) if (period !== previous.activeMonth) {
    if (!same(previous.fundAdjustments?.[period], next.fundAdjustments?.[period]) || !same(previous.plans[period], next.plans[period]) || !same(previous.lineNotes?.[period], next.lineNotes?.[period]) || !same(previous.transactions.filter(entry => entry.date.startsWith(period)), next.transactions.filter(entry => entry.date.startsWith(period)))) throw new Error('Closed or unopened month amounts and activity are read-only.');
  }
  for (const [period, record] of Object.entries(before)) {
    const upgraded = { ...record, lineSnapshots: closedLineSnapshots(previous, period), lineOrder: record.lineOrder ?? previous.lines.map(line => line.id), sectionOrder: record.sectionOrder ?? previous.sectionOrder ?? [...sections] };
    if ((typeChanged || !same(record, after[period])) && !same(upgraded, after[period])) throw new Error('Closed month summaries cannot be changed.');
  }
}
