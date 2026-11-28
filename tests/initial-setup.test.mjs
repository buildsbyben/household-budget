import test from 'node:test';
import assert from 'node:assert/strict';
import { runtime } from './auth-runtime.mjs';
const setupKey = 'Synthetic-installation-key-not-for-any-hosted-app-42';
const password = 'Synthetic-owner-password-42';
const payload = () => ({ setupKey, username: 'New.Owner', password, currency: 'EUR', timezone: 'Europe/Berlin', members: [{ username: 'Alex', password: 'Synthetic-member-password-42' }] });
async function fixture(options = {}) {
  const r = await runtime({ fresh: true, setupKey, ...options });
  r.req = (path, body, headers = {}) => r.mf.dispatchFetch(r.origin + path, { method: body === undefined ? 'GET' : 'POST', headers: { Origin: r.origin, 'Content-Type': 'application/json', ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  r.count = async table => (await r.db.prepare(`SELECT count(*) n FROM ${table}`).first()).n;
  return r;
}
test('empty installs advertise first-start setup but do not expose the installer key; setup is same-origin and key protected', async () => {
  const r = await fixture(); try {
    const response = await r.req('/api/config'), config = await response.json();
    assert.equal(config.setupRequired, true); assert.equal(response.headers.get('cache-control'), 'no-store'); assert.ok(!JSON.stringify(config).includes(setupKey));
    for (const body of [{ ...payload(), setupKey: '' }, { ...payload(), setupKey: 'wrong' }]) assert.equal((await r.req('/api/setup', body)).status, 403);
    assert.equal((await r.req('/api/setup', payload(), { Origin: 'https://evil.test' })).status, 403);
    assert.equal((await r.mf.dispatchFetch('https://other.test/api/setup', { method: 'POST', headers: { Origin: 'https://other.test', 'Content-Type': 'application/json' }, body: JSON.stringify(payload()) })).status, 403);
    assert.equal((await r.req('/api/users')).status, 401); assert.equal((await r.req('/api/budget')).status, 401);
    assert.equal((await r.req('/api/setup', { ...payload(), username: 'x'.repeat(4200) })).status, 413);
    assert.equal(await r.count('user'), 0); assert.equal(await r.count('account'), 0);
  } finally { await r.mf.dispose(); }
});
test('owner/member credentials and preferences commit atomically; real library sign-in works and repeat claims are closed', async () => {
  const r = await fixture(); try {
    const created = await r.req('/api/setup', { ...payload(), role: 'user', id: 'spoofed', budget: { injected: true } }); assert.equal(created.status, 201, await created.text());
    assert.equal((await (await r.req('/api/config')).json()).setupRequired, false);
    assert.equal(await r.count('user'), 2); assert.equal(await r.count('account'), 2); assert.equal(await r.count('session'), 0);
    assert.equal((await r.db.prepare("SELECT COUNT(*) n FROM user WHERE role='admin'").first()).n, 1);
    const owner = await r.db.prepare("SELECT id,username,displayUsername FROM user WHERE role='admin'").first(); assert.equal(owner.username, 'new.owner'); assert.equal(owner.displayUsername, 'New.Owner'); assert.notEqual(owner.id, 'spoofed');
    const row = await r.db.prepare('SELECT document,updated_by,version FROM household_budget').first(), budget = JSON.parse(row.document);
    assert.equal(row.updated_by, owner.id); assert.equal(row.version, 1); assert.equal(budget.currency, 'EUR'); assert.equal(budget.timezone, 'Europe/Berlin'); assert.deepEqual(budget.lines, []); assert.deepEqual(budget.transactions, []);
    assert.equal(await r.count('budget_revision'), 1); assert.equal(await r.count('budget_backup'), 1);
    const hashes = await r.db.prepare('SELECT password FROM account').all(); assert.ok(hashes.results.every(a => a.password.includes(':') && a.password !== password));
    for (const [username, pass] of [['NEW.OWNER', password], ['alex', 'Synthetic-member-password-42']]) {
      const login = await r.req('/api/auth/sign-in/username', { username, password: pass }); assert.equal(login.status, 200);
      const cookie = login.headers.getSetCookie().map(s => s.split(';')[0]).join('; ');
      const saved = await r.req('/api/budget', undefined, { Cookie: cookie });
      if (username === 'alex') { assert.equal(saved.status, 403); assert.equal((await (await r.req('/api/session', undefined, { Cookie: cookie })).json()).user.passwordChangeRequired, true); }
      else { assert.equal(saved.status, 200); assert.equal((await saved.json()).budget.timezone, 'Europe/Berlin'); }
    }
    const before = (await r.db.prepare('SELECT id,password FROM account ORDER BY id').all()).results;
    assert.equal((await r.req('/api/setup', { ...payload(), password: 'Replacement-not-allowed-42' })).status, 409);
    assert.deepEqual((await r.db.prepare('SELECT id,password FROM account ORDER BY id').all()).results, before);
  } finally { await r.mf.dispose(); }
});
test('server validates usernames, password lengths, distinct members, preferences and member count before creating anything', async () => {
  const r = await fixture(); try {
    const invalid = [{ username: '<bad>' }, { password: 'short' }, { members: [{ username: 'new.owner', password }] }, { members: [{ username: 'Alex', password }, { username: 'ALEX', password }] }, { currency: 'XXX' }, { timezone: 'not/a/zone' }, { members: new Array(6).fill({ username: 'alex', password }) }];
    for (const fields of invalid) {
      // Reset only the synthetic setup limiter so every validation branch is reached.
      await r.db.prepare('DELETE FROM login_attempt').run();
      const response = await r.req('/api/setup', { ...payload(), ...fields }); assert.equal(response.status, 400, await response.text());
      assert.equal(await r.count('user'), 0); assert.equal(await r.count('account'), 0); assert.equal(await r.count('household_budget'), 0);
    }
  } finally { await r.mf.dispose(); }
});
test('concurrent initial claims have exactly one winner and leave no orphan/second-owner accounts', async () => {
  const r = await fixture(); try {
    const responses = await Promise.all([r.req('/api/setup', payload()), r.req('/api/setup', { ...payload(), username: 'Other.Owner', members: [] })]);
    assert.deepEqual(responses.map(x => x.status).sort(), [201, 409]);
    assert.equal((await r.db.prepare("SELECT COUNT(*) n FROM user WHERE role='admin'").first()).n, 1);
    assert.equal(await r.count('user'), await r.count('account')); assert.equal(await r.count('household_budget'), 1); assert.equal(await r.count('budget_revision'), 1);
    assert.deepEqual((await r.db.prepare('PRAGMA foreign_key_check').all()).results, []);
  } finally { await r.mf.dispose(); }
});
test('late budget failure rolls back every new account and credential and allows a corrected retry', async () => {
  const r = await fixture(); try {
    await r.db.exec("CREATE TRIGGER reject_setup_budget BEFORE INSERT ON household_budget BEGIN SELECT RAISE(ABORT, 'synthetic-failure'); END;");
    const failed = await r.req('/api/setup', payload()); assert.equal(failed.status, 503); assert.ok(!(await failed.text()).includes('synthetic-failure'));
    for (const table of ['user', 'account', 'household_budget', 'budget_revision', 'budget_backup']) assert.equal(await r.count(table), 0);
    assert.equal((await (await r.req('/api/config')).json()).setupRequired, true);
    await r.db.exec('DROP TRIGGER reject_setup_budget'); assert.equal((await r.req('/api/setup', payload())).status, 201);
  } finally { await r.mf.dispose(); }
});
test('existing installs and demo stay closed; missing installer secret fails closed without exposing sign-up', async () => {
  for (const options of [{ fresh: false }, { demo: true }, { setupKey: undefined }]) {
    const r = await fixture(options); try {
      if (!options.demo) assert.equal((await (await r.req('/api/config')).json()).setupRequired, options.fresh === false ? false : true);
      const response = await r.req('/api/setup', payload()); assert.equal(response.status, options.fresh === false ? 409 : 503);
      assert.equal(await r.count('user'), options.fresh === false ? 1 : 0);
    } finally { await r.mf.dispose(); }
  }
});
test('authorized setup hashing attempts are limited in D1 before expensive account creation', async () => {
  const r = await fixture(); try {
    for (let i = 0; i < 5; i++) assert.equal((await r.req('/api/setup', { ...payload(), password: 'short' })).status, 400);
    assert.equal((await r.req('/api/setup', payload())).status, 429); assert.equal(await r.count('user'), 0);
  } finally { await r.mf.dispose(); }
});
