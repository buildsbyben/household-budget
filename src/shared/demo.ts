import { monthInZone, nextMonth, type Budget, type Line, type Section } from './budget.ts';
export function demoBudget(): Budget {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const month = monthInZone(timezone);
  const definitions: [string, Section, string, number, boolean, number][] = [
    ['Paycheck', 'Income', '', 420000, false, 0],
    ['Rainy day fund', 'Savings', '', 35000, true, 180000],
    ['Home', 'Spending', 'Essentials', 150000, false, 0],
    ['Groceries', 'Spending', 'Everyday', 55000, false, 0],
    ['Transportation', 'Spending', 'Everyday', 20000, false, 0],
    ['Weekend plans', 'Spending', 'Everyday', 15000, false, 0],
    ['Annual expenses', 'Spending', 'Looking ahead', 25000, true, 30000],
    ['Community', 'Giving', '', 20000, false, 0],
    ['Loan payment', 'Debt', '', 25000, false, 0],
  ];
  const lines: Line[] = definitions.map(([name, section, group, , carryover, openingCents], i) => ({
    id: `sample-${i}`, name, section, group, carryover, openingCents,
    startMonth: nextMonth(month, -1), favorite: [1, 3, 4].includes(i),
  }));
  return { schemaVersion: 1, currency: 'USD', timezone, sessionDays: 30, lines,
    plans: { [month]: Object.fromEntries(lines.map((l, i) => [l.id, definitions[i][3]])) },
    transactions: [
      { id: 'sample-income', lineId: 'sample-0', date: `${month}-01`, amountCents: 210000, kind: 'income', payee: 'Example employer', note: '' },
      { id: 'sample-expense', lineId: 'sample-3', date: `${month}-02`, amountCents: 8245, kind: 'expense', payee: 'Example market', note: '' },
    ],
  };
}
