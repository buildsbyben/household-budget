import { balance, money, monthLines, savingsAccounts, type Budget } from '../shared/budget.ts';
import { activeBudgetMonth } from '../shared/closeout.ts';

/** Read-only projection of the existing reserve-account groups, not bank data. */
export function AccountBalances({ budget }: { budget: Budget }) {
  const month = activeBudgetMonth(budget) ?? Object.keys(budget.monthClosures ?? {}).sort().at(-1);
  if (!month) return <p>Create a budget month to see expected account balances.</p>;
  const accounts = savingsAccounts(budget, month);
  const lines = new Map(monthLines(budget, month).map(line => [line.id, line]));
  return <div className="account-balances">
    {!accounts.length && <p>No account groups yet. Add Savings or Future Expenses items and assign their bank account in the item editor.</p>}
    {accounts.map((account, index) => <section className="reserve-account" key={account.name} aria-labelledby={`reserve-account-${index}`}>
      <div className="reserve-account-heading">
        <h2 id={`reserve-account-${index}`}>{account.name || 'No account assigned'}</h2>
        <div><small>{account.name ? 'Expected balance' : 'Unassigned total'}</small><strong className={account.expectedCents < 0 ? 'negative' : ''}>{money(account.expectedCents, budget.currency)}</strong></div>
      </div>
      <dl className="reserve-account-items">
        {account.lineIds.map(id => {
          const line = lines.get(id)!;
          const available = balance(budget, line, month).remaining;
          return <div key={id} data-account-item={id}><dt>{line.name}<small>{line.section}</small></dt><dd className={available < 0 ? 'negative' : ''}>{money(available, budget.currency)}</dd></div>;
        })}
      </dl>
    </section>)}
  </div>;
}
