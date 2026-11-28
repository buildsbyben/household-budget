import test from 'node:test';
import assert from 'node:assert/strict';
import { itemLocation, parseNavigation } from '../src/shared/navigation.ts';
import type { Budget } from '../src/shared/budget.ts';
function fixture(): Budget {
  return { schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 30, activeMonth: '2026-11',
    lines: [{ id: 'food / #? ✓', name: 'Food', section: 'Spending', group: '', favorite: false, carryover: false, openingCents: 0, startMonth: '2026-01' }],
    plans: { '2026-10': {}, '2026-11': {} }, transactions: [] };
}
test('item links round-trip stable IDs and selected months without changing data', () => {
  const budget = fixture(), before = structuredClone(budget);
  assert.deepEqual(parseNavigation(itemLocation(budget.lines[0].id, '2026-10'), budget), { tab: 'budget', settingsPage: 'menu', detailId: budget.lines[0].id, detailMonth: '2026-10' });
  assert.deepEqual(budget, before);
});
test('missing items and invalid, unknown or unopened months fall back to Budget', () => {
  const budget = fixture();
  for (const hash of ['#/budget/item/missing?month=2026-11', '#/budget/item/%ZZ?month=2026-11', itemLocation(budget.lines[0].id,'2026-13'), itemLocation(budget.lines[0].id,'2027-01'), itemLocation(budget.lines[0].id,'2025-01'), itemLocation(budget.lines[0].id,'')]) {
    assert.deepEqual(parseNavigation(hash,budget), { tab: 'budget', settingsPage: 'menu' });
  }
  budget.plans['2027-01'] = {}; // Saved future plans must not bypass month setup/closeout.
  assert.equal(parseNavigation(itemLocation(budget.lines[0].id,'2027-01'),budget).detailId, undefined);
});
test('closed month links retain snapshots and do not reopen months', () => {
  const budget=fixture();budget.monthClosures={'2026-10':{closedAt:'2026-11-01',incomeBasis:'planned',surplusCents:0,templatePlan:{}}};
  assert.equal(parseNavigation(itemLocation(budget.lines[0].id,'2026-10'),budget).detailMonth,'2026-10');
  assert.equal(budget.activeMonth,'2026-11');
});
test('existing Settings child and tab links remain supported', () => {
  assert.deepEqual(parseNavigation('#/settings/preferences',fixture()),{tab:'settings',settingsPage:'preferences'});
  assert.deepEqual(parseNavigation('#/transactions',fixture()),{tab:'transactions',settingsPage:'menu'});
});


test('member Settings links resolve only to Profile; admin and demo routes remain intact', () => {
  for (const page of ['', '/balances', '/organization', '/profile', '/preferences', '/export', '/users', '/onboarding']) {
    assert.deepEqual(parseNavigation(`#/settings${page}`, fixture(), false), { tab: 'settings', settingsPage: 'profile' });
  }
  assert.equal(parseNavigation('#/settings/organization', fixture(), true).settingsPage, 'organization');
  assert.deepEqual(parseNavigation('#/transactions', fixture(), false), { tab: 'transactions', settingsPage: 'menu' });
  assert.equal(parseNavigation(itemLocation(fixture().lines[0].id, '2026-11'), fixture(), false).detailId, fixture().lines[0].id);
});

test('account balances is a reloadable Settings destination', () => {
  assert.deepEqual(parseNavigation('#/settings/balances', fixture()), { tab: 'settings', settingsPage: 'balances' });
});
