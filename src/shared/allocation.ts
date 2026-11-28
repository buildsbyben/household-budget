import { summary, monthLines, orderedSections, type Budget } from './budget.ts';

const colors = { Savings: '#217346', Investing: '#ad517b', 'Future Expenses': '#259b96', Spending: '#4477aa', Giving: '#cc8844', Debt: '#8877bb' };

export function allocationSlices(budget: Budget, month: string) {
  const totals = summary(budget, month);
  const buckets = orderedSections(budget, month).filter(section => section !== 'Income').map(section => ({
    id: String(section), name: String(section), section: '', color: colors[section],
    amount: monthLines(budget, month).filter(line => line.section === section)
      .reduce((sum, line) => sum + (budget.plans[month]?.[line.id] ?? 0), 0),
  })).filter(bucket => bucket.amount > 0);
  if (totals.left > 0) buckets.push({ id: 'unallocated', name: 'Unallocated', section: '', color: '#e5b951', amount: totals.left });
  const total = buckets.reduce((sum, bucket) => sum + bucket.amount, 0);
  let accumulated = 0;
  return buckets.map(bucket => {
    const start = accumulated / total;
    accumulated += bucket.amount;
    return { ...bucket, fraction: bucket.amount / total, start, end: accumulated / total };
  });
}

// Filled sectors avoid the overlapping thick dashed strokes of the former chart.
export function pieSector(start: number, end: number) {
  const point = (fraction: number) => {
    const angle = fraction * 2 * Math.PI - Math.PI / 2;
    return `${50 + 48 * Math.cos(angle)} ${50 + 48 * Math.sin(angle)}`;
  };
  if (end - start >= 1) return 'M50 2 A48 48 0 1 1 50 98 A48 48 0 1 1 50 2 Z';
  return `M50 50 L${point(start)} A48 48 0 ${end - start > 0.5 ? 1 : 0} 1 ${point(end)} Z`;
}
