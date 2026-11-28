import React, { useState, useEffect, useMemo, useId } from 'react';
import { summary, money as formatMoney, type Budget } from '../shared/budget.ts';
import { allocationSlices, pieSector } from '../shared/allocation.ts';

// Measure the normal card once, not its sticky position. The compact strip is
// out of flow so showing it cannot move the threshold and cause scroll jitter.
export function useCompactAllocation(enabled: boolean, month: string) {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    if (!enabled) { setCompact(false); return; }
    const grid = document.querySelector<HTMLElement>('.budget-grid');
    const header = document.querySelector<HTMLElement>('.month-header');
    const overview = grid?.querySelector<HTMLElement>('.overview');
    const caption = overview?.querySelector('figcaption');
    if (!grid || !header || !overview || !caption) return;
    let summaryHeight = 80;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (overview.offsetHeight && caption.getBoundingClientRect().height) summaryHeight = parseFloat(getComputedStyle(overview).paddingTop) + caption.getBoundingClientRect().height;
      setCompact(grid.getBoundingClientRect().top + summaryHeight <= header.getBoundingClientRect().bottom);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const resize = new ResizeObserver(schedule);
    resize.observe(header); resize.observe(grid);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    update();
    return () => { cancelAnimationFrame(frame); resize.disconnect(); window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); };
  }, [enabled, month]);
  return enabled && compact;
}

function allocationPercentage(totals: ReturnType<typeof summary>) {
  return totals.income > 0 ? `${Math.round(totals.allocated / totals.income * 100)}% allocated` : totals.allocated > 0 ? 'No income planned' : '0% allocated';
}

export function CompactAllocation({ budget, month }: { budget: Budget; month: string }) {
  const totals = useMemo(() => summary(budget, month), [budget, month]);
  return <div className={`allocation-strip ${totals.left < 0 ? 'is-over' : ''}`} aria-label="Budget allocation summary"><div className="allocation-strip-inner"><strong>{allocationPercentage(totals)}</strong>{totals.left !== 0 && <span>{formatMoney(Math.abs(totals.left), budget.currency)} {totals.left < 0 ? 'over budget' : 'unallocated'}</span>}</div></div>;
}

export function useMobileLayout() {
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 720px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 720px)');
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return mobile;
}
export function AllocationChart({ budget, month, staticChart = false, collapsible = false, periodLabel = 'month' }: { budget: Budget; month: string; staticChart?: boolean; collapsible?: boolean; periodLabel?: 'month' | 'year' }) {
  const money = (value: number) => formatMoney(value, budget.currency);
  const [expanded, setExpanded] = useState(false);
  const mobileLayout = useMobileLayout();
  const canCollapse = collapsible || (mobileLayout && !staticChart);
  const panelId = useId();
  const totals = useMemo(() => summary(budget, month), [budget, month]);
  const percentage = allocationPercentage(totals);
  const buckets = useMemo(() => allocationSlices(budget, month), [budget, month]);
  const percent = (fraction: number) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(fraction * 100)}%`;
  const heading = <><span className="allocation-title">Budget allocation<small>{percentage}</small></span><span className={`allocation-left ${totals.left < 0 ? 'negative' : ''}`}><strong>{money(Math.abs(totals.left))}</strong><small>{totals.left < 0 ? 'Over budget' : 'Unallocated'}</small></span></>;
  return <figure className="allocation-chart"><figcaption>{canCollapse ? <button className="allocation-toggle" aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpanded(value => !value)}>{heading}<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" style={{ transform: expanded ? 'rotate(180deg)' : undefined }}><path d="m6 9 6 6 6-6" /></svg></button> : <div className="allocation-toggle allocation-heading">{heading}</div>}</figcaption><div id={panelId} hidden={canCollapse && !expanded}>{(!canCollapse || expanded) && <div className="allocation-content">
    <svg className="allocation-pie" viewBox="0 0 100 100" role="img" aria-label={buckets.length ? `Planned allocation by budget bucket: ${buckets.map(bucket => `${bucket.name} ${percent(bucket.fraction)}, ${money(bucket.amount)}`).join('; ')}` : `No planned allocations this ${periodLabel}`}>
      {!buckets.length && <circle cx="50" cy="50" r="48" fill="#e4e9e6" />}
      {buckets.map(bucket => <path key={bucket.id} data-slice={bucket.id} data-fraction={bucket.fraction} d={pieSector(bucket.start, bucket.end)} fill={bucket.color}><title>{bucket.name}: {percent(bucket.fraction)} · {money(bucket.amount)}</title></path>)}
    </svg>
    <ul aria-label="Budget allocation breakdown">{buckets.map(bucket => <li key={bucket.id}><span className="allocation-dot" style={{ background: bucket.color }} /><span className="allocation-line-name">{bucket.name}:</span><span className="allocation-amount">{money(bucket.amount)}</span><strong>{percent(bucket.fraction)}</strong></li>)}</ul>
  </div>}{!buckets.length && (!canCollapse || expanded) && <p className="allocation-empty">Add planned amounts to see your breakdown.</p>}</div></figure>;
}
