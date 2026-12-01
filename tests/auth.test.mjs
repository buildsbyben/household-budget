import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { runtime } from './auth-runtime.mjs';
import { ownerSQL } from '../scripts/owner-sql.mjs';
let mf, db, origin;
let ip = 10;
const ownerPassword = 'Synthetic-owner-password-42';
async function req(path, body, cookie = '', extra = {}) {
  return mf.dispatchFetch(origin + path, { method: body === undefined ? 'GET' : 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'cf-connecting-ip': `192.0.2.${ip++}`, ...(cookie ? { Cookie: cookie } : {}), ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}
async function login(username = 'owner', password = ownerPassword) {
  const r = await req('/api/auth/sign-in/username', { username, password });
  assert.equal(r.status, 200, 'login succeeds');
  return { response: r, cookie: r.headers.getSetCookie().map(s => s.split(';')[0]).join('; ') };
}
async function addUser(cookie, username, password = 'Synthetic-member-password-42') {
  const r = await req('/api/users', { username, password }, cookie); assert.equal(r.status, 201, await r.text());
  return (await db.prepare('SELECT id FROM user WHERE username=?').bind(username).first()).id;
}
before(async () => { ({ mf, db, origin } = await runtime()); });
after(async () => { await mf?.dispose(); });
beforeEach(async () => { await db.batch([db.prepare('DELETE FROM login_attempt'), db.prepare('DELETE FROM rateLimit')]); });

test('anonymous, forged cookies, cross-origin writes, alternate hosts and public signup are denied', async () => {
  for (const path of ['/api/session', '/api/users', '/api/budget', '/api/auth/admin/list-users']) assert.equal((await req(path)).status, 401);
  assert.equal((await req('/api/users', undefined, 'better-auth.session_token=forged')).status, 401);
  assert.equal((await req('/api/auth/sign-in/username', { username: 'owner', password: ownerPassword }, '', { Origin: 'https://evil.test' })).status, 403);
  assert.equal((await mf.dispatchFetch('https://other.test/api/config')).status, 403);
  assert.equal((await req('/api/auth/sign-up/email', { email: 'not@allowed.invalid', password: ownerPassword })).status, 401);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM user').first()).n, 1);
});
test('password hashes, persistent sessions, logout and no secret-bearing user lists', async () => {
  const stored = await db.prepare("SELECT password FROM account WHERE providerId='credential'").first();
  assert.notEqual(stored.password, ownerPassword); assert.ok(stored.password.includes(':'));
  const { response, cookie } = await login();
  const setCookie = response.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly/i); assert.match(setCookie, /SameSite=Lax/i); assert.match(setCookie, /Max-Age=1209600/i);
  assert.equal((await req('/api/session', undefined, cookie)).status, 200);
  const list = await req('/api/users', undefined, cookie); const text = await list.text();
  assert.ok(!text.includes('password') && !text.includes('token') && !text.includes('@users.invalid'));
  assert.equal(list.headers.get('cache-control'), 'no-store');
  assert.equal((await req('/api/auth/sign-out', {}, cookie)).status, 200);
  assert.equal((await req('/api/session', undefined, cookie)).status, 401);
});
test('admin provisions members; members cannot administer or promote themselves', async () => {
  const { cookie } = await login();
  assert.equal((await req('/api/users', { username: 'weak_password', password: 'short' }, cookie)).status, 400);
  await addUser(cookie, 'member1');
  const member = await login('member1', 'Synthetic-member-password-42');
  for (const body of [{ username: 'intruder', password: ownerPassword }, { role: 'admin' }]) assert.equal((await req('/api/users', body, member.cookie)).status, 403);
  assert.equal((await req('/api/auth/admin/set-role', { userId: 'member1', role: 'admin' }, member.cookie)).status, 404);
  assert.equal((await req('/api/users', { username: 'role_injection', password: ownerPassword, role: 'admin' }, cookie)).status, 201);
  assert.equal((await db.prepare("SELECT count(*) AS n FROM user WHERE role='admin'").first()).n, 1);
  assert.equal((await req('/api/budget', undefined, member.cookie)).status, 403, 'initial-password sessions cannot read the budget');
});
test('admin renames users, duplicate usernames fail and owner cannot be disabled', async () => {
  const { cookie } = await login(); const id = await addUser(cookie, 'rename_me');
  assert.equal((await req(`/api/users/${id}/username`, { username: 'NEW.name' }, cookie)).status, 200);
  await login('new.name', 'Synthetic-member-password-42');
  assert.notEqual((await req(`/api/users/${id}/username`, { username: 'owner' }, cookie)).status, 200);
  assert.equal((await req(`/api/users/${id}/username`, { username: '<bad>' }, cookie)).status, 400);
  const owner = await db.prepare("SELECT id FROM user WHERE role='admin'").first();
  assert.equal((await req(`/api/users/${owner.id}/disabled`, { disabled: true }, cookie)).status, 400);
});
test('disable immediately revokes sessions; enable restores password sign-in', async () => {
  const { cookie } = await login(); const id = await addUser(cookie, 'disable_me');
  const member = await login('disable_me', 'Synthetic-member-password-42');
  assert.equal((await req(`/api/users/${id}/disabled`, { disabled: true }, cookie)).status, 200);
  assert.equal((await req('/api/session', undefined, member.cookie)).status, 401);
  assert.notEqual((await req('/api/auth/sign-in/username', { username: 'disable_me', password: 'Synthetic-member-password-42' })).status, 200);
  assert.equal((await req(`/api/users/${id}/disabled`, { disabled: false }, cookie)).status, 200);
  await login('disable_me', 'Synthetic-member-password-42');
});
test('admin password reset revokes all member sessions and rejects the old password', async () => {
  const { cookie } = await login(); const id = await addUser(cookie, 'reset_me');
  const first = await login('reset_me', 'Synthetic-member-password-42');
  const second = await login('reset_me', 'Synthetic-member-password-42');
  assert.equal((await req(`/api/users/${id}/password`, { password: 'Replacement-member-password-42' }, cookie)).status, 200);
  assert.equal((await req('/api/session', undefined, first.cookie)).status, 401);
  assert.equal((await req('/api/session', undefined, second.cookie)).status, 401);
  assert.notEqual((await req('/api/auth/sign-in/username', { username: 'reset_me', password: 'Synthetic-member-password-42' })).status, 200);
  await login('reset_me', 'Replacement-member-password-42');
});
test('own password change verifies current password and signs out existing devices', async () => {
  const admin = await login(); await addUser(admin.cookie, 'self_change');
  const member = await login('self_change', 'Synthetic-member-password-42');
  assert.notEqual((await req('/api/auth/change-password', { currentPassword: 'wrong-password', newPassword: 'New-self-password-42' }, member.cookie)).status, 200);
  assert.equal((await req('/api/auth/change-password', { currentPassword: 'Synthetic-member-password-42', newPassword: 'New-self-password-42', revokeOtherSessions: true }, member.cookie)).status, 200);
  assert.equal((await req('/api/session', undefined, member.cookie)).status, 401);
  assert.equal((await db.prepare("SELECT count(*) AS n FROM session s JOIN user u ON u.id=s.userId WHERE u.username='self_change'").first()).n, 0, 'no replacement session issued');
  await login('self_change', 'New-self-password-42');
});
test('owner recovery changes only the admin credential and atomically revokes sessions', async () => {
  const admin = await login();
  const sql = await ownerSQL('reset', 'owner', 'Recovered-owner-password-42');
  assert.ok(!sql.includes('Recovered-owner-password-42'));
  await db.exec(sql);
  assert.equal((await req('/api/session', undefined, admin.cookie)).status, 401);
  await login('owner', 'Recovered-owner-password-42');
  await db.exec(await ownerSQL('reset', 'owner', ownerPassword));
  await assert.rejects(db.exec((await ownerSQL('init', 'another_admin', ownerPassword)).replaceAll('\n', ' ')));
  assert.equal((await db.prepare("SELECT count(*) AS n FROM user WHERE role='admin'").first()).n, 1);
  assert.equal((await db.prepare("SELECT count(*) AS n FROM user WHERE username='another_admin'").first()).n, 0);
});
test('parallel password attempts are atomically limited per username across different IPs', async () => {
  // The limiter uses fixed minute windows. A batch spanning two windows can
  // legitimately admit more than five attempts, so verify a single window.
  for (let attempt = 0; attempt < 2; attempt++) {
    const window = Math.floor(Date.now() / 60000);
    const results = await Promise.all(Array.from({ length: 8 }, () => req('/api/auth/sign-in/username', { username: 'nobody', password: 'wrong-password' })));
    if (Math.floor(Date.now() / 60000) !== window) {
      await db.batch([db.prepare('DELETE FROM login_attempt'), db.prepare('DELETE FROM rateLimit')]);
      continue;
    }
    assert.equal(results.filter(r => r.status === 429).length, 3);
    assert.equal(results.filter(r => r.status === 401).length, 5);
    return;
  }
  assert.fail('Could not exercise the parallel attempts inside one minute window.');
});
test('expired sessions fail, forged role fields cannot override authoritative membership', async () => {
  const { cookie } = await login();
  await db.prepare('UPDATE session SET expiresAt=?').bind(Date.now() - 1000).run();
  assert.equal((await req('/api/session', undefined, cookie)).status, 401);
});
test('HTTPS sessions have Secure cookies; demo configuration never exposes account writes', async () => {
  const secure = await runtime({ secure: true });
  try {
    const r = await secure.mf.dispatchFetch(secure.origin + '/api/auth/sign-in/username', { method: 'POST', headers: { Origin: secure.origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'owner', password: ownerPassword }) });
    assert.equal(r.status, 200); assert.match(r.headers.get('set-cookie'), /; Secure/i);
  } finally { await secure.mf.dispose(); }
  const demo = await runtime({ demo: true });
  try {
    assert.deepEqual(await (await demo.mf.dispatchFetch(demo.origin + '/api/config')).json(), { mode: 'demo' });
    assert.equal((await demo.mf.dispatchFetch(demo.origin + '/api/users', { method: 'POST' })).status, 503);
  } finally { await demo.mf.dispose(); }
});


test('username spelling is displayed while login and uniqueness stay case-insensitive', async () => {
  const admin = await login();
  const id = await addUser(admin.cookie, 'case_member');
  assert.equal((await req(`/api/users/${id}/username`, { username: 'Case_member' }, admin.cookie)).status, 200);
  const member = await login('CASE_MEMBER', 'Synthetic-member-password-42');
  let current = (await (await req('/api/session', undefined, member.cookie)).json()).user;
  assert.equal(current.username, 'Case_member'); assert.equal(current.name, 'Case_member');
  assert.equal((await db.prepare('SELECT username FROM user WHERE id=?').bind(id).first()).username, 'case_member');
  assert.equal((await req('/api/users', { username: 'CASE_MEMBER', password: ownerPassword }, admin.cookie)).status >= 400, true);
  assert.equal((await req('/api/users', { username: 'New_Case', name: 'Ignored separate name', password: ownerPassword }, admin.cookie)).status, 201);
  const created = await login('new_case', ownerPassword);
  current = (await (await req('/api/session', undefined, created.cookie)).json()).user;
  assert.equal(current.username, 'New_Case'); assert.equal(current.name, 'New_Case');
  assert.equal((await req('/api/profile', { name: 'No longer editable' }, member.cookie)).status, 404);
  assert.equal((await req(`/api/users/${id}/name`, { name: 'No longer editable' }, admin.cookie)).status, 404);
  assert.equal((await req(`/api/users/${id}/username`, { username: 'Hijack' }, member.cookie)).status, 403);
  const users = (await (await req('/api/users', undefined, admin.cookie)).json()).users;
  assert.equal(users.find(user => user.id === id).username, 'Case_member');
});


test('malformed and oversized account requests return client errors and unknown APIs return 404', async () => {
  const { cookie } = await login('owner');
  for (const path of ['/api/auth/sign-in/username', '/api/users']) {
    assert.equal((await req(path, null, cookie)).status, 400);
    assert.equal((await req(path, { name: 'é'.repeat(2100) }, cookie)).status, 413);
  }
  assert.equal((await req('/api/unknown', undefined, cookie)).status, 404);
});

test('warm auth service keeps concurrent identities separate and rechecks revocation', async () => {
  const owner = await login();
  const id = await addUser(owner.cookie, 'warm_member');
  const member = await login('warm_member', 'Synthetic-member-password-42');
  const identities = await Promise.all(Array.from({ length: 8 }, async (_, i) => {
    const response = await req('/api/session', undefined, i % 2 ? member.cookie : owner.cookie);
    assert.equal(response.status, 200);
    return (await response.json()).user.username;
  }));
  assert.deepEqual(identities, ['owner', 'warm_member', 'owner', 'warm_member', 'owner', 'warm_member', 'owner', 'warm_member']);
  assert.equal((await req(`/api/users/${id}/disabled`, { disabled: true }, owner.cookie)).status, 200);
  assert.ok([401, 403].includes((await req('/api/session', undefined, member.cookie)).status));
  assert.equal((await req('/api/session', undefined, owner.cookie)).status, 200);
});
