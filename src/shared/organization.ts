import { assertMonthEditable, closedLineSnapshots, orderedSections, sections, type Budget, type Line, type Section } from './budget.ts';

/** Freeze legacy closed-month labels/order before changing the live organization. */
function preserveClosed(budget: Budget): Budget {
  const monthClosures = Object.fromEntries(Object.entries(budget.monthClosures ?? {}).map(([month, record]) => [month, {
    ...record,
    lineSnapshots: closedLineSnapshots(budget, month),
    lineOrder: record.lineOrder ?? budget.lines.map(line => line.id),
    sectionOrder: record.sectionOrder ?? orderedSections(budget),
  }]));
  return { ...budget, ...(budget.monthClosures ? { monthClosures } : {}) };
}
export function reorderBucket(budget: Budget, source: Section, target: Section): Budget {
  if (!sections.includes(source) || !sections.includes(target)) throw new Error('Choose an existing budget bucket.');
  const order = orderedSections(budget), from = order.indexOf(source), to = order.indexOf(target);
  order.splice(from, 1); order.splice(to, 0, source);
  return { ...preserveClosed(budget), sectionOrder: order };
}
export function groupedLines(lines: Line[], section: Section): Line[] {
  const items = lines.filter(line => !line.deletedFromMonth && line.section === section);
  return [...new Set(items.map(line => line.group))].flatMap(group => items.filter(line => line.group === group));
}
export function moveBudgetItem(budget: Budget, id: string, target: Section, beforeId?: string, group?: string): Budget {
  const line = budget.lines.find(line => line.id === id), before = budget.lines.find(line => line.id === beforeId);
  if (!line || line.deletedFromMonth || !sections.includes(target)) throw new Error('Choose an existing item and bucket.');
  if ((line.section === 'Income') !== (target === 'Income')) throw new Error('Income items stay in Income. Expense and savings items can move among the other buckets.');
  if (beforeId === id) return budget;
  if (beforeId && (!before || before.deletedFromMonth || before.section !== target)) throw new Error('Choose an item in the destination bucket.');
  const destinationGroup = group ?? before?.group ?? '';
  const lines = budget.lines.filter(item => item.id !== id);
  let index = before ? lines.findIndex(item => item.id === before.id) : lines.findLastIndex(item => item.section === target && item.group === destinationGroup) + 1;
  if (!before && index === 0) index = lines.findLastIndex(item => item.section === target) + 1;
  if (index === 0 && !lines.some(item => item.section === target)) index = lines.length;
  lines.splice(index, 0, { ...line, section: target, group: destinationGroup });
  return { ...preserveClosed(budget), lines };
}
export function editBudgetItem(budget: Budget, id: string, name: string, section: Section, group: string): Budget {
  if (!name.trim() || name.trim().length > 80 || group.trim().length > 80) throw new Error('Use a name and group of at most 80 characters.');
  const line = budget.lines.find(item => item.id === id);
  if (!line || line.deletedFromMonth) throw new Error('That budget item no longer exists.');
  const moved = section !== line.section || group.trim() !== line.group ? moveBudgetItem(budget, id, section, undefined, group.trim()) : preserveClosed(budget);
  return { ...moved, lines: moved.lines.map(item => item.id === id ? { ...item, name: name.trim() } : item) };
}
export function renameBudgetGroup(budget: Budget, section: Section, previous: string, name: string): Budget {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 80) throw new Error('Give the group a name of at most 80 characters.');
  if (budget.lines.some(line => !line.deletedFromMonth && line.section === section && line.group !== previous && line.group.toLowerCase() === trimmed.toLowerCase())) throw new Error('A group with that name already exists in this bucket.');
  return { ...preserveClosed(budget), lines: budget.lines.map(line => !line.deletedFromMonth && line.section === section && line.group === previous ? { ...line, group: trimmed } : line) };
}
export function moveBudgetGroup(budget: Budget, section: Section, group: string, beforeGroup?: string): Budget {
  if (group === beforeGroup) return budget;
  const moving = budget.lines.filter(line => !line.deletedFromMonth && line.section === section && line.group === group);
  const lines = budget.lines.filter(line => !moving.some(item => item.id === line.id));
  const index = beforeGroup === undefined ? lines.findLastIndex(line => line.section === section) + 1 : lines.findIndex(line => !line.deletedFromMonth && line.section === section && line.group === beforeGroup);
  if (!moving.length || index < 0) throw new Error('Choose an existing group.');
  lines.splice(index, 0, ...moving);
  return { ...preserveClosed(budget), lines };
}
/** Undo organization only; never roll back money, activity or lifecycle metadata. */
export function restoreOrganization(budget: Budget, previous: Budget): Budget {
  const base = preserveClosed(budget), originals = new Map(previous.lines.map(line => [line.id, line]));
  const lines = budget.lines.map(line => { const old = originals.get(line.id); return old && !line.deletedFromMonth ? { ...line, name: old.name, section: old.section, group: old.group } : line; });
  const order = new Map(previous.lines.map((line, index) => [line.id, index]));
  lines.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
  return { ...base, lines, sectionOrder: orderedSections(previous) };
}

/** Explicitly selected sinking funds; no name-based automatic conversion or money edits. */
export function separateFutureExpenses(budget: Budget, ids: string[]): Budget {
  if (!budget.activeMonth) throw new Error('Open a budget month before separating future expenses.');
  assertMonthEditable(budget, budget.activeMonth);
  if (!ids.length || new Set(ids).size !== ids.length) throw new Error('Choose the savings items to move.');
  const selected = new Set(ids);
  if (ids.some(id => !budget.lines.some(line => !line.deletedFromMonth && line.id === id && line.section === 'Savings' && line.startMonth <= budget.activeMonth!))) throw new Error('Choose existing savings items in the open month.');
  const order: Section[] = orderedSections(budget).filter(section => section !== 'Future Expenses');
  order.splice(order.indexOf('Savings') + 1, 0, 'Future Expenses');
  return { ...preserveClosed(budget), sectionOrder: budget.sectionOrder?.includes('Future Expenses') ? budget.sectionOrder : order, lines: budget.lines.map(line => selected.has(line.id) ? { ...line, section: 'Future Expenses' as const } : line) };
}
