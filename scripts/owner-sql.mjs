import { hashPassword } from 'better-auth/crypto';
import { randomUUID } from 'node:crypto';
export const quote = value => "'" + String(value).replaceAll("'", "''") + "'";
export function username(value) {
  if (!/^[a-zA-Z0-9_.]{3,30}$/.test(value)) throw new Error('Username must be 3–30 letters, numbers, dots, or underscores.');
  return value.toLowerCase();
}
export async function ownerSQL(mode, login, password) {
  login = username(login);
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) throw new Error('Password must be 12–128 characters.');
  const hash = await hashPassword(password);
  const now = Date.now();
  if (mode === 'reset') {
    // The password trigger revokes sessions in the same SQLite statement.
    return `UPDATE account SET password=${quote(hash)}, updatedAt=${now} WHERE providerId='credential' AND userId=(SELECT id FROM user WHERE username=${quote(login)} AND role='admin');`;
  }
  if (mode !== 'init') throw new Error('Choose init or reset.');
  const id = randomUUID();
  // Wrangler imports the complete SQL file as one D1 transaction.
  return `INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,username,displayUsername,role,banned)
VALUES (${quote(id)},${quote(login)},${quote(id + '@users.invalid')},0,${now},${now},${quote(login)},${quote(login)},'admin',0);
INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt)
VALUES (${quote(randomUUID())},${quote(id)},'credential',${quote(id)},${quote(hash)},${now},${now});`;
}
