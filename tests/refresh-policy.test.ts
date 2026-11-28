import test from 'node:test';
import assert from 'node:assert/strict';
import { refreshDelay } from '../src/shared/refresh-policy.ts';

test('idle refresh bounds one-hour unattended traffic while active use remains prompt', () => {
  let last = 0, polls = 0;
  for (let now = 15000; now <= 3600000; now += 15000) {
    if (now - last >= refreshDelay(now)) { polls++; last = now; }
  }
  assert.equal(polls, 18);
  assert.equal(refreshDelay(0), 15000);
  assert.equal(refreshDelay(60_000), 60_000);
  assert.equal(refreshDelay(300_000), 300_000);
});
test('background failure retries back off with a five-minute ceiling', () => {
  assert.deepEqual([0,1,2,3,4,5,20].map(n => refreshDelay(0,n)), [15000,30000,60000,120000,240000,300000,300000]);
  assert.equal(refreshDelay(300000,1),300000);
});
