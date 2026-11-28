import test from 'node:test';
import assert from 'node:assert/strict';
import { runtime } from './auth-runtime.mjs';

test('expired login cleanup uses a range index and preserves active rate limits', async () => {
  const { mf, db } = await runtime({ fresh: true });
  try {
    // Measure the old plan and additive migration on the same disposable fixture.
    await db.exec('DROP INDEX login_attempt_window_idx');
    await db.prepare(`WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<1010)
      INSERT INTO login_attempt SELECT 'fixture-'||x, CASE WHEN x<=10 THEN 1 ELSE 100 END, 3 FROM n`).run();
    const before = await db.prepare('SELECT key FROM login_attempt WHERE window < 50').all();
    await db.exec('CREATE INDEX login_attempt_window_idx ON login_attempt(window)');
    const after = await db.prepare('SELECT key FROM login_attempt WHERE window < 50').all();
    const plan = await db.prepare('EXPLAIN QUERY PLAN DELETE FROM login_attempt WHERE window < 50').all();
    assert.match(JSON.stringify(plan.results), /SEARCH.*login_attempt.*login_attempt_window_idx/);
    const removed = await db.prepare('DELETE FROM login_attempt WHERE window < 50').run();
    assert.equal(removed.meta.changes,10);
    assert.equal((await db.prepare('SELECT count(*) n FROM login_attempt WHERE window=100 AND count=3').first()).n,1000);
    assert.deepEqual(after.results.map(r=>r.key).sort(),before.results.map(r=>r.key).sort());
    // Local D1 metrics are regression evidence, not a hosted billing benchmark.
    console.log('Synthetic login cleanup measurement', JSON.stringify({ before: before.meta, after: after.meta, deletion: removed.meta }));
    assert.ok(after.meta.rows_read < before.meta.rows_read);
  } finally { await mf.dispose(); }
});
