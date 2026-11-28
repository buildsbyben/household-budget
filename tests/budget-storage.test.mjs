import { deleteBudgetItem } from '../src/shared/delete-item.ts';
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { runtime } from './auth-runtime.mjs';
import { recordSinglePayment, undoSinglePayment } from '../src/shared/single-payment.ts';
import { recoveryFixture } from './backup-fixture.ts';
import { readFile } from 'node:fs/promises';
import { backupCalendar, backupPath, restoreBudgetMonth } from '../src/shared/backups.ts';
import { closeBudgetMonth, reopenLastBudgetMonth, startBudgetMonth } from '../src/shared/closeout.ts';
let mf, db, origin, owner, member;
const empty = () => ({ schemaVersion: 1, currency: 'USD', timezone: 'UTC', sessionDays: 14, activeMonth: '2026-11', lines: [], plans: { '2026-11': {} }, transactions: [] });
const line = (id = 'salary') => ({ id, name: id, section: 'Income', group: '', favorite: false, carryover: false, openingCents: 0, startMonth: '2026-11' });
async function req(path, body, cookie = '', extra = {}) { return mf.dispatchFetch(origin + path, { method: body === undefined ? 'GET' : 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: cookie, ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); }
async function login(username, password) { const r = await req('/api/auth/sign-in/username', { username, password }); assert.equal(r.status, 200); return r.headers.getSetCookie().map(s => s.split(';')[0]).join('; '); }
async function write(budget, expectedVersion, cookie = owner, operationId = randomUUID()) { return req('/api/budget', { budget, expectedVersion, operationId }, cookie); }
async function save(budget, expectedVersion, cookie = owner, operationId) { const r = await write(budget, expectedVersion, cookie, operationId); assert.equal(r.status, 200, await r.clone().text()); return r.json(); }
before(async () => { ({ mf, db, origin } = await runtime()); owner = await login('owner', 'Synthetic-owner-password-42'); assert.equal((await req('/api/users', { username: 'budget_member', password: 'Synthetic-member-password-42' }, owner)).status, 201); const initial = await login('budget_member', 'Synthetic-member-password-42'); assert.equal((await req('/api/auth/change-password', { currentPassword: 'Synthetic-member-password-42', newPassword: 'Personal-member-password-42' }, initial)).status, 200); member = await login('budget_member', 'Personal-member-password-42'); });
after(async () => { await mf?.dispose(); });
beforeEach(async () => { await db.batch([db.prepare('DELETE FROM household_budget'), db.prepare('DELETE FROM budget_revision'), db.prepare('DELETE FROM budget_backup')]); });

test('version checks remain private and return no document when unchanged', async () => {
  assert.equal((await req('/api/budget', undefined, '', { 'X-Budget-Version': '0' })).status, 401);
  assert.deepEqual(await (await req('/api/budget', undefined, member, { 'X-Budget-Version': '0' })).json(), { unchanged: true, version: 0 });
  await save(empty(), 0);
  const unchanged = await req('/api/budget', undefined, member, { 'X-Budget-Version': '1' });
  assert.equal(unchanged.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await unchanged.json(), { unchanged: true, version: 1 });
  for (const version of ['0', '2', 'invalid']) {
    const changed = await (await req('/api/budget', undefined, member, { 'X-Budget-Version': version })).json();
    assert.equal(changed.version, 1); assert.deepEqual(changed.budget, empty());
  }
});

test('household currency and timezone persist for all supported selections and retain revision history', async () => {
  const initial = { ...empty(), lines: [line()], plans: { '2026-11': { salary: 123456 } } };
  await save(initial, 0);
  let version = 1;
  for (const currency of ['USD', 'EUR', 'GBP', 'JPY', 'CAD']) {
    const next = { ...initial, currency, timezone: 'Asia/Tokyo' };
    await save(next, version++, member);
    assert.deepEqual((await (await req('/api/budget', undefined, owner)).json()).budget, next);
  }
  assert.deepEqual((await (await req('/api/budget/revisions/1', undefined, owner)).json()).budget, initial);
});

test('private shared budget: admin initializes once, household members share reads and edits', async () => {
  assert.equal((await req('/api/budget')).status, 401);
  assert.equal((await req('/api/budget/revisions')).status, 401);
  assert.equal((await write(empty(), 0, '')).status, 401);
  assert.equal((await write(empty(), 0, member)).status, 403);
  assert.deepEqual(await (await req('/api/budget', undefined, member)).json(), { budget: null, version: 0 });
  const initial = empty(); assert.equal((await save(initial, 0)).version, 1);
  const read = await req('/api/budget', undefined, member); assert.equal(read.headers.get('cache-control'), 'no-store'); assert.deepEqual((await read.json()).budget, initial);
  const next = { ...initial, lines: [line()], plans: { '2026-11': { salary: 100000 } } };
  assert.equal((await save(next, 1, member)).version, 2);
  assert.deepEqual((await (await req('/api/budget', undefined, owner)).json()).budget, next);
  assert.equal((await write(empty(), 0)).status, 409);
  const revisions = await (await req('/api/budget/revisions', undefined, member)).json(); assert.deepEqual(revisions.revisions.map(x => x.version), [2, 1]);
  assert.deepEqual((await (await req('/api/budget/revisions/1', undefined, member)).json()).budget, initial);
});
test('concurrent saves produce one winner, one conflict, and an exact atomic history', async () => {
  await save(empty(), 0);
  const a = { ...empty(), timezone: 'America/New_York' }, b = { ...empty(), timezone: 'America/Chicago' };
  const responses = await Promise.all([write(a, 1), write(b, 1, member)]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  const current = await (await req('/api/budget', undefined, owner)).json(); assert.equal(current.version, 2);
  const rows = (await db.prepare('SELECT version,document FROM budget_revision ORDER BY version').all()).results; assert.equal(rows.length, 2); assert.deepEqual(JSON.parse(rows[1].document), current.budget);
});
test('uncertain and concurrent identical saves are idempotent; command identity cannot change data or actor', async () => {
  const operationId = randomUUID(); const payload = { budget: empty(), expectedVersion: 0, operationId };
  const results = await Promise.all([req('/api/budget', payload, owner), req('/api/budget', payload, owner)]);
  for (const result of results) assert.equal(result.status, 200, await result.text());
  assert.equal((await db.prepare('SELECT count(*) AS n FROM budget_revision').first()).n, 1);
  await save({ ...empty(), timezone: 'America/New_York' }, 1, member);
  assert.equal((await save(empty(), 0, owner, operationId)).version, 1, 'old accepted response is replayed, not a second change');
  assert.equal((await write({ ...empty(), timezone: 'UTC', lines: [line()] }, 0, owner, operationId)).status, 409);
  assert.equal((await write(empty(), 0, member, operationId)).status, 409);
  assert.equal((await db.prepare('SELECT version FROM household_budget').first()).version, 2);
});
test('server enforces request origin, supported document schema, references and exact integer money', async () => {
  assert.equal((await req('/api/budget', { budget: empty(), expectedVersion: 0, operationId: randomUUID() }, owner, { Origin: 'https://evil.test' })).status, 403);
  const values = [null, { ...empty(), unexpected: true }, { ...empty(), timezone: 'invalid-zone' }, { ...empty(), currency: 'XYZ' }, { ...empty(), lines: [line(), line()] }, { ...empty(), plans: { '2026-11': { missing: 100 } } }, { ...empty(), lines: [line()], plans: { '2026-11': { salary: 1.5 } } }, { ...empty(), lines: [{ ...line(), openingCents: 100 }] }, { ...empty(), transactions: [{ id: 'bad', lineId: 'none', amountCents: 10, date: '2026-02-30', kind: 'expense', payee: '', note: '' }] }];
  for (const value of values) assert.equal((await write(value, 0)).status, 400);
  assert.equal((await req('/api/budget', { budget: empty(), expectedVersion: -1, operationId: randomUUID() }, owner)).status, 400);
  const large = await mf.dispatchFetch(origin + '/api/budget', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: owner }, body: ' '.repeat(800001) }); assert.equal(large.status, 413);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM household_budget').first()).n, 0);
});
test('closed-month money, transactions and immutable fund configuration remain server guarded', async () => {
  const initial = { ...empty(), lines: [line()], plans: { '2026-11': { salary: 0 } } };
  await save(initial, 0);
  const closed = closeBudgetMonth(initial, '2026-11', 'received', null, '2026-11-30T00:00:00Z'); await save(closed, 1);
  assert.equal((await write({ ...closed, plans: { '2026-11': { salary: 100 } } }, 2)).status, 400);
  assert.equal((await write({ ...closed, lines: [{ ...line(), startMonth: '2026-10' }] }, 2)).status, 400);
  assert.equal((await write({ ...closed, transactions: [{ id: 'forged', lineId: 'salary', amountCents: 100, kind: 'income', date: '2026-11-01', payee: '', note: '' }] }, 2)).status, 400);
  const reopened = reopenLastBudgetMonth(closed, '2026-11'); await save(reopened, 2); await save(closeBudgetMonth(reopened, '2026-11', 'received', null, '2026-11-30T00:00:00Z'), 3);
  const again = (await (await req('/api/budget', undefined, owner)).json()).budget;
  const started = startBudgetMonth(again, '2026-12', 'previous'); await save(started, 4);
  assert.equal((await write(reopened, 5)).status, 400);
  assert.equal((await write({ ...started, lines: [] }, 5)).status, 400);
});
test('revision trigger failure rolls back the current snapshot, and only 10 recent undo/retry revisions remain', async () => {
  await save(empty(), 0);
  await db.exec("CREATE TRIGGER fail_revision BEFORE INSERT ON budget_revision WHEN NEW.version = 2 BEGIN SELECT RAISE(ABORT, 'synthetic revision failure'); END");
  assert.notEqual((await write({ ...empty(), timezone: 'America/New_York' }, 1)).status, 200);
  assert.equal((await db.prepare('SELECT version FROM household_budget').first()).version, 1);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM budget_revision').first()).n, 1);
  await db.exec('DROP TRIGGER fail_revision');
  for (let version = 1; version < 53; version++) await save({ ...empty(), timezone: version % 2 ? 'UTC' : 'America/New_York' }, version);
  const retained = await db.prepare('SELECT count(*) AS n, min(version) AS oldest, max(version) AS latest FROM budget_revision').first(); assert.deepEqual(retained, { n: 10, oldest: 44, latest: 53 });
});
test('only admin can explicitly restore an exact saved version; restore is a new conflict-checked revision', async () => {
  await save(empty(), 0);
  const changed = { ...empty(), lines: [line()], plans: { '2026-11': { salary: 25000 } } };
  await save(changed, 1, member);
  const body = { budget: empty(), expectedVersion: 2, operationId: randomUUID(), restoreVersion: 1 };
  assert.equal((await req('/api/budget', body, member)).status, 403);
  assert.equal((await req('/api/budget', { ...body, budget: changed }, owner)).status, 400);
  assert.equal((await req('/api/budget', { ...body, expectedVersion: 1 }, owner)).status, 409);
  const restored = await req('/api/budget', body, owner); assert.equal(restored.status, 200); assert.equal((await restored.json()).version, 3);
  assert.deepEqual((await (await req('/api/budget', undefined, member)).json()).budget, empty());
  assert.deepEqual((await (await req('/api/budget/revisions/2', undefined, owner)).json()).budget, changed);
  assert.equal((await req('/api/budget', body, owner)).status, 200, 'retry restoration without a second revision');
});
test('fund carryover corrections and optional targets persist across members without rewriting closed history', async () => {
  const { setFundCarryover, balance } = await import('../src/shared/budget.ts');
  let initial = empty();
  initial.lines = [{ ...line('fund'), section: 'Savings', carryover: true, openingCents: 5000 }];
  initial.plans['2026-11'] = { fund: 1000 };
  await save(initial, 0);
  let changed = setFundCarryover(initial, 'fund', '2026-11', -2500);
  changed.lines = changed.lines.map(item => ({ ...item, targetCents: 100000 }));
  await save(changed, 1, member);
  const read = (await (await req('/api/budget', undefined, owner)).json()).budget;
  assert.deepEqual(read, changed);
  assert.equal(balance(read, read.lines[0], '2026-12').opening, -1500);
  assert.equal(read.lines[0].targetCents, 100000);
  const historical = (await (await req('/api/budget/revisions/1', undefined, owner)).json()).budget;
  assert.equal(historical.lines[0].openingCents, 5000);
  assert.equal(historical.fundAdjustments, undefined);
  assert.equal((await write({ ...changed, fundAdjustments: { ...changed.fundAdjustments, '2026-10': { fund: 100 } } }, 2)).status, 400);
});

test('fund and carryover types persist through authenticated shared saves without moving money', async () => {
  const initial = empty();
  initial.lines = [{ ...line('reserve'), section: 'Savings', carryover: true, openingCents: 40000, targetCents: 100000 }, { ...line('fun'), section: 'Spending', carryover: true, rolloverKind: 'spending', openingCents: 10000 }];
  initial.plans['2026-11'] = { reserve: 20000, fun: 20000 };
  await save(initial, 0);
  const next = structuredClone(initial); next.lines[0].rolloverKind = 'spending'; delete next.lines[0].targetCents;
  await save(next, 1, member);
  const read = await (await req('/api/budget', undefined, owner)).json();
  assert.deepEqual(read.budget, next); assert.deepEqual(read.budget.plans, initial.plans);
  const invalid = structuredClone(next); invalid.lines[1].targetCents = 50000;
  assert.equal((await write(invalid, 2)).status, 400);
  const restored = structuredClone(next); restored.lines[0].rolloverKind = 'fund'; restored.lines[0].targetCents = 200000;
  await save(restored, 2, member);
  assert.deepEqual((await (await req('/api/budget', undefined, owner)).json()).budget, restored);
});

test('manual savings account labels save across users without changing money', async () => {
  const initial = empty(); initial.lines = [{ ...line('fund'), section: 'Savings', carryover: true, openingCents: 40000, targetCents: 100000, group: '' }]; initial.plans['2026-11'] = { fund: 20000 };
  await save(initial, 0);
  const assigned = structuredClone(initial); assigned.lines[0].group = 'Main savings';
  await save(assigned, 1, member);
  assert.deepEqual((await (await req('/api/budget', undefined, owner)).json()).budget, assigned);
  assert.deepEqual(assigned.plans, initial.plans); assert.deepEqual(assigned.transactions, initial.transactions);
  assert.equal(assigned.lines[0].openingCents, initial.lines[0].openingCents);
});

test('monthly/carryover/fund conversions persist across members with frozen historical balances', async () => {
  const { setItemType } = await import('../src/shared/item-type.ts');
  const { validateBudget } = await import('../src/shared/budget-document.ts');
  const { balance, monthLines } = await import('../src/shared/budget.ts');
  let initial = empty(); initial.lines = [{ ...line('item'), section: 'Spending', startMonth: '2026-10' }];
  initial.plans = { '2026-10': { item: 5000 }, '2026-11': { item: 2000 } };
  initial.transactions = [{ id: 'expense', lineId: 'item', date: '2026-10-01', amountCents: 3000, kind: 'expense', payee: '', note: '' }];
  initial.monthClosures = { '2026-10': { closedAt: '2026-11-01T00:00:00Z', incomeBasis: 'planned', surplusCents: 0, templatePlan: { item: 5000 } } };
  initial = validateBudget(initial); await save(initial, 0);
  const carried = setItemType(initial, 'item', '2026-11', 'spending', -1500);
  await save(carried, 1, member);
  let read = (await (await req('/api/budget', undefined, owner)).json()).budget;
  assert.deepEqual(read, carried); assert.equal(balance(read, read.lines[0], '2026-11').opening, -1500);
  assert.equal(balance(read, read.lines[0], '2026-12').opening, 500);
  assert.equal(monthLines(read, '2026-10')[0].carryover, false);
  assert.deepEqual(read.transactions, initial.transactions); assert.deepEqual(read.plans, initial.plans);
  const tampered = structuredClone(read); tampered.monthClosures['2026-10'].lineSnapshots.item.carriedInCents = 100;
  assert.equal((await write(tampered, 2)).status, 400);
  const wrongOrigin = structuredClone(read); wrongOrigin.lines[0].openingCents = 99;
  assert.equal((await write(wrongOrigin, 2)).status, 400);
  const fund = setItemType(read, 'item', '2026-11', 'fund', -1500, 100000);
  await save(fund, 2, owner);
  const monthly = setItemType(fund, 'item', '2026-11', 'monthly');
  await save(monthly, 3, member);
  read = (await (await req('/api/budget', undefined, owner)).json()).budget;
  assert.deepEqual(read, monthly); assert.equal(read.lines[0].carryover, false);
  assert.equal(balance(read, read.lines[0], '2026-11').opening, 0);
  assert.equal(monthLines(read, '2026-10')[0].carryover, false);
  assert.equal((await write(carried, 2)).status, 409);
});

test('new transaction authors come from the authenticated member and survive retries, renames and revisions', async () => {
  const initial = empty(); initial.lines = [{ ...line('item'), section: 'Spending' }];
  initial.transactions = [{ id: 'legacy', lineId: 'item', date: '2026-11-01', amountCents: 100, kind: 'expense', payee: '', note: '' }];
  await save(initial, 0);
  const actor = (await (await req('/api/session', undefined, member)).json()).user;
  const expected = { id: actor.id, name: actor.name, username: actor.username };
  const next = structuredClone(initial);
  next.transactions.push({ ...initial.transactions[0], id: 'new', addedBy: { id: 'forged', name: 'Someone else', username: 'forged' } });
  const operationId = randomUUID(); const response = await save(next, 1, member, operationId);
  assert.deepEqual(response.transactionAuthors.new, expected);
  let read = (await (await req('/api/budget', undefined, owner)).json()).budget;
  assert.deepEqual(read.transactions[1].addedBy, expected); assert.equal(read.transactions[0].addedBy, undefined);
  const accepted = structuredClone(read);
  assert.deepEqual((await (await req('/api/budget/revisions/2', undefined, owner)).json()).budget, read);
  for (const addedBy of [undefined, { ...expected, id: 'owner' }]) {
    const bad = structuredClone(read); bad.transactions[1].addedBy = addedBy;
    assert.equal((await write(bad, 2, owner)).status, 400);
  }
  const backfill = structuredClone(read); backfill.transactions[0].addedBy = expected;
  assert.equal((await write(backfill, 2)).status, 400);
  assert.equal((await req(`/api/users/${actor.id}/username`, { username: 'Budget_Member' }, owner)).status, 200);
  const retry = await save(next, 1, member, operationId);
  assert.equal(retry.repeated, true); assert.deepEqual(retry.transactionAuthors.new, expected);
  read.transactions.push({ ...initial.transactions[0], id: 'second' });
  const response2 = await save(read, 2, member);
  assert.equal(response2.transactionAuthors.second.name, 'Budget_Member');
  read = (await (await req('/api/budget', undefined, owner)).json()).budget;
  assert.deepEqual(read.transactions[1].addedBy, expected); assert.equal(read.transactions[2].addedBy.name, 'Budget_Member');
  const restore = await req('/api/budget', { budget: accepted, expectedVersion: 3, operationId: randomUUID(), restoreVersion: 2 }, owner);
  assert.equal(restore.status, 200);
  assert.deepEqual((await (await req('/api/budget', undefined, member)).json()).budget, accepted);
});

test('weekly snapshots coalesce, final close survives recent pruning, and retention uses time not save count', async () => {
  await save({ ...empty(), lines: [line()], plans: { '2026-11': { salary: 0 } } }, 0);
    async function tick(budget, day) {
    const calendar = backupCalendar('UTC', new Date(day+'T12:00:00Z'));
    await db.prepare('UPDATE household_budget SET version = version + 1, document = ?, operation_id = ?, content_hash = ?, updated_at = ?, backup_day = ?, backup_week = ? WHERE id = 1')
      .bind(JSON.stringify(budget), randomUUID(), 'fixture', Date.parse(day+'T12:00:00Z'), day, calendar.week).run();
  }
  for (const day of ['2026-10-26','2026-11-02','2026-11-09','2026-11-16','2026-11-23','2026-11-30']) await tick(empty(), day);
  assert.equal((await db.prepare("SELECT count(*) n FROM budget_backup WHERE kind='weekly'").first()).n, 6);
  const version = (await db.prepare('SELECT version FROM household_budget').first()).version;
  await tick(empty(), '2026-11-30');
  assert.equal((await db.prepare("SELECT count(*) n FROM budget_backup WHERE kind='weekly'").first()).n, 6);
  assert.equal((await db.prepare("SELECT version FROM budget_backup WHERE kind='weekly' AND slot='2026-11-30'").first()).version, version+1);
  const closed = closeBudgetMonth(empty(), '2026-11', 'received', null, '2026-11-30T20:00:00Z');
  await tick(closed, '2026-11-30');
  assert.equal((await db.prepare("SELECT count(*) n FROM budget_backup WHERE kind='weekly'").first()).n, 0);
  const monthly = await db.prepare("SELECT document, version FROM budget_backup WHERE kind='monthly'").first();
  for (let n=0;n<15;n++) await tick(closed, '2026-12-01');
  assert.equal((await db.prepare('SELECT count(*) n FROM budget_revision').first()).n, 10);
  assert.deepEqual(await db.prepare("SELECT document, version FROM budget_backup WHERE kind='monthly'").first(), monthly, 'later ordinary saves do not rewrite the finalized archive');
  await tick(closed, '2028-10-01'); assert.equal((await db.prepare("SELECT count(*) n FROM budget_backup WHERE kind='monthly'").first()).n, 1);
  await tick(closed, '2028-11-01'); assert.equal((await db.prepare("SELECT count(*) n FROM budget_backup WHERE kind='monthly'").first()).n, 0);
});

test('backup month recovery is admin-only, exact, conflict checked, retry safe and atomic', async () => {
  const initial = { ...empty(), lines: [line()], plans: { '2026-11': { salary: 0 } } };
  await save(initial,0);
  const weekly = (await (await req('/api/budget/backups', undefined, member)).json()).backups[0];
  assert.equal(weekly.kind,'weekly');
  assert.equal((await req(backupPath(weekly))).status,401);
  const old = (await (await req(backupPath(weekly), undefined, member)).json()).budget;
  const changed = { ...initial, plans: { '2026-11': { salary: 25000 } } };
  // Hold a weekly point from the prior week while current-week changes continue.
  await db.prepare("UPDATE budget_backup SET slot='2026-10-26' WHERE kind='weekly'").run();
  const ref = {kind:'weekly',period:'2026-11',slot:'2026-10-26'};
  await save(changed,1);
  const expected=restoreBudgetMonth(changed,old,ref);
  const body={budget:expected,expectedVersion:2,operationId:randomUUID(),restoreBackup:ref};
  assert.equal((await req('/api/budget',body,member)).status,403);
  assert.equal((await req('/api/budget',{...body,budget:changed},owner)).status,400);
  assert.equal((await req('/api/budget',{...body,expectedVersion:1},owner)).status,409);
  assert.equal((await req('/api/budget',body,owner)).status,200);
  assert.equal((await req('/api/budget',body,owner)).status,200);
  assert.equal((await db.prepare('SELECT version FROM household_budget').first()).version,3);
  assert.deepEqual((await (await req('/api/budget',undefined,owner)).json()).budget,expected);
  await db.exec("CREATE TRIGGER fail_backup BEFORE INSERT ON budget_backup BEGIN SELECT RAISE(ABORT, 'synthetic backup failure'); END");
  assert.equal((await write(changed,3)).status,503);
  assert.equal((await db.prepare('SELECT version FROM household_budget').first()).version,3);
  await db.exec('DROP TRIGGER fail_backup');
});


test('monthly recovery protects later balances and history on the actual Worker', async () => {
  const current = recoveryFixture(), archived = structuredClone(current);
  archived.currency='JPY'; archived.plans['2026-09'].fund=5000;archived.transactions[0].amountCents=1000;
  await save(current,0);
  const ref={kind:'monthly',period:'2026-09',slot:'final'};
  await db.prepare("UPDATE budget_backup SET document=? WHERE kind='monthly' AND period='2026-09'").bind(JSON.stringify(archived)).run();
  const expected=restoreBudgetMonth(current,archived,ref);
  const body={budget:expected,expectedVersion:1,operationId:randomUUID(),restoreBackup:ref};
  assert.equal((await req('/api/budget',body,member)).status,403);
  assert.equal((await req('/api/budget',{...body,budget:{...expected,currency:'JPY'}},owner)).status,400);
  assert.equal((await req('/api/budget',body,owner)).status,200);
  assert.equal((await req('/api/budget',body,owner)).status,200);
  const read=(await (await req('/api/budget',undefined,member)).json()).budget;
  assert.deepEqual(read,expected);assert.equal(read.fundAdjustments['2026-10'].fund,4000);
  assert.deepEqual(read.transactions.filter(t=>!t.date.startsWith('2026-09')),current.transactions.filter(t=>!t.date.startsWith('2026-09')));
  assert.equal(read.currency,'EUR');
  assert.equal((await write({...read,lineNotes:{'2026-11':{fund:'Later edit still works'}}},2)).status,200);
});

test('upgrading an existing database preserves its current document, revisions and accounts while seeding finalized months', async () => {
  const old=await runtime({backups:false});
  try {
    const user=await old.db.prepare("SELECT id FROM user WHERE role='admin'").first();
    const document=JSON.stringify(recoveryFixture());
    await old.db.prepare('INSERT INTO household_budget VALUES(1,1,?,?,?,?,?)').bind(document,randomUUID(),'fixture',user.id,Date.now()).run();
    const users=(await old.db.prepare('SELECT * FROM user').all()).results;
    const sql=(await readFile('migrations/0004_budget_backups.sql','utf8')).replace(/^--.*$/gm,'').replaceAll('\n',' ');
    await old.db.exec(sql);
    assert.deepEqual(await old.db.prepare('SELECT document,version FROM household_budget').first(),{document,version:1});
    assert.equal((await old.db.prepare('SELECT count(*) n FROM budget_revision').first()).n,1);
    assert.deepEqual((await old.db.prepare('SELECT period FROM budget_backup ORDER BY period').all()).results,[{period:'2026-09'},{period:'2026-10'}]);
    assert.deepEqual((await old.db.prepare('SELECT * FROM user').all()).results,users);
  }finally{await old.mf.dispose();}
});


test('24 monthly archives are bounded independently of complete budget history, and re-closing replaces only that month', async () => {
  await save(empty(),0);
  const periods=Array.from({length:35},(_,i)=>new Date(Date.UTC(2024,i,1)).toISOString().slice(0,7));
  const document={...empty(),activeMonth:null,plans:{},monthClosures:Object.fromEntries(periods.map(period=>[period,{closedAt:period+'-28T12:00:00Z',incomeBasis:'received',surplusCents:0,templatePlan:{}}]))};
  async function tick() { await db.prepare("UPDATE household_budget SET document=?,version=version+1,operation_id=?,content_hash='fixture',backup_day='2026-11-30',backup_week='2026-11-30' WHERE id=1").bind(JSON.stringify(document),randomUUID()).run(); }
  await tick();
  assert.deepEqual(await db.prepare("SELECT count(*) n,min(period) oldest,max(period) latest FROM budget_backup WHERE kind='monthly'").first(),{n:24,oldest:'2024-12',latest:'2026-11'});
  assert.equal(Object.keys(JSON.parse((await db.prepare('SELECT document FROM household_budget').first()).document).monthClosures).length,35);
  document.monthClosures['2026-11'].closedAt='2026-11-30T23:00:00Z';await tick();
  assert.equal((await db.prepare("SELECT version FROM budget_backup WHERE kind='monthly' AND period='2026-11'").first()).version,3);
  assert.equal((await db.prepare("SELECT version FROM budget_backup WHERE kind='monthly' AND period='2026-10'").first()).version,2);
});

test('confirmed payment remainder and undo persist atomically with shared reads and idempotent retry', async () => {
 const initial={...empty(),lines:[{...line('bill'),section:'Spending',singlePayment:true},{...line('food'),section:'Spending'}],plans:{'2026-11':{bill:5000,food:10000}}};
 await save(initial,0);
 const paid=recordSinglePayment(initial,'bill','2026-11',randomUUID(),'2026-11-11',undefined,{amountCents:3500,remainderTargetId:'food'}), operation=randomUUID();
 await save(paid,1,member,operation);await save(paid,1,member,operation);
 const shared=(await (await req('/api/budget',undefined,owner)).json()).budget;
 assert.deepEqual(shared.plans['2026-11'],{bill:3500,food:11500});assert.equal(shared.transactions.length,1);assert(shared.transactions[0].addedBy.id);
 assert.deepEqual(shared.transactions[0].singlePaymentRemainder,{targetId:'food',amountCents:1500});
 const tampered=structuredClone(shared);tampered.transactions[0].singlePaymentRemainder.amountCents=500;
 assert.equal((await write(tampered,2)).status,400);
 const undone=undoSinglePayment(shared,'bill','2026-11');await save(undone,2);
 const reread=(await (await req('/api/budget',undefined,member)).json()).budget;
 assert.deepEqual(reread,initial);
});

test('Single payment persists across household reads, revisions, completion and retry without new auth or paid flags', async () => {
  const initial = { ...empty(), lines: [line()], plans: { '2026-11': { salary: 10000 } } };
  await save(initial, 0);
  const enabled = { ...initial, lines: [{ ...line(), singlePayment: true }] };
  await save(enabled, 1, member);
  const read = (await (await req('/api/budget', undefined, owner)).json()).budget;
  assert.equal(read.lines[0].singlePayment, true);
  const tx = { id: randomUUID(), lineId: 'salary', date: '2026-11-13', kind: 'income', amountCents: 10000, payee: 'Salary', note: '', singlePayment: true };
  const paid = { ...read, transactions: [tx] }, operation = randomUUID();
  const first = await save(paid, 2, member, operation);
  const retry = await save(paid, 2, member, operation);
  assert.equal(first.version, retry.version);
  const current = (await (await req('/api/budget', undefined, owner)).json()).budget;
  assert.equal(current.transactions[0].singlePayment,true);assert.equal(current.transactions.length, 1);assert(current.transactions[0].addedBy.id);assert.equal(current.lines[0].singlePayment, true);
  const revised = (await (await req('/api/budget/revisions/2', undefined, owner)).json()).budget;
  assert.equal(revised.lines[0].singlePayment,true);assert.equal(revised.transactions.length,0);
  const undone = {...current, transactions: []};
  await save(undone, 3, member);
  assert.equal((await (await req('/api/budget',undefined,owner)).json()).budget.transactions.length,0);
  const off = { ...undone, lines: [{ ...undone.lines[0], singlePayment: false }] };
  await save(off, 4, member);
  assert.equal((await (await req('/api/budget',undefined,owner)).json()).budget.lines[0].singlePayment,false);
});

test('future-expense classification persists atomically with money, targets, accounts and prior versions intact', async () => {
  const { separateFutureExpenses } = await import('../src/shared/organization.ts');
  const initial = { ...empty(), lines: [line(), { ...line('annual'), name: 'Annual insurance', section: 'Savings', group: 'Reserve account', carryover: true, openingCents: 120000, targetCents: 240000, rolloverKind: 'fund' }], plans: { '2026-11': { salary: 100000, annual: 20000 } }, transactions: [] };
  await save(initial, 0);
  const next = separateFutureExpenses(initial, ['annual']);
  await save(next, 1);
  const stored = (await (await req('/api/budget', undefined, member)).json()).budget;
  assert.deepEqual(stored, next); assert.deepEqual(stored.plans, initial.plans);
  assert.deepEqual({ ...stored.lines[1], section: 'Savings' }, initial.lines[1]);
  assert.deepEqual((await (await req('/api/budget/revisions/1', undefined, owner)).json()).budget, initial);
  assert.equal((await write(initial, 1)).status, 409);
});

test('admin imports isolated historical snapshots; members read them but cannot add or change history', async () => {
 const { archiveFixture } = await import('./historical-fixture.ts');
 const { addHistoricalMonths } = await import('../src/shared/historical-imports.ts');
 const initial={...empty(),lines:[line()],plans:{'2026-11':{salary:10000}}};await save(initial,0);const next=addHistoricalMonths(initial,[archiveFixture()],'2026-11');
 assert.equal((await write(next,1,member)).status,403);
 await save(next,1);const stored=(await (await req('/api/budget',undefined,owner)).json()).budget;
 assert.deepEqual(stored,next);assert.deepEqual(stored.plans,initial.plans);assert.deepEqual(stored.transactions,initial.transactions);
 assert.deepEqual((await (await req('/api/budget',undefined,member)).json()).budget,next);
 const currentEdit={...next,plans:{'2026-11':{salary:12000}}};await save(currentEdit,2,member);assert.deepEqual((await (await req('/api/budget',undefined,owner)).json()).budget.historicalMonths,next.historicalMonths);
 const changed=structuredClone(currentEdit);changed.historicalMonths['2026-10'].items[0].plannedCents=1;assert.equal((await write(changed,3)).status,400);
 assert.deepEqual((await (await req('/api/budget/revisions/1',undefined,owner)).json()).budget,initial);
});

test('month-scoped item deletion persists for all members, preserves closed revisions, and retries exactly once', async () => {
 const initial={...empty(),lines:[{...line('salary'),startMonth:'2026-10'},{...line('unused'),section:'Investing',startMonth:'2026-10'}],plans:{'2026-10':{salary:100000,unused:10000},'2026-11':{salary:100000,unused:15000}},transactions:[{id:'past',lineId:'unused',date:'2026-10-05',kind:'expense',amountCents:9000,payee:'Past',note:''}],monthClosures:{'2026-10':{closedAt:'2026-11-01T00:00:00Z',incomeBasis:'planned',surplusCents:0,templatePlan:{salary:100000,unused:10000}}}};
 await save(initial,0);const before=(await (await req('/api/budget',undefined,member)).json()).budget;
 const next=deleteBudgetItem(before,'unused','2026-11'),operationId=randomUUID();
 assert.equal((await save(next,1,member,operationId)).version,2);assert.equal((await save(next,1,member,operationId)).version,2);
 const after=(await (await req('/api/budget',undefined,owner)).json()).budget;
 assert.deepEqual(after,next);assert.deepEqual(after.transactions,before.transactions);assert.deepEqual(after.monthClosures,before.monthClosures);assert.deepEqual(after.plans['2026-10'],before.plans['2026-10']);
 assert.deepEqual((await (await req('/api/budget/revisions/1',undefined,member)).json()).budget,before);
 assert.equal((await write(before,2,member)).status,400);
});
test('authenticated saves cannot bypass deletion guards by removing current transactions or carried money', async () => {
 const initial={...empty(),lines:[{...line('busy'),section:'Spending'},{...line('fund'),section:'Savings',carryover:true,openingCents:5000}],plans:{'2026-11':{busy:10000,fund:1000}},transactions:[{id:'activity',lineId:'busy',date:'2026-11-03',kind:'expense',amountCents:100,payee:'',note:''}]};
 await save(initial,0);const before=(await (await req('/api/budget',undefined,owner)).json()).budget;
 for(const id of ['busy','fund']){const forged=structuredClone(before);forged.lines.find(l=>l.id===id).deletedFromMonth='2026-11';delete forged.plans['2026-11'][id];forged.transactions=forged.transactions.filter(t=>t.lineId!==id);assert.equal((await write(forged,1,member)).status,400);}
 assert.deepEqual((await (await req('/api/budget',undefined,owner)).json()).budget,before);
});

test('disabled or expired members cannot read or save the shared financial document', async () => {
  await save(empty(), 0);
  const id = (await db.prepare("SELECT id FROM user WHERE username = 'budget_member'").first()).id;
  assert.equal((await req(`/api/users/${id}/disabled`, { disabled: true }, owner)).status, 200);
  assert.equal((await req('/api/budget', undefined, member)).status, 401);
  assert.equal((await write(empty(), 1, member)).status, 401);
});


test('closeout deficit choices persist atomically, reject forged transfers and retry without double movement', async () => {
 const initial={...empty(),lines:[line('salary'),{...line('fun'),section:'Spending',carryover:true,rolloverKind:'spending'},{...line('reserve'),section:'Savings',carryover:true,openingCents:10000}],plans:{'2026-11':{salary:10000,fun:10000}},transactions:[{id:'pay',lineId:'salary',date:'2026-11-01',amountCents:10000,kind:'income',payee:'',note:''},{id:'spent',lineId:'fun',date:'2026-11-02',amountCents:15000,kind:'expense',payee:'',note:''}]};
 await save(initial,0);const before=(await (await req('/api/budget',undefined,owner)).json()).budget;
 const next=closeBudgetMonth(before,'2026-11','received',null,'2026-12-01T00:00:00Z',{fun:{mode:'savings',fundId:'reserve'}});
 const forged=structuredClone(next);forged.monthClosures['2026-11'].reserveTransfers[0].amountCents++;assert.equal((await write(forged,1)).status,400);
 const operation=randomUUID();await save(next,1,owner,operation);await save(next,1,owner,operation);
 const stored=await (await req('/api/budget',undefined,owner)).json();assert.equal(stored.version,2);assert.deepEqual(stored.budget.monthClosures['2026-11'].reserveTransfers,[{fromId:'reserve',toId:'fun',amountCents:5000}]);assert.deepEqual(stored.budget.transactions,before.transactions);
 const reopened=reopenLastBudgetMonth(stored.budget,'2026-11');await save(reopened,2);assert.equal((await (await req('/api/budget',undefined,owner)).json()).budget.monthClosures['2026-11'],undefined);
});

test('unspent contributions persist with residual savings coverage and idempotent retry; reopening restores both allocations', async () => {
 const initial={...empty(),lines:[line('salary'),{...line('fun'),section:'Spending',carryover:true,rolloverKind:'spending'},{...line('reserve'),section:'Savings',group:'Reserve account',carryover:true,openingCents:10000}],plans:{'2026-11':{salary:16600,fun:10000}},transactions:[{id:'pay',lineId:'salary',date:'2026-11-01',amountCents:16600,kind:'income',payee:'',note:''},{id:'spent',lineId:'fun',date:'2026-11-02',amountCents:15000,kind:'expense',payee:'',note:''}]};
 await save(initial,0);const before=(await (await req('/api/budget',undefined,owner)).json()).budget;
 const next=closeBudgetMonth(before,'2026-11','received','reserve','2026-12-01T00:00:00Z',{fun:{mode:'savings',fundId:'reserve'}},{fun:2000});
 const forged=structuredClone(next);forged.monthClosures['2026-11'].unspentAllocations.fun=3000;assert.equal((await write(forged,1,owner)).status,400);
 const operation=randomUUID();assert.equal((await save(next,1,owner,operation)).version,2);assert.equal((await save(next,1,owner,operation)).version,2);
 const stored=await (await req('/api/budget',undefined,owner)).json();assert.equal(stored.version,2);assert.deepEqual(stored.budget,next);
 assert.deepEqual(stored.budget.monthClosures['2026-11'].unspentAllocations,{fun:2000});assert.deepEqual(stored.budget.monthClosures['2026-11'].reserveTransfers,[{fromId:'reserve',toId:'fun',amountCents:3000}]);assert.deepEqual(stored.budget.plans['2026-11'],{salary:16600,fun:12000,reserve:4600});assert.deepEqual(stored.budget.transactions,before.transactions);
 const reopened=reopenLastBudgetMonth(stored.budget,'2026-11');await save(reopened,2,owner);const reread=(await (await req('/api/budget',undefined,owner)).json()).budget;assert.deepEqual(reread.plans,before.plans);assert.deepEqual(reread.transactions,before.transactions);assert.equal(reread.monthClosures['2026-11'],undefined);
});
