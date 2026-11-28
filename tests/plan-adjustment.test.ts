import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateBalancedPlan, calculatePlannedAmount } from '../src/shared/plan-adjustment.ts';

test('plan adjustments add or subtract exact minor units, or replace the total', () => {
  assert.equal(calculatePlannedAmount(10000, 2500, 'add'), 12500);
  assert.equal(calculatePlannedAmount(12500, 2500, 'subtract'), 10000);
  assert.equal(calculatePlannedAmount(10000, 2500, 'set'), 2500);
  assert.equal(calculatePlannedAmount(101, 29, 'add'), 130);
  assert.equal(calculatePlannedAmount(130, 29, 'subtract'), 101);
  assert.equal(calculatePlannedAmount(2500, 2500, 'subtract'), 0);
  assert.equal(calculatePlannedAmount(10000, 0, 'add'), 10000);
  assert.equal(calculatePlannedAmount(10000, 0, 'subtract'), 10000);
});

test('relative plans reject negative results and values beyond the supported range', () => {
  assert.throws(() => calculatePlannedAmount(10000, 10001, 'subtract'), /Cannot subtract/);
  assert.equal(calculatePlannedAmount(999_999_999_999, 1, 'add'), 1_000_000_000_000);
  assert.throws(() => calculatePlannedAmount(1_000_000_000_000, 1, 'add'), /too large/);
  for (const invalid of [-1, 0.5, NaN, Infinity, 1_000_000_000_001]) {
    assert.throws(() => calculatePlannedAmount(100, invalid, 'add'));
    assert.throws(() => calculatePlannedAmount(invalid, 100, 'subtract'));
  }
});

test('balancing plans consumes exact signed allocation gaps without silent partial reductions', () => {
  assert.equal(calculateBalancedPlan(10000, 2901), 12901);
  assert.equal(calculateBalancedPlan(12901, -2901), 10000);
  assert.equal(calculateBalancedPlan(2901, -2901), 0);
  assert.equal(calculateBalancedPlan(10000, 0), 10000);
  assert.throws(() => calculateBalancedPlan(2900, -2901), /Cannot subtract/);
  assert.throws(() => calculateBalancedPlan(1_000_000_000_000, 1), /too large/);
  for (const value of [0.1, NaN, Infinity]) assert.throws(() => calculateBalancedPlan(100, value), /supported range/);
});
