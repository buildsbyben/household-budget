import { hashPassword } from 'better-auth/crypto';
import type { D1Database } from '@cloudflare/workers-types';
import { normalizedUsername, type AuthEnv } from './auth.ts';
import { accountBody } from './request-body.ts';
import { currencies } from '../shared/preferences.ts';
import { monthInZone, type Budget } from '../shared/budget.ts';
import { canonical, validateBudget } from '../shared/budget-document.ts';
import { backupCalendar } from '../shared/backups.ts';
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
export async function setupRequired(db: D1Database): Promise<boolean> {
  // Never offer a claim over existing users or budget data, even a damaged installation.
  const row = await db.prepare('SELECT EXISTS(SELECT 1 FROM user) OR EXISTS(SELECT 1 FROM household_budget) OR EXISTS(SELECT 1 FROM budget_revision) AS initialized').first<{ initialized: number }>();
  return row?.initialized === 0;
}
async function digest(value: string) { return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))); }
export async function initialSetup(request: Request, env: Partial<AuthEnv> & { SETUP_KEY?: string }): Promise<Response> {
  const db = env.DB!;
  if (!await setupRequired(db)) return json({ error: 'Setup is already complete. Sign in with your existing account.', setupComplete: true }, 409);
  const { input } = await accountBody(request);
  // An installer-owned key is not the new owner's password; it is never exposed by config.
  if (!env.SETUP_KEY || env.SETUP_KEY.length < 32) return json({ error: 'Open the private setup link from your installation terminal. The installer must enable setup first.' }, 503);
  const left = await digest(env.SETUP_KEY), right = await digest(typeof input.setupKey === 'string' ? input.setupKey : '');
  let difference = 0; for (let i = 0; i < left.length; i++) difference |= left[i] ^ right[i];
  if (difference) return json({ error: 'The setup key is not valid. Open your private installation link.' }, 403);
  // Bound expensive hashing, even for repeated authorized setup requests.
  const window = Math.floor(Date.now() / 60000);
  const attempt = await db.prepare(`INSERT INTO login_attempt(key, window, count) VALUES ('initial-setup', ?, 1)
    ON CONFLICT(key) DO UPDATE SET count = CASE WHEN window = excluded.window THEN count + 1 ELSE 1 END, window = excluded.window RETURNING count`).bind(window).first<{ count: number }>();
  if (!attempt || attempt.count > 5) return json({ error: 'Too many setup attempts. Wait a minute and try again.' }, 429);
  type Credential = { username: string; login: string; password: string };
  const credential = (value: unknown): Credential => {
    if (!value || typeof value !== 'object') throw new Error('Invalid setup account.');
    const data = value as Record<string, unknown>, login = normalizedUsername(data.username);
    if (typeof data.password !== 'string' || data.password.length < 12 || data.password.length > 128) throw new Error('Use a password of 12–128 characters.');
    return { username: data.username as string, login, password: data.password };
  };
  let owner: Credential, members: Credential[], budget: Budget;
  try {
    owner = credential(input);
    if (!Array.isArray(input.members) || input.members.length > 5) throw new Error('Add up to five members during setup. You can add more in Settings.');
    members = input.members.map(credential);
    if (new Set([owner, ...members].map(value => value.login)).size !== members.length + 1) throw new Error('Each account needs a different username.');
    if (!currencies.includes(input.currency as Budget['currency'])) throw new Error('Choose a supported currency.');
    if (typeof input.timezone !== 'string' || input.timezone.length > 100) throw new Error('Choose a valid timezone.');
    try { new Intl.DateTimeFormat('en', { timeZone: input.timezone }).format(); } catch { throw new Error('Choose a valid timezone.'); }
    const month = monthInZone(input.timezone);
    budget = validateBudget({ schemaVersion: 1, currency: input.currency, timezone: input.timezone, sessionDays: Number(env.SESSION_DAYS ?? 14), activeMonth: month, lines: [], transactions: [], plans: { [month]: {} } });
  } catch (error) { return json({ error: (error as Error).message }, 400); }
  const now = Date.now(), ownerId = crypto.randomUUID(), statements = [];
  for (const [index, account] of [owner, ...members].entries()) {
    const id = index === 0 ? ownerId : crypto.randomUUID(), hash = await hashPassword(account.password);
    // The first insert is the transactional empty-install CAS. If another request
    // wins, its credential FK fails and D1 rolls back this entire batch.
    statements.push(db.prepare(`INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,username,displayUsername,role,banned)
      SELECT ?,?,?,0,?,?,?,?,?,0 ${index === 0 ? 'WHERE NOT EXISTS(SELECT 1 FROM user) AND NOT EXISTS(SELECT 1 FROM household_budget) AND NOT EXISTS(SELECT 1 FROM budget_revision)' : ''}`)
      .bind(id, account.username, `${id}@users.invalid`, now, now, account.login, account.username, index === 0 ? 'admin' : 'user'));
    statements.push(db.prepare("INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES (?,?,'credential',?,?,?,?)")
      .bind(crypto.randomUUID(), id, id, hash, now, now));
  }
  const document = canonical(budget), hash = Array.from(await digest(document), b => b.toString(16).padStart(2, '0')).join(''), calendar = backupCalendar(budget.timezone, new Date(now));
  statements.push(db.prepare('INSERT INTO household_budget(id,version,document,operation_id,content_hash,updated_by,updated_at,backup_day,backup_week) VALUES (1,1,?,?,?,?,?,?,?)')
    .bind(document, crypto.randomUUID(), hash, ownerId, now, calendar.day, calendar.week));
  try { await db.batch(statements); }
  catch {
    if (!await setupRequired(db)) return json({ error: 'Setup is already complete. Sign in with your existing account.', setupComplete: true }, 409);
    return json({ error: 'Setup could not be saved. No accounts or preferences were changed. Try again.' }, 503);
  }
  return json({ ok: true }, 201);
}
