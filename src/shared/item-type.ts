import { assertMonthEditable, lineExistsInMonth, setFundCarryover, type Budget } from './budget.ts';
import { editBudgetItem } from './organization.ts';

/** Change only the open/future interpretation; freeze closed balances before conversion. */
export function setItemType(budget: Budget, id: string, month: string, type: 'monthly' | 'spending' | 'fund', carriedInCents = 0, targetCents = 0): Budget {
  assertMonthEditable(budget, month);
  const line = budget.lines.find(item => item.id === id);
  if (!line || !lineExistsInMonth(line, month) || (line.section === 'Income' && type !== 'monthly')) throw new Error('Choose an available expense or savings item.');
  if (!['monthly', 'spending', 'fund'].includes(type)) throw new Error('Choose an item type.');
  if (!Number.isSafeInteger(targetCents) || targetCents < 0 || targetCents > 1_000_000_000_000) throw new Error('Choose a valid savings target.');
  const base = editBudgetItem(budget, id, line.name, line.section, line.group);
  const { rolloverKind: _kind, targetCents: _target, ...identity } = line;
  const updated = { ...identity, carryover: type !== 'monthly', ...(type !== 'monthly' ? { rolloverKind: type } : {}), ...(type === 'fund' && targetCents ? { targetCents } : {}) };
  const next = { ...base, lines: base.lines.map(item => item.id === id ? updated : item) };
  // An offset in the open month prevents retroactively accumulating old monthly leftovers.
  // Original opening/adjustment records remain intact when monthly behavior is selected.
  return type === 'monthly' ? next : setFundCarryover(next, id, month, carriedInCents);
}
