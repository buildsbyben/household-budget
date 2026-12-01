import test from 'node:test';
import assert from 'node:assert/strict';
import { dateInZone, monthInZone, monthLabel } from '../src/shared/budget.ts';
import { validTimezone } from '../src/shared/calendar-format.ts';

test('reused calendar formatters preserve zone, date boundary and DST behavior', () => {
  for (let i = 0; i < 3; i++) {
    const boundary = new Date('2026-12-01T01:00:00Z');
    assert.equal(dateInZone('America/Chicago', boundary), '2026-11-30');
    assert.equal(dateInZone('Asia/Tokyo', boundary), '2026-12-01');
    assert.equal(monthInZone('America/Chicago', boundary), '2026-11');
    assert.equal(monthInZone('UTC', boundary), '2026-12');
    assert.equal(dateInZone('America/Chicago', new Date('2026-03-08T07:59:00Z')), '2026-03-08');
    assert.equal(dateInZone('America/Chicago', new Date('2026-03-08T08:01:00Z')), '2026-03-08');
    assert.equal(monthLabel('2026-12'), 'December 2026');
  }
});
test('invalid zones remain rejected and bounded-cache eviction preserves results', () => {
  assert.equal(validTimezone('Not/A_Zone'), false);
  assert.throws(() => dateInZone('Not/A_Zone'));
  for (const zone of Intl.supportedValuesOf('timeZone').slice(0, 40)) assert.equal(validTimezone(zone), true);
  assert.equal(dateInZone('America/Chicago', new Date('2026-12-01T01:00:00Z')), '2026-11-30');
  assert.equal(validTimezone('Not/A_Zone'), false);
});
