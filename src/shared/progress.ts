import { isSavingsFund, type Line } from './budget.ts';

/** Green represents money: spending remaining, savings saved, or income received. */
export function lineProgress(line: Line, amounts: { planned: number; actual: number; remaining: number }) {
  const saved = isSavingsFund(line);
  const amount = line.section === 'Income' ? amounts.actual : amounts.remaining;
  const total = saved ? line.targetCents ?? 0 : line.carryover ? Math.max(0, amounts.remaining + amounts.actual) : amounts.planned;
  const fraction = total > 0 ? Math.max(0, Math.min(1, amount / total)) : 0;
  return { fraction, amount, total, saved };
}
