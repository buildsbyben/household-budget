import { hashPassword } from 'better-auth/crypto';
import { initialSetup, setupRequired } from './initial-setup.ts';
import { accountBody, RequestBodyError } from './request-body.ts';
import { budgetStorage } from './budget-storage.ts';
import { createAuth, validateAuthEnv, normalizedUsername, type AuthEnv } from './auth.ts';
interface Env extends Partial<AuthEnv> { ASSETS: { fetch(request: Request): Promise<Response> }; DEMO_MODE?: string; SETUP_KEY?: string }
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (env.DEMO_MODE === 'true') {
      if (url.pathname === '/api/config' && request.method === 'GET') return json({ mode: 'demo' });
      return json({ error: 'Accounts and shared saves are not connected in this preview.' }, 503);
    }
    try {
      validateAuthEnv(env);
      if (url.origin !== env.APP_ORIGIN) return json({ error: 'Use the configured application address.' }, 403);
      if (!['GET', 'POST'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405);
      if (request.method === 'POST' && (request.headers.get('Origin') !== env.APP_ORIGIN || !request.headers.get('Content-Type')?.startsWith('application/json'))) return json({ error: 'Same-origin JSON request required.' }, 403);
      if (url.pathname === '/api/config' && request.method === 'GET') return json({ mode: 'accounts', sessionDays: Number(env.SESSION_DAYS ?? 14), setupRequired: await setupRequired(env.DB!) });
      if (url.pathname === '/api/setup' && request.method === 'POST') return await initialSetup(request, env);
      const auth = createAuth(env);
      // Only expose essential library routes: no signup, role changes, deletion,
      // email reset, generic user edits, or impersonation.
      const publicAuth = new Set(['/api/auth/sign-in/username', '/api/auth/sign-out', '/api/auth/change-password']);
      if (publicAuth.has(url.pathname) && request.method === 'POST') {
        const parsed = await accountBody(request);
        let body = parsed.raw; const input = parsed.input;
        if (url.pathname === '/api/auth/change-password') {
          if (typeof input.currentPassword !== 'string' || typeof input.newPassword !== 'string') return json({ error: 'Enter your current and new passwords.' }, 400);
          if (input.currentPassword.normalize('NFKC') === input.newPassword.normalize('NFKC')) return json({ error: 'Choose a password different from your initial or current password.' }, 400);
          // The D1 password trigger revokes every session. Prevent the library
          // from creating a replacement current session after that revocation.
          body = JSON.stringify({ currentPassword: input.currentPassword, newPassword: input.newPassword, revokeOtherSessions: false });
        }
        if (url.pathname === '/api/auth/sign-in/username') {
          const ip = request.headers.get('cf-connecting-ip') ?? 'local';
          const login = typeof input.username === 'string' ? input.username.toLowerCase().slice(0, 100) : '';
          const window = Math.floor(Date.now() / 60000);
          for (const value of [`ip:${ip}`, `username:${login}`]) {
            const key = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))).map(b => b.toString(16).padStart(2, '0')).join('');
            const attempt = await env.DB!.prepare(`INSERT INTO login_attempt(key, window, count) VALUES (?, ?, 1)
              ON CONFLICT(key) DO UPDATE SET count = CASE WHEN window = excluded.window THEN count + 1 ELSE 1 END, window = excluded.window RETURNING count`).bind(key, window).first<{ count: number }>();
            if (!attempt || attempt.count > 5) return json({ error: 'Too many attempts. Wait a minute and try again.' }, 429);
          }
          // Bound retained IP/username hashes without a scheduled job.
          await env.DB!.prepare('DELETE FROM login_attempt WHERE window < ?').bind(window - 60).run();
        }
        const response = await auth.handler(new Request(request, { body }));
        const headers = new Headers(response.headers);
        headers.set('Cache-Control', 'no-store');
        return new Response(response.body, { status: response.status, headers });
      }
      const session = await auth.api.getSession({ headers: request.headers });
      if (!session) return json({ error: 'Sign in to continue.' }, 401);
      // Display the entered username spelling, never the legacy independent name.
      const member = await env.DB!.prepare("SELECT id, COALESCE(NULLIF(displayUsername, ''), username) AS username, COALESCE(NULLIF(displayUsername, ''), username) AS name, role, banned, must_change_password FROM user WHERE id = ?").bind(session.user.id).first<{ id: string; username: string; name: string; role: string; banned: number; must_change_password: number }>();
      if (!member || member.banned || !['user', 'admin'].includes(member.role)) return json({ error: 'Account unavailable.' }, 403);
      if (url.pathname === '/api/session' && request.method === 'GET') return json({ user: { id: member.id, username: member.username, name: member.name, role: member.role, banned: member.banned, passwordChangeRequired: member.role === 'user' && member.must_change_password === 1 }, sessionDays: Number(env.SESSION_DAYS ?? 14) });
      if (member.role === 'user' && member.must_change_password === 1 && (url.pathname === '/api/budget' || url.pathname.startsWith('/api/budget/'))) return json({ error: 'Choose your own password before opening the household budget.', passwordChangeRequired: true }, 403);
      if (url.pathname === '/api/budget' || url.pathname.startsWith('/api/budget/')) return await budgetStorage(request, env.DB!, member);
      if (url.pathname !== '/api/users' && !url.pathname.startsWith('/api/users/')) return json({ error: 'Not found.' }, 404);
      if (member.role !== 'admin') return json({ error: 'Admin access required.' }, 403);
      if (url.pathname === '/api/users' && request.method === 'GET') {
        const users = await env.DB!.prepare("SELECT id, COALESCE(NULLIF(displayUsername, ''), username) AS username, COALESCE(NULLIF(displayUsername, ''), username) AS name, role, banned FROM user ORDER BY role, username").all();
        return json({ users: users.results });
      }
      if (request.method !== 'POST') return json({ error: 'Not found.' }, 404);
      const { input: body } = await accountBody(request);
      if (url.pathname === '/api/users') {
        const username = normalizedUsername(body.username);
        if (typeof body.password !== 'string' || body.password.length < 12 || body.password.length > 128) return json({ error: 'Use a password of 12–128 characters.' }, 400);
        // Better Auth requires an email column; this is a non-deliverable internal
        // identifier, not a real email address or a sign-in method.
        await auth.api.createUser({ headers: request.headers, body: { name: body.username as string, email: `${crypto.randomUUID()}@users.invalid`, password: body.password, role: 'user', data: { username, displayUsername: body.username as string } } });
        return json({ ok: true }, 201);
      }
      const match = /^\/api\/users\/([^/]+)\/(username|password|disabled)$/.exec(url.pathname);
      if (!match) return json({ error: 'Not found.' }, 404);
      const target = await env.DB!.prepare('SELECT id, role, username FROM user WHERE id = ?').bind(match[1]).first<{ id: string; role: string; username: string }>();
      if (!target) return json({ error: 'User not found.' }, 404);
      if (match[2] === 'username') {
        const username = normalizedUsername(body.username);
        // A casing-only edit changes presentation, not the unique login key.
        await auth.api.adminUpdateUser({ headers: request.headers, body: { userId: target.id, data: { ...(username !== target.username ? { username } : {}), displayUsername: body.username as string, name: body.username as string } } });
      } else if (match[2] === 'password') {
        if (target.role === 'admin') return json({ error: 'Use Change password for your own account.' }, 400);
        if (typeof body.password !== 'string' || body.password.length < 12 || body.password.length > 128) return json({ error: 'Use a password of 12–128 characters.' }, 400);
        // Use the library hasher, then commit replacement, session revocation
        // and required onboarding together. No interval permits a reset login
        // to read the budget before the onboarding flag is re-armed.
        const hash = await hashPassword(body.password);
        const results = await env.DB!.batch([
          env.DB!.prepare("UPDATE account SET password = ?, updatedAt = ? WHERE userId = ? AND providerId = 'credential' RETURNING id").bind(hash, Date.now(), target.id),
          env.DB!.prepare("UPDATE user SET must_change_password = 1 WHERE id = ? AND role = 'user'").bind(target.id),
        ]);
        if (results[0].results.length !== 1) throw new Error('Credential unavailable.');
      } else {
        if (target.role === 'admin') return json({ error: 'The owner-admin cannot be disabled.' }, 400);
        if (typeof body.disabled !== 'boolean') return json({ error: 'Choose enabled or disabled.' }, 400);
        if (body.disabled) await auth.api.banUser({ headers: request.headers, body: { userId: target.id } });
        else await auth.api.unbanUser({ headers: request.headers, body: { userId: target.id } });
      }
      return json({ ok: true });
    } catch (error) {
      if (error instanceof RequestBodyError) return json({ error: error.message }, error.statusCode);
      // Never serialize provider errors, SQL, or submitted passwords.
      const status = error && typeof error === 'object' && 'statusCode' in error ? Number(error.statusCode) : 0;
      if (status >= 400 && status < 500) return json({ error: 'Could not complete the account change. Check the username and password requirements.' }, status);
      if (error instanceof SyntaxError) return json({ error: 'Invalid request.' }, 400);
      if (error instanceof Error && error.message.startsWith('Use 3')) return json({ error: error.message }, 400);
      return json({ error: 'Account service unavailable. Check installation setup.' }, 503);
    }
  },
};
