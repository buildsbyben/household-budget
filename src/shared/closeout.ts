import { isSavingsFund, lineExistsInMonth, lineSnapshot, activity, balance, monthInZone, nextMonth, orderedSections, type Budget, type Line, type DeficitChoice, type ReserveTransfer } from './budget.ts';

export function activeBudgetMonth(budget: Budget): string | null {
  if (budget.activeMonth !== undefined) return budget.activeMonth;
  return [...new Set([...Object.keys(budget.plans), ...budget.transactions.map(entry => entry.date.slice(0, 7))])]
    .filter(month => !budget.monthClosures?.[month]).sort()[0] ?? null;
}
export function nextBudgetMonth(budget: Budget): string {
  const active = activeBudgetMonth(budget);
  const latest = Object.keys(budget.monthClosures ?? {}).sort().at(-1);
  return active ? nextMonth(active, 1) : latest ? nextMonth(latest, 1) : monthInZone(budget.timezone);
}
export function closeoutPreview(budget: Budget, month: string, incomeBasis: 'received' | 'planned', choices: Record<string, DeficitChoice> = {}, unspentAllocations: Record<string, number> = {}) {
  const lines = budget.lines.filter(line => lineExistsInMonth(line, month));
  const original = budget.plans[month] ?? {}, plan = { ...original };
  let income = 0, expenses = 0, contributions = 0;
  const issues: string[] = [];
  const deficits = lines.filter(line => line.carryover && line.section !== 'Income' && balance(budget, line, month).remaining < 0).map(line => ({ id: line.id, name: line.name, amountCents: -balance(budget, line, month).remaining }));
  const transfers: ReserveTransfer[] = [];
  const available = new Map(lines.map(line => [line.id, balance(budget, line, month).remaining]));
  let allocatedUnspent = 0;
  for (const [id, amount] of Object.entries(unspentAllocations)) {
    const deficit = deficits.find(item => item.id === id);
    if (!deficit || !Number.isSafeInteger(amount) || amount <= 0 || amount > deficit.amountCents) {
      issues.push('Unspent contributions must be positive amounts no larger than the selected overspent balance.'); continue;
    }
    allocatedUnspent += amount;
    plan[id] = (plan[id] ?? 0) + amount;
    available.set(id, (available.get(id) ?? 0) + amount);
  }
  for (const id of Object.keys(choices)) if (!deficits.some(item => item.id === id)) issues.push('An overspending choice no longer matches this month. Review it again.');
  for (const deficit of deficits) {
    const remaining = deficit.amountCents - (unspentAllocations[deficit.id] ?? 0);
    if (remaining <= 0) continue;
    const choice = choices[deficit.id];
    if (!choice) { issues.push(`Choose how to handle ${deficit.name}’s negative carried balance.`); continue; }
    if (choice.mode === 'carry') continue;
    const source = lines.find(line => line.id === choice.fundId && line.section === 'Savings' && isSavingsFund(line));
    if (!source || source.id === deficit.id) { issues.push(`Choose a savings fund to cover ${deficit.name}.`); continue; }
    if ((available.get(source.id) ?? 0) < remaining) { issues.push(`${source.name} does not have enough available to cover ${deficit.name}.`); continue; }
    available.set(source.id, available.get(source.id)! - remaining);
    available.set(deficit.id, 0);
    transfers.push({ fromId: source.id, toId: deficit.id, amountCents: remaining });
  }
  for (const line of lines) {
    const actual = activity(budget, line.id, month);
    if (line.section === 'Income') { plan[line.id] = incomeBasis === 'received' ? actual : original[line.id] ?? 0; income += plan[line.id]; }
    else if (line.carryover) {
      contributions += original[line.id] ?? 0;
    } else {
      if (actual < 0) issues.push(`${line.name} has refunds exceeding its expenses. Review that item before closing.`);
      plan[line.id] = Math.max(0, actual); expenses += plan[line.id];
    }
  }
  const availableUnspent = income - expenses - contributions;
  const surplus = availableUnspent - allocatedUnspent;
  if (allocatedUnspent > Math.max(0, availableUnspent)) issues.push('Unspent contributions exceed the available monthly budget.');
  if (availableUnspent < 0) issues.push('Recorded expenses and reserved fund and carryover allocations exceed the selected income. Review the month before closing.');
  const unused = lines.filter(line => line.section !== 'Income' && !line.carryover).map(line => ({ id: line.id, name: line.name, amountCents: (original[line.id] ?? 0) - activity(budget, line.id, month) })).filter(item => item.amountCents !== 0);
  const unallocated = lines.reduce((sum, line) => sum + (line.section === 'Income' ? (incomeBasis === 'received' ? activity(budget, line.id, month) : original[line.id] ?? 0) : -(original[line.id] ?? 0)), 0);
  return { plan, income, expenses, contributions, surplus, issues, deficits, transfers, unused, unallocated, availableUnspent, allocatedUnspent };
}
export function closeBudgetMonth(budget: Budget, month: string, basis: 'received' | 'planned', target: string | { id: string; name: string } | null, now: string, choices: Record<string, DeficitChoice> = {}, unspentAllocations: Record<string, number> = {}): Budget {
  if (activeBudgetMonth(budget) !== month || budget.monthClosures?.[month]) throw new Error('Only the open month can be closed.');
  const preview = closeoutPreview(budget, month, basis, choices, unspentAllocations);
  if (preview.issues.length) throw new Error(preview.issues.join(' '));
  let lines = budget.lines, targetFund: Line | undefined;
  if (preview.surplus > 0) {
    if (typeof target === 'object' && target) {
      if (!target.name.trim() || lines.some(line => line.id === target.id)) throw new Error('Give the new savings fund a name and a unique identity.');
      targetFund = { id: target.id, name: target.name.trim(), section: 'Savings', group: '', favorite: false, carryover: true, openingCents: 0, startMonth: month };
      lines = [...lines, targetFund];
    } else targetFund = lines.find(line => line.id === target && line.section === 'Savings' && isSavingsFund(line) && lineExistsInMonth(line, month));
    if (!targetFund) throw new Error('Choose a carryover savings fund for the leftover budget.');
    preview.plan[targetFund.id] = (preview.plan[targetFund.id] ?? 0) + preview.surplus;
  }
  return { ...budget, lines, activeMonth: null, plans: { ...budget.plans, [month]: preview.plan }, monthClosures: { ...budget.monthClosures, [month]: {
    ...(Object.keys(unspentAllocations).length ? { unspentAllocations: { ...unspentAllocations } } : {}),
    ...(Object.keys(choices).length ? { deficitChoices: structuredClone(choices) } : {}), ...(preview.transfers.length ? { reserveTransfers: preview.transfers } : {}),
    closedAt: now, incomeBasis: basis, surplusCents: preview.surplus, ...(targetFund ? { targetFundId: targetFund.id } : {}), templatePlan: { ...budget.plans[month] },
    lineSnapshots: Object.fromEntries(lines.filter(line => lineExistsInMonth(line, month)).map(line => [line.id, { ...lineSnapshot(line), carriedInCents: balance({ ...budget, lines }, line, month).opening }])),
    lineOrder: lines.map(line => line.id), sectionOrder: orderedSections(budget),
  } } };
}
export function startBudgetMonth(budget: Budget, month: string, mode: 'blank' | 'previous' | 'existing'): Budget {
  if (activeBudgetMonth(budget)) throw new Error('Close the open month before starting another one.');
  if (month !== nextBudgetMonth(budget) || budget.monthClosures?.[month]) throw new Error('Start the next consecutive month after your last closeout.');
  const existing = Object.keys(budget.plans[month] ?? {}).length > 0 || budget.transactions.some(entry => entry.date.startsWith(month));
  if (existing && mode !== 'existing') throw new Error('This month already has saved data. Continue its existing plan without overwriting it.');
  const previous = budget.monthClosures?.[nextMonth(month, -1)];
  if (mode === 'previous' && !previous) throw new Error('There is no closed previous month to copy.');
  const plan = mode === 'existing' ? { ...budget.plans[month] } : mode === 'previous' ? { ...previous!.templatePlan } : {};
  for (const id of Object.keys(plan)) if (!budget.lines.some(line => line.id === id && lineExistsInMonth(line, month))) delete plan[id];
  return { ...budget, activeMonth: month, plans: { ...budget.plans, [month]: plan } };
}
export function reopenLastBudgetMonth(budget: Budget, month: string): Budget {
  if (activeBudgetMonth(budget)) throw new Error('An active month is already open.');
  const latest = Object.keys(budget.monthClosures ?? {}).sort().at(-1), record = budget.monthClosures?.[month];
  if (latest !== month || !record) throw new Error('Only the latest closed month can be reopened before the next month starts.');
  const closed = { ...budget.monthClosures }; delete closed[month];
  return { ...budget, activeMonth: month, monthClosures: closed, plans: { ...budget.plans, [month]: { ...record.templatePlan } } };
}
