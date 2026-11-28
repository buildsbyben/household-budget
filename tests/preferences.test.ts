import test from 'node:test';
import assert from 'node:assert/strict';
import { currencies, timezoneOptions } from '../src/shared/preferences.ts';
import { validateBudget } from '../src/shared/budget-document.ts';
import { money, dateInZone } from '../src/shared/budget.ts';
import { demoBudget } from '../src/shared/demo.ts';

test('all five currencies round-trip without changing money or recorded dates', () => {
  const initial = demoBudget();
  for (const currency of currencies) {
    const next = validateBudget(JSON.parse(JSON.stringify({ ...initial, currency, timezone: 'Asia/Tokyo' })));
    assert.equal(next.currency, currency);
    assert.deepEqual(next.plans, initial.plans);
    assert.deepEqual(next.transactions, initial.transactions);
    assert.deepEqual(next.lines, initial.lines);
  }
  assert.throws(() => validateBudget({ ...initial, currency: 'XYZ' }));
  assert.throws(() => validateBudget({ ...initial, timezone: 'invalid/zone' }));
});

test('selected currency formats positive/negative amounts without hiding fractional yen', () => {
  assert.equal(money(123456, 'USD'), '$1,234.56');
  assert.equal(money(123456, 'EUR'), '€1,234.56');
  assert.equal(money(-123456, 'GBP'), '-£1,234.56');
  assert.equal(money(123456, 'CAD'), 'CA$1,234.56');
  assert.equal(money(123400, 'JPY'), '¥1,234');
  assert.equal(money(123456, 'JPY'), '¥1,234.56');
});

test('timezone list includes UTC, saved aliases and DST-aware international dates', () => {
  const zones = timezoneOptions('US/Eastern');
  assert.ok(zones.includes('US/Eastern'));
  for (const zone of ['UTC', 'America/New_York', 'Asia/Tokyo', 'Europe/London', 'Australia/Sydney']) assert.ok(zones.includes(zone));
  assert.equal(new Set(zones).size, zones.length);
  const instant = new Date('2026-07-01T03:30:00Z');
  assert.equal(dateInZone('America/New_York', instant), '2026-06-30');
  assert.equal(dateInZone('Asia/Tokyo', instant), '2026-07-01');
});
