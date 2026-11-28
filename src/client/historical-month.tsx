import { matchesBudgetSearch } from './budget-search.ts';
import React from 'react';
import { money as formatMoney, monthLabel } from '../shared/budget.ts';
import { historicalItemBalance, type HistoricalItem, type HistoricalMonth } from '../shared/historical-imports.ts';

type AmountView = 'planned' | 'spent' | 'remaining';
export function HistoricalMonthView({ archive, currency, amountView, overview, query = '', onBack }: {
  archive: HistoricalMonth; currency: string; amountView: AmountView; overview: React.ReactNode; query?: string; onBack: () => void;
}) {
  const money = (value: number) => formatMoney(value, currency);
  const amount = (item: HistoricalItem) => {
    const values = historicalItemBalance(item);
    return amountView === 'planned' ? values.planned : amountView === 'spent' ? values.actual : values.remaining;
  };
  const label = (item: HistoricalItem) => amountView === 'planned' ? 'Planned' : amountView === 'spent' ? item.section === 'Income' ? 'Received' : 'Spent' : item.section === 'Income' ? 'To receive' : 'Remaining';
  const matches = archive.items.filter(item => matchesBudgetSearch(item, query));
  const sections = [...new Set(archive.items.map(item => item.section))];
  return <section className="historical-budget" aria-label={`Imported ${monthLabel(archive.month)} budget`}>
    <div className="historical-budget-intro"><button className="text-button" onClick={onBack}>‹ Back to History</button><span>Imported from {archive.source} · Read-only</span></div>
    <div className="budget-grid"><aside className="budget-sidebar"><section className="overview" aria-label="Monthly overview">{overview}</section></aside><div className="budget-main">
      {sections.map(section => {
        const items = matches.filter(item => item.section === section);
        if (query.trim() && !items.length) return null;
        const groups = [...new Set(items.map(item => item.group))];
        // Match the working Budget: Savings headings describe monthly contributions,
        // not carried balances. Item amounts follow the selected mode.
        const total = archive.items.filter(item => item.section === section).reduce((sum, item) => sum + (section === 'Savings' ? item.plannedCents : amount(item)), 0);
        return <section className="card" key={section} data-historical-section={section}>
          <div className="card-heading"><h2>{section}</h2><div className={`section-total ${total < 0 ? 'negative' : ''}`} aria-label={section === 'Savings' ? 'Budgeted for savings this month' : undefined}>{money(total)}</div></div>
          {groups.map(group => <React.Fragment key={group}>{group && <h3 className="group-heading">{group}</h3>}
            {items.filter(item => item.group === group).map(item => {
              const values = historicalItemBalance(item);
              const fund = item.type === 'sinking_fund';
              const total = fund ? item.targetCents ?? 0 : item.section === 'Income' ? values.planned : Math.max(0, values.remaining + values.actual);
              const fraction = total > 0 ? (item.section === 'Income' ? values.actual : values.remaining) / total : 0;
              return <details className="historical-budget-item" key={item.id} data-source-item={item.id}>
                <summary className="line" aria-label={`${item.name}: ${label(item)} ${money(amount(item))}`}>
                  <span className="line-main"><span className="line-name">{item.name}{fund && <small>Fund</small>}</span></span>
                  <span className={`line-amount ${amount(item) < 0 ? 'negative' : ''}`}>{money(amount(item))}</span>
                  <span className={`progress ${item.section !== 'Income' && values.remaining < 0 ? 'overdrawn' : ''}`} aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(1, fraction)) * 100}%` }} /></span>
                </summary>
                <div className="historical-budget-detail"><dl className="history-totals">
                  <div><dt>Planned</dt><dd>{money(values.planned)}</dd></div><div><dt>{item.section === 'Income' ? 'Received' : 'Net spent'}</dt><dd className={values.actual < 0 ? 'negative' : undefined}>{money(values.actual)}</dd></div>
                  <div><dt>{item.section === 'Income' ? 'To receive' : 'Remaining'}</dt><dd className={values.remaining < 0 ? 'negative' : ''}>{money(values.remaining)}</dd></div>
                  {fund && <><div><dt>Carried in</dt><dd className={item.carriedInCents < 0 ? 'negative' : undefined}>{money(item.carriedInCents)}</dd></div>{item.targetCents !== null && <div><dt>Target</dt><dd>{money(item.targetCents)}</dd></div>}</>}
                </dl>{item.note && <p>{item.note}</p>}
                  <h4>Activity this month</h4>
                  {item.allocations.length ? <ul className="historical-activity">{[...item.allocations].sort((a,b) => b.date.localeCompare(a.date)).map(entry => <li key={entry.id}><div><strong>{entry.payee || entry.note || item.name}</strong><small><time dateTime={entry.date}>{entry.date}</time>{entry.note && entry.note !== entry.payee ? ` · ${entry.note}` : ''}</small></div><span className={entry.amountCents < 0 ? 'negative' : undefined}>{entry.amountCents >= 0 ? '+' : '−'}{money(Math.abs(entry.amountCents))}</span></li>)}</ul> : <p className="empty">No recorded activity in this source month.</p>}
                </div>
              </details>;
            })}
          </React.Fragment>)}
        </section>;
      })}
      {query.trim() && !matches.length && <p className="empty" role="status">No budget items match “{query}”.</p>}
      <p className="history-intro">Original categories and budget-month assignments are preserved. Activity shows original transaction dates. Imported months do not change your current budget or fund balances.</p>
    </div></div>
  </section>;
}
