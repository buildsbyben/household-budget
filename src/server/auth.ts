import { betterAuth } from 'better-auth';
import { admin, username } from 'better-auth/plugins';
import type { D1Database } from '@cloudflare/workers-types';

export interface AuthEnv {
  DB: D1Database;
  AUTH_SECRET: string;
  APP_ORIGIN: string;
  SESSION_DAYS?: string;
}
export function authOptions(database: D1Database, origin: string, secret: string, days = 14) {
  return {
    database, baseURL: origin, basePath: '/api/auth', secret,
    trustedOrigins: [origin], telemetry: { enabled: false }, logger: { disabled: true },
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12, maxPasswordLength: 128 },
    session: { expiresIn: days * 86400, disableSessionRefresh: true, cookieCache: { enabled: false } },
    rateLimit: { enabled: true, storage: 'database' as const, window: 60, max: 30,
      customRules: { '/sign-in/username': { window: 60, max: 5 }, '/change-password': { window: 60, max: 5 } } },
    advanced: { ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] } },
    plugins: [username({ minUsernameLength: 3, maxUsernameLength: 30 }), admin()],
  };
}
export function createAuth(env: Partial<AuthEnv>) {
  const days = Number(env.SESSION_DAYS ?? 14);
  if (!env.APP_ORIGIN || !env.DB || !env.AUTH_SECRET || env.AUTH_SECRET.length < 32 || ![7, 14, 30].includes(days)) throw new Error('Authentication is not configured.');
  const origin = new URL(env.APP_ORIGIN);
  if (origin.origin !== env.APP_ORIGIN || (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname)))) throw new Error('Invalid application origin.');
  return betterAuth(authOptions(env.DB, env.APP_ORIGIN, env.AUTH_SECRET, days));
}
export function normalizedUsername(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_.]{3,30}$/.test(value)) throw new Error('Use 3–30 letters, numbers, dots, or underscores for the username.');
  return value.toLowerCase();
}
