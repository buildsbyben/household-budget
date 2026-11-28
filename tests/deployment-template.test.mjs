import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runtime } from './auth-runtime.mjs';
const template = JSON.parse(await readFile('wrangler.jsonc', 'utf8'));

test('portable deployment cannot create accounts with its locked default origin, even with a real secret', async () => {
  const r = await runtime({ fresh: true, setupKey: 'Synthetic-installation-key-not-for-hosting-42', envOverrides: template.vars });
  try {
    assert.equal((await r.mf.dispatchFetch(r.origin + '/api/config')).status, 403);
    assert.equal((await r.mf.dispatchFetch(r.origin + '/api/setup', { method: 'POST', headers: { Origin: r.origin, 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
    assert.equal((await r.db.prepare('SELECT count(*) n FROM user').first()).n, 0);
  } finally { await r.mf.dispose(); }
});

test('an empty deploy-button secret fails closed even after the correct origin is configured', async () => {
  const r = await runtime({ fresh: true, envOverrides: { AUTH_SECRET: '' } });
  try {
    for (const path of ['/api/config', '/api/session', '/api/budget']) {
      const response = await r.mf.dispatchFetch(r.origin + path);
      assert.equal(response.status, 503);
      assert.equal(response.headers.get('cache-control'), 'no-store');
    }
    assert.equal((await r.db.prepare('SELECT count(*) n FROM user').first()).n, 0);
  } finally { await r.mf.dispose(); }
});

test('remote setup rejects unfinished templates and ambiguous database bindings before inspecting or changing resources', async () => {
  const { setupOrigin } = await import('../scripts/installation-config.mjs');
  const valid = { vars: { APP_ORIGIN: 'https://synthetic-household.synthetic.workers.dev' }, d1_databases: [{ binding: 'DB', database_id: '11111111-2222-4333-8444-555555555555' }] };
  assert.equal(setupOrigin(valid), valid.vars.APP_ORIGIN);
  assert.throws(() => setupOrigin(template));
  for (const origin of ['https://configure-before-use.invalid', 'https://budget.YOUR_SUBDOMAIN.workers.dev', 'http://budget.example.org', 'https://budget.example.org/path', 'https://budget.example.org/', 'https://user:pass@budget.example.org']) {
    assert.throws(() => setupOrigin({ ...valid, vars: { APP_ORIGIN: origin } }));
  }
  for (const bindings of [[], [{ binding: 'DB' }], [{ binding: 'DB', database_id: 'REPLACE_WITH_YOUR_STAGING_D1_ID' }], [valid.d1_databases[0], valid.d1_databases[0]]]) {
    assert.throws(() => setupOrigin({ ...valid, d1_databases: bindings }));
  }
  assert.throws(() => setupOrigin({ ...valid, vars: { ...valid.vars, DEMO_MODE: 'true' } }));
});
