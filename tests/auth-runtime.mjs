import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { ownerSQL } from '../scripts/owner-sql.mjs';
export async function runtime({ port, demo = false, secure = false, backups = true, fresh = false, setupKey, onboarding = true, envOverrides = {} } = {}) {
  const origin = secure ? 'https://budget.test' : `http://127.0.0.1:${port ?? 8787}`;
  const mf = new Miniflare(convertV4MiniflareOptions({ ...(port ? { port, host: '127.0.0.1' } : {}), workers: [{ name: 'budget', modules: true, scriptPath: '.worker-check-auth/index.js', compatibilityDate: '2026-11-08', compatibilityFlags: ['nodejs_compat'], d1Databases: ['DB'], bindings: { AUTH_SECRET: randomBytes(32).toString('hex'), APP_ORIGIN: origin, SESSION_DAYS: '14', ...(setupKey ? { SETUP_KEY: setupKey } : {}), ...(demo ? { DEMO_MODE: 'true' } : {}), ...envOverrides }, assets: { directory: './dist', binding: 'ASSETS', routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: true } } }] }));
  try {
    const db = await mf.getD1Database('DB');
    for (const file of ['0001_auth.sql', '0002_account_guards.sql', '0003_shared_budget.sql', ...(backups ? ['0004_budget_backups.sql'] : []), ...(onboarding ? ['0005_member_onboarding.sql'] : []), '0006_login_cleanup_index.sql']) {
      const sql = (await readFile(`migrations/${file}`, 'utf8')).replace(/^--.*$/gm, '').replaceAll('\n', ' ');
      await db.exec(sql);
    }
    if (!fresh) await db.exec((await ownerSQL('init', 'owner', 'Synthetic-owner-password-42')).replaceAll('\n', ' '));
    return { mf, db, origin };
  } catch (error) { await mf.dispose(); throw error; }
}
