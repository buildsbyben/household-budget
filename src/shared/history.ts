import { historySummaries, monthLines, sections, type Budget } from './budget.ts';
import { historicalAllocationBudget, historicalSummary } from './historical-imports.ts';

/** Read-only projections. Imported months take precedence, just as in monthly History. */
export function historyPeriods(budget: Budget) {
  const summaries = historySummaries(budget);
  return [...new Set([...summaries.keys(), ...Object.keys(budget.historicalMonths ?? {})])].sort().reverse().map(month => {
    const imported = budget.historicalMonths?.[month];
    return { month, imported, totals: imported ? historicalSummary(imported) : summaries.get(month)!,
      allocationBudget: imported ? historicalAllocationBudget(imported, budget) : budget };
  });
}

export function yearlyHistory(budget: Budget, periods = historyPeriods(budget)) {
  const years = [...new Set(periods.map(period => period.month.slice(0, 4)))];
  return years.map(year => {
    const months = periods.filter(period => period.month.startsWith(`${year}-`));
    const totals = months.reduce((sum, period) => ({ income: sum.income + period.totals.income,
      allocated: sum.allocated + period.totals.allocated, received: sum.received + period.totals.received,
      used: sum.used + period.totals.used, left: sum.left + period.totals.left }),
      { income: 0, allocated: 0, received: 0, used: 0, left: 0 });
    const month = `${year}-01`;
    const plan = Object.fromEntries(sections.map(section => [section, 0]));
    for (const period of months) {
      for (const line of monthLines(period.allocationBudget, period.month)) {
        plan[line.section] += period.allocationBudget.plans[period.month]?.[line.id] ?? 0;
      }
    }
    // Chart-only plan: sum monthly contributions, never repeated carried balances.
    // Use each month's frozen classification, not the item's current section.
    const allocationBudget: Budget = { schemaVersion: 1, currency: budget.currency, timezone: budget.timezone,
      sessionDays: budget.sessionDays, lines: sections.map(section => ({ id: section, name: section, section,
        group: '', favorite: false, carryover: false, openingCents: 0, startMonth: month })),
      plans: { [month]: plan }, transactions: [] };
    return { year, month, months, totals, allocationBudget };
  });
}
