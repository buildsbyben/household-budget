import { historyPeriods, yearlyHistory } from '../shared/history.ts';
import React, { useMemo, useState } from 'react';
import { money as formatMoney, monthLabel, type Budget } from '../shared/budget.ts';
import { AllocationChart } from './allocation-chart.tsx';

export function BudgetHistory({ budget, onOpen }: { budget: Budget; onOpen: (month: string) => void }) {
  const money = (value: number) => formatMoney(value, budget.currency);
  const [view, setView] = useState<'monthly' | 'yearly'>('monthly');
  const periods = useMemo(() => historyPeriods(budget), [budget]);
  const years = useMemo(() => yearlyHistory(budget, periods), [budget, periods]);
  return <section className="history-panel" aria-labelledby="page-title">
    <div className="amount-switch history-view" role="group" aria-label="History period">
      {(['monthly', 'yearly'] as const).map(value => <button key={value} aria-pressed={view === value} onClick={() => setView(value)}>{value === 'monthly' ? 'Monthly' : 'Yearly'}</button>)}
    </div>
    {!periods.length && <div className="card"><p className="empty">No budget history yet. Create a monthly plan or record a transaction to get started.</p></div>}
    {view === 'yearly' ? years.map(({ year, month, months, totals, allocationBudget }) => <article className="card history-month history-year" key={year} data-year={year}>
      <div className="card-heading"><h3>{year}<small className="history-closed">{months.length} {months.length === 1 ? 'month' : 'months'} included{months.length < 12 ? ' · Partial year' : ''}</small></h3></div>
      <dl className="history-totals history-recorded">
        <div><dt>Recorded income</dt><dd className={totals.received < 0 ? 'negative' : undefined}>{money(totals.received)}</dd></div>
        <div><dt>Recorded outgoings</dt><dd className={totals.used > 0 ? 'negative' : undefined}>{money(totals.used === 0 ? 0 : -totals.used)}</dd></div>
      </dl>
      <div className="history-allocation"><AllocationChart budget={allocationBudget} month={month} collapsible periodLabel="year" /></div>
    </article>) : years.map(({ year, months }) => <section className="history-year-group" key={year} aria-label={`${year} monthly history`}>
      <h2 className="history-year-marker">{year}</h2>
      {months.map(({ month, imported, totals, allocationBudget }) => {
      return <article className={`card history-month${imported ? ' imported-history-month' : ''}`} key={month} data-month={month}>
        <div className="card-heading">
          <h3>{monthLabel(month)}{imported ? <small className="history-closed">Imported · {imported.source}</small> : budget.monthClosures?.[month] && <small className="history-closed">Closed</small>}</h3>
          <button className="text-button" aria-label={`${imported ? 'View imported' : 'Open'} ${monthLabel(month)} budget`} onClick={() => {
            if (imported) { window.location.hash = `#/budget?archive=${month}`; window.scrollTo(0, 0); }
            else onOpen(month);
          }}>Open budget <span aria-hidden="true">›</span></button>
        </div>
        <dl className="history-totals history-recorded">
          <div><dt>Recorded income</dt><dd className={totals.received < 0 ? 'negative' : undefined}>{money(totals.received)}</dd></div>
          <div><dt>Recorded outgoings</dt><dd className={totals.used > 0 ? 'negative' : undefined}>{money(totals.used === 0 ? 0 : -totals.used)}</dd></div>
        </dl>
        <div className="history-allocation"><AllocationChart budget={allocationBudget} month={month} collapsible /></div>
      </article>;
      })}
    </section>)}
  </section>;
}
