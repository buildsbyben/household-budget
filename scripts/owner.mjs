#!/usr/bin/env node
import { createInterface } from 'node:readline/promises';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ownerSQL, username, quote } from './owner-sql.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('npm run owner -- <init|reset> --config <installation.jsonc> <--local|--remote>\nPrompts privately for username and new password. No password flags or stdin input accepted.\nRemote mode requires an existing authorized Cloudflare/Wrangler login.');
  process.exit(0);
}
if (!process.stdin.isTTY || !process.stdout.isTTY) { console.error('Run in your own interactive terminal; passwords are never accepted in chat, arguments, or piped stdin.'); process.exit(1); }
let folder;
function hidden(prompt) {
  process.stdout.write(prompt);
  return new Promise((resolve, reject) => {
    let value = '';
    process.stdin.setRawMode(true); process.stdin.resume();
    const finish = () => { process.stdin.off('data', onData); process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write('\n'); };
    const onData = chunk => {
      for (const char of chunk.toString()) {
        if (char === '\u0003') { finish(); reject(new Error('Cancelled.')); return; }
        if (char === '\r' || char === '\n') { finish(); resolve(value); return; }
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else if (char >= ' ' && value.length < 129) value += char;
      }
    };
    process.stdin.on('data', onData);
  });
}
try {
  const mode = args[0];
  if (!['init', 'reset'].includes(mode)) throw new Error('Choose init or reset; see --help.');
  const configIndex = args.indexOf('--config');
  if (configIndex < 0 || !args[configIndex + 1] || args.includes('--remote') === args.includes('--local') || args.length !== 4) throw new Error('Specify --config and exactly one of --local or --remote; see --help.');
  const config = resolve(args[configIndex + 1]);
  const target = args.includes('--remote') ? '--remote' : '--local';
  const wrangler = join(root, 'node_modules/wrangler/bin/wrangler.js');
  const run = extra => {
    try { return execFileSync(process.execPath, [wrangler, 'd1', 'execute', 'DB', '--config', config, target, '--json', ...extra], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 4 * 1024 * 1024 }); }
    catch { throw new Error('Database operation failed. Check the selected config, migrations, Cloudflare authorization, and database state. No raw database output is printed.'); }
  };
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const login = username((await rl.question('Admin username: ')).trim());
  console.log(`Target: ${target.slice(2)} database from ${config}`);
  const confirmation = await rl.question(`Type ${mode} to ${mode === 'init' ? 'create the initial owner-admin' : 'replace the admin password and sign out all devices'}: `);
  rl.close();
  if (confirmation !== mode) throw new Error('Cancelled.');
  const rows = JSON.parse(run(['--command', `SELECT u.id, u.username, (SELECT count(*) FROM account a WHERE a.userId=u.id AND a.providerId='credential') AS credentials FROM user u WHERE u.role='admin';`])).flatMap(item => item.results ?? []);
  if (mode === 'init' && rows.length) throw new Error('An admin already exists; use reset instead.');
  if (mode === 'reset' && (rows.length !== 1 || rows[0].username !== login || rows[0].credentials !== 1)) throw new Error('That username does not match the installed owner-admin with a password. No changes made.');
  const password = await hidden('New password (12–128 characters): ');
  const confirmationPassword = await hidden('Repeat password: ');
  if (password !== confirmationPassword) throw new Error('Passwords do not match.');
  folder = mkdtempSync(join(tmpdir(), 'household-owner-'));
  const path = join(folder, 'change.sql');
  writeFileSync(path, await ownerSQL(mode, login, password), { mode: 0o600 });
  run(['--file', path]);
  const check = JSON.parse(run(['--command', `SELECT count(*) AS found FROM user u JOIN account a ON a.userId=u.id WHERE u.role='admin' AND u.username=${quote(login)} AND a.providerId='credential';`])).flatMap(item => item.results ?? []);
  if (check[0]?.found !== 1) throw new Error('Could not verify the owner record. Inspect the database before retrying.');
  console.log(mode === 'init' ? 'Owner-admin created. Sign in at your app address.' : 'Admin password replaced. Old sessions revoked. Sign in with the new password.');
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { if (folder) rmSync(folder, { recursive: true, force: true }); }
