#!/usr/bin/env node
// Installer-only: generates a claim key, not an application username/password.
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unstable_readConfig } from 'wrangler';
const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('npm run setup -- --config <installation.jsonc> --remote\nRun in your own terminal after deployment/migrations/AUTH_SECRET. Prints a private setup link for an EMPTY installation only. Existing owners are never changed.');
  process.exit(0);
}
try {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Run in your own interactive terminal. The private setup link must not be logged or pasted into chat.');
  const index = args.indexOf('--config');
  if (args.length !== 3 || index < 0 || !args[index + 1] || !args.includes('--remote')) throw new Error('Specify --config and --remote; see --help.');
  const config = resolve(args[index + 1]), wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
  const settings = unstable_readConfig({ config }), origin = settings.vars?.APP_ORIGIN;
  if (typeof origin !== 'string' || !origin.startsWith('https://') || new URL(origin).origin !== origin || settings.vars?.DEMO_MODE === 'true') throw new Error('Use an account-enabled installation config with an exact HTTPS APP_ORIGIN.');
  const inspect = () => {
    let result;
    try { result = JSON.parse(execFileSync(process.execPath, [wrangler, 'd1', 'execute', 'DB', '--config', config, '--remote', '--json', '--command', 'SELECT (SELECT COUNT(*) FROM user) + (SELECT COUNT(*) FROM household_budget) + (SELECT COUNT(*) FROM budget_revision) AS records;'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })); }
    catch { throw new Error('Could not inspect the installation. Check Cloudflare authorization, configuration and migrations.'); }
    const rows = result.flatMap(item => item.results ?? []);
    if (rows[0]?.records !== 0) throw new Error('This installation already has accounts or budget data. No setup secret or account was changed. Use ordinary sign-in or owner recovery.');
  };
  inspect();
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`Enable initial admin setup for ${origin}? Type setup: `); rl.close();
  if (answer !== 'setup') throw new Error('Cancelled.');
  // Inspect again after confirmation; never rotate AUTH_SECRET or an owner password.
  inspect();
  const key = randomBytes(32).toString('hex');
  try { execFileSync(process.execPath, [wrangler, 'secret', 'put', 'SETUP_KEY', '--config', config], { cwd: root, input: key + '\n', stdio: ['pipe', 'pipe', 'pipe'] }); }
  catch { throw new Error('Could not set the setup key. Inspect Cloudflare state before retrying. No username/password was created.'); }
  console.log(`\nOpen this PRIVATE link to choose your admin username/password:\n${origin}/#setup=${key}\n\nDo not share the link. It stops working after setup. You may remove SETUP_KEY from Worker secrets once your household is created.`);
} catch (error) { console.error(error.message); process.exitCode = 1; }
