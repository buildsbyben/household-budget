import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runtime } from './auth-runtime.mjs';
import { ownerSQL } from '../scripts/owner-sql.mjs';
const initial = 'Synthetic-initial-member-password-42', personal = 'Synthetic-personal-member-password-42';
async function fixture(options) {
  const r = await runtime(options); let ip = 1;
  r.req = (path, body, cookie = '') => r.mf.dispatchFetch(r.origin + path, { method: body === undefined ? 'GET' : 'POST', headers: { Origin: r.origin, 'Content-Type': 'application/json', 'cf-connecting-ip': `192.0.2.${ip++}`, Cookie: cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  r.login = async (username, password) => { const response = await r.req('/api/auth/sign-in/username', { username, password }); assert.equal(response.status, 200); return response.headers.getSetCookie().map(s => s.split(';')[0]).join('; '); };
  r.owner = await r.login('owner', 'Synthetic-owner-password-42');
  r.add = async () => { assert.equal((await r.req('/api/users', { username: 'New.Member', password: initial, passwordChangeRequired: false }, r.owner)).status, 201); return (await r.db.prepare("SELECT id FROM user WHERE username='new.member'").first()).id; };
  r.session = async cookie => (await (await r.req('/api/session', undefined, cookie)).json()).user;
  r.change = cookie => r.req('/api/auth/change-password', { currentPassword: initial, newPassword: personal, revokeOtherSessions: true }, cookie);
  return r;
}
test('initial member login is restricted until a different password is saved; every session is revoked and explicit second login is required', async () => {
  const r = await fixture(); try {
    const id = await r.add(), first = await r.login('new.member', initial), second = await r.login('NEW.MEMBER', initial);
    assert.equal((await r.session(r.owner)).passwordChangeRequired, false); assert.equal((await r.session(first)).passwordChangeRequired, true);
    for (const path of ['/api/budget', '/api/budget/revisions', '/api/budget/revisions/1', '/api/budget/backups', '/api/budget/backups/weekly/2026-11/2026-11-01']) {
      const response = await r.req(path, undefined, first); assert.equal(response.status, 403); assert.equal((await response.json()).passwordChangeRequired, true);
    }
    assert.equal((await r.req('/api/budget', { expectedVersion: 0 }, first)).status, 403);
    for (const fields of [{ currentPassword: initial, newPassword: initial }, { currentPassword: initial, newPassword: initial.replace('S', 'Ｓ') }, { currentPassword: initial, newPassword: 'short' }, { currentPassword: 'Wrong-initial-password', newPassword: personal }]) assert.ok((await r.req('/api/auth/change-password', fields, first)).status >= 400);
    assert.equal((await r.session(first)).passwordChangeRequired, true);
    const changed = await r.change(first); assert.equal(changed.status, 200); assert.ok(!changed.headers.get('set-cookie')?.includes('session_token='));
    assert.equal((await r.db.prepare('SELECT count(*) n FROM session WHERE userId=?').bind(id).first()).n, 0);
    assert.equal((await r.req('/api/session', undefined, first)).status, 401); assert.equal((await r.req('/api/session', undefined, second)).status, 401);
    assert.equal((await r.req('/api/auth/sign-in/username', { username: 'new.member', password: initial })).status, 401);
    const current = await r.login('new.member', personal); assert.equal((await r.session(current)).passwordChangeRequired, false);
    assert.equal((await r.req('/api/budget', undefined, current)).status, 200);
    assert.equal((await r.req('/api/auth/change-password', { currentPassword: initial, newPassword: personal }, first)).status, 401);
  } finally { await r.mf.dispose(); }
});
test('admin-reset passwords re-arm member onboarding atomically and sign out completed members', async () => {
  const r = await fixture(); try {
    const id = await r.add(), first = await r.login('new.member', initial); assert.equal((await r.change(first)).status, 200);
    const complete = await r.login('new.member', personal);
    const replacement = 'Synthetic-admin-reset-password-42';
    assert.equal((await r.req(`/api/users/${id}/password`, { password: replacement }, r.owner)).status, 200);
    assert.equal((await r.req('/api/session', undefined, complete)).status, 401);
    const resetLogin = await r.login('new.member', replacement); assert.equal((await r.session(resetLogin)).passwordChangeRequired, true);
    assert.equal((await r.req('/api/budget', undefined, resetLogin)).status, 403);
    assert.equal((await r.req('/api/auth/change-password', { currentPassword: replacement, newPassword: personal }, resetLogin)).status, 200);
    assert.equal((await r.session(await r.login('new.member', personal))).passwordChangeRequired, false);
  } finally { await r.mf.dispose(); }
});
test('failed self-service password writes preserve the initial credential, restricted flag and session for retry', async () => {
  const r = await fixture(); try {
    const id = await r.add(), cookie = await r.login('new.member', initial);
    const before = await r.db.prepare('SELECT password FROM account WHERE userId=?').bind(id).first();
    await r.db.exec("CREATE TRIGGER fail_member_change BEFORE UPDATE OF password ON account BEGIN SELECT RAISE(ABORT, 'synthetic-change-failure'); END;");
    assert.ok((await r.change(cookie)).status >= 400);
    assert.equal((await r.session(cookie)).passwordChangeRequired, true);
    assert.deepEqual(await r.db.prepare('SELECT password FROM account WHERE userId=?').bind(id).first(), before);
    await r.db.exec('DROP TRIGGER fail_member_change'); assert.equal((await r.change(cookie)).status, 200);
  } finally { await r.mf.dispose(); }
});
test('failure to re-arm an admin reset rolls back the password replacement and session revocation', async () => {
  const r = await fixture(); try {
    const id = await r.add(), first = await r.login('new.member', initial); assert.equal((await r.change(first)).status, 200);
    const current = await r.login('new.member', personal), before = await r.db.prepare('SELECT password FROM account WHERE userId=?').bind(id).first();
    await r.db.exec("CREATE TRIGGER fail_reset_flag BEFORE UPDATE OF must_change_password ON user WHEN NEW.must_change_password=1 BEGIN SELECT RAISE(ABORT, 'synthetic-reset-failure'); END;");
    assert.equal((await r.req(`/api/users/${id}/password`, { password: 'Another-synthetic-reset-password-42' }, r.owner)).status, 503);
    assert.deepEqual(await r.db.prepare('SELECT password FROM account WHERE userId=?').bind(id).first(), before);
    assert.equal((await r.session(current)).passwordChangeRequired, false);
    await r.db.exec('DROP TRIGGER fail_reset_flag');
  } finally { await r.mf.dispose(); }
});
test('migration preserves established members, password hashes and sessions without retroactive onboarding', async () => {
  const r = await fixture({ onboarding: false }); try {
    await r.db.exec((await ownerSQL('init', 'legacy', initial)).replace("'admin',0)", "'user',0)").replaceAll('\n', ' '));
    const current = await r.login('legacy', initial), before = (await r.db.prepare('SELECT userId,password FROM account ORDER BY userId').all()).results;
    await r.db.exec((await readFile('migrations/0005_member_onboarding.sql', 'utf8')).replace(/^--.*$/gm, '').replaceAll('\n', ' '));
    assert.equal((await r.session(current)).passwordChangeRequired, false); assert.equal((await r.req('/api/budget', undefined, current)).status, 200);
    assert.deepEqual((await r.db.prepare('SELECT userId,password FROM account ORDER BY userId').all()).results, before);
    const id = await r.add(); assert.equal((await r.db.prepare('SELECT must_change_password n FROM user WHERE id=?').bind(id).first()).n, 1);
  } finally { await r.mf.dispose(); }
});
test('pending members may sign out but disabled members cannot complete password onboarding', async () => {
  const r = await fixture(); try {
    const id = await r.add(), first = await r.login('new.member', initial);
    assert.equal((await r.req('/api/auth/sign-out', {}, first)).status, 200); assert.equal((await r.req('/api/session', undefined, first)).status, 401);
    const again = await r.login('new.member', initial); assert.equal((await r.req(`/api/users/${id}/disabled`, { disabled: true }, r.owner)).status, 200);
    assert.ok((await r.change(again)).status >= 400); assert.equal((await r.db.prepare('SELECT must_change_password n FROM user WHERE id=?').bind(id).first()).n, 1);
  } finally { await r.mf.dispose(); }
});
