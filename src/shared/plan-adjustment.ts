import { maximumInputCents } from './money-input.ts';

export type PlanOperation = 'set' | 'add' | 'subtract';

/** Adjust the monthly plan only, using exact integer minor units. */
export function calculatePlannedAmount(current: number, entered: number, operation: PlanOperation): number {
  for (const value of [current, entered]) {
    if (!Number.isSafeInteger(value) || value < 0 || value > maximumInputCents) throw new Error('Amount is outside the supported range.');
  }
  const next = operation === 'add' ? current + entered : operation === 'subtract' ? current - entered : entered;
  if (next < 0) throw new Error('Cannot subtract more than the current planned amount.');
  if (next > maximumInputCents) throw new Error('The new planned amount is too large.');
  return next;
}

/** Resolve a signed allocation gap without clamping or changing recorded activity. */
export function calculateBalancedPlan(current: number, adjustment: number): number {
  if (!Number.isSafeInteger(adjustment)) throw new Error('Amount is outside the supported range.');
  return calculatePlannedAmount(current, Math.abs(adjustment), adjustment < 0 ? 'subtract' : 'add');
}
