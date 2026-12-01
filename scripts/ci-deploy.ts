import { readFile, writeFile, readdir, appendFile, mkdir } from 'node:fs/promises';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

type Binding = { name: string; type: string; id?: string; text?: string; [key: string]: unknown };
type Config = { name: string; main: string; assets: { directory: string; binding: string }; d1_databases: { binding: string; database_id: string; migrations_dir: string }[]; vars: { APP_ORIGIN: string; SESSION_DAYS: string }; [key: string]: unknown };
export function validateConfig(value: unknown): Config {
  assert.ok(value && typeof value === 'object', 'Deployment configuration is required.');
  const c = value as Config;
  const allowed = new Set(['$schema', 'name', 'main', 'compatibility_date', 'compatibility_flags', 'workers_dev', 'preview_urls', 'assets', 'd1_databases', 'vars']);
  assert.ok(Object.keys(c).every(key => allowed.has(key)), 'Unsupported deployment configuration; review it separately.');
  assert.match(c.name, /^[a-z0-9][a-z0-9-]{0,62}$/);
  assert.equal(c.main, 'src/server/index.ts');
  assert.equal(c.assets?.directory, './dist'); assert.equal(c.assets?.binding, 'ASSETS');
  assert.equal(c.d1_databases?.length, 1); assert.equal(c.d1_databases[0].binding, 'DB');
  assert.match(c.d1_databases[0].database_id, /^[0-9a-f-]{36}$/);
  assert.equal(c.d1_databases[0].migrations_dir, 'migrations');
  const origin = new URL(c.vars?.APP_ORIGIN);
  assert.equal(origin.protocol, 'https:'); assert.equal(origin.origin, c.vars.APP_ORIGIN);
  assert.ok(['7', '14', '30'].includes(c.vars.SESSION_DAYS));
  assert.equal(typeof c.workers_dev, 'boolean'); assert.equal(c.preview_urls, false);
  return c;
}
export function assertExistingTarget(config: Config, bindings: Binding[], applied: string[], required: string[]) {
  assert.deepEqual(bindings.filter(b => b.type === 'd1').map(b => [b.name, b.id]), [['DB', config.d1_databases[0].database_id]], 'Remote database binding differs; deployment stopped.');
  for (const [name, text] of Object.entries(config.vars)) {
    assert.ok(bindings.some(b => b.name === name && b.type === 'plain_text' && b.text === text), 'Remote application settings differ; review before deployment.');
  }
  assert.ok(bindings.some(b => b.name === 'AUTH_SECRET' && b.type === 'secret_text'), 'Existing authentication secret is required.');
  assert.ok(bindings.every(b => b.type === 'secret_text' || b.type === 'assets' || b.name === 'DB' || Object.hasOwn(config.vars, b.name)), 'Unexpected binding; review before deployment.');
  assert.ok(required.every(name => applied.includes(name)), 'Pending database migrations; back up, review and apply them separately before deployment.');
}
const canonical = (v: unknown): unknown => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, val]) => [k, canonical(val)])) : v;
export function assertBindingsUnchanged(before: Binding[], after: Binding[]) {
  const ordered = (bindings: Binding[]) => canonical([...bindings].sort((a, b) => a.name.localeCompare(b.name)));
  assert.deepEqual(ordered(after), ordered(before), 'Remote bindings changed; inspect deployment and retain the previous compatible version.');
}
export function assertDeploymentContext(env: NodeJS.ProcessEnv, local = false) {
  if (local) {
    assert.notEqual(env.GITHUB_ACTIONS, 'true', 'Local mode is not permitted in Actions.');
    return;
  }
  assert.ok(env.GITHUB_EVENT_NAME === 'workflow_dispatch' && env.GITHUB_REF === 'refs/heads/main', 'Only manual main workflow runs may deploy.');
}
export function verifyReleaseCheckout(version: string, sha: string, packageVersion: string, head: string, tag: string, dirty: string) {
  assert.match(version, /^v[1-9]\d*\.\d+\.\d+$/);
  assert.match(sha, /^[0-9a-f]{40}$/);
  assert.equal(packageVersion, version.slice(1), 'Package version does not match selected release.');
  assert.equal(head, sha, 'Checkout differs from pinned release.');
  assert.equal(tag, sha, 'Release tag moved or does not match pinned commit.');
  assert.equal(dirty.trim(), '', 'Tracked release files were modified. Use a clean checkout.');
}
export function assertStagingContext(env: NodeJS.ProcessEnv, config: Config, head: string, dirty: string) {
  assert.equal(env.GITHUB_ACTIONS, 'true');
  assert.equal(env.GITHUB_EVENT_NAME, 'push');
  assert.equal(env.GITHUB_REF, 'refs/heads/dev');
  assert.equal(env.GITHUB_REPOSITORY, 'buildsbyben/household-budget');
  assert.match(env.GITHUB_SHA ?? '', /^[0-9a-f]{40}$/);
  assert.equal(head, env.GITHUB_SHA);
  assert.equal(dirty.trim(), '');
  assert.equal(config.name, 'household-budget-staging');
  assert.ok(config.d1_databases[0].database_id === env.STAGING_DATABASE_ID, 'Staging database identity differs.');
  assert.equal(new URL(config.vars.APP_ORIGIN).hostname.split('.')[0], config.name);
}
export async function run(dryRun = false, local = false, staging = false) {
  if (!staging) assertDeploymentContext(process.env, local);
  assert.ok(!(staging && local), 'Staging runs only in the guarded dev workflow.');
  const version = staging ? 'dev' : process.env.RELEASE_VERSION ?? '';
  const sha = staging ? process.env.GITHUB_SHA ?? '' : process.env.RELEASE_SHA ?? '';
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  if (!staging) verifyReleaseCheckout(version, sha, JSON.parse(await readFile('package.json', 'utf8')).version,
    git('rev-parse', 'HEAD'), git('rev-parse', `refs/tags/${version}^{commit}`), git('status', '--porcelain', '--untracked-files=no'));
  const config = validateConfig(JSON.parse(process.env.WORKER_DEPLOY_CONFIG ?? 'null'));
  if (staging) assertStagingContext(process.env, config, git('rev-parse', 'HEAD'), git('status', '--porcelain', '--untracked-files=no'));
  const token = process.env.CLOUDFLARE_API_TOKEN; const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  assert.ok(token && account && /^[0-9a-f]{32}$/.test(account), 'Deployment credentials are incomplete.');
  if (process.env.GITHUB_ACTIONS === 'true') {
    // Mask individual private configuration values, not just its entire JSON string.
    for (const value of [token, account, config.vars.APP_ORIGIN, config.d1_databases[0].database_id]) console.log(`::add-mask::${value}`);
  }
  const currentMain = async () => {
    if (local) return true;
    const repo = process.env.GITHUB_REPOSITORY; const githubToken = process.env.GITHUB_TOKEN;
    assert.ok(repo && githubToken && /^[\w.-]+\/[\w.-]+$/.test(repo), 'GitHub revision verification is required.');
    const response = await fetch(`https://api.github.com/repos/${repo}/git/ref/heads/${staging ? 'dev' : 'main'}`, { headers: { Authorization: `Bearer ${githubToken}`, Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(30000) });
    assert.ok(response.ok, 'Cannot verify the current main revision.');
    return (await response.json() as { object: { sha: string } }).object.sha === process.env.GITHUB_SHA;
  };
  assert.ok(await currentMain(), 'Installation configuration changed; run the workflow again from current main.');
  const cloud = async (path: string, body?: unknown): Promise<any> => {
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(45000) });
    assert.ok(response.ok, 'Cloudflare request failed; provider details withheld.');
    const result = await response.json() as { success: boolean; result: unknown };
    assert.ok(result.success, 'Cloudflare rejected the request; provider details withheld.'); return result.result;
  };
  const worker = `workers/scripts/${config.name}`;
  const before = await cloud(`${worker}/settings`);
  const deployments = await cloud(`${worker}/deployments`);
  const subdomain = await cloud(`${worker}/subdomain`);
  assert.equal(subdomain.enabled, config.workers_dev, 'Worker hostname settings differ.');
  assert.equal(subdomain.previews_enabled, config.preview_urls, 'Worker preview settings differ.');
  const migrationResults = await cloud(`d1/database/${config.d1_databases[0].database_id}/query`, { sql: 'SELECT name FROM d1_migrations ORDER BY id' });
  const applied = migrationResults.flatMap((r: { results: { name: string }[] }) => r.results.map(row => row.name));
  const required = (await readdir('migrations')).filter(name => name.endsWith('.sql'));
  assertExistingTarget(config, before.bindings, applied, required);
  const receipt = resolve(process.env.RUNNER_TEMP ?? '.worker-check-working', 'deployment-before.json');
  await mkdir(resolve(receipt, '..'), { recursive: true });
  await writeFile(receipt, JSON.stringify({ version, sha, deployments, settings: before, subdomain }), { mode: 0o600 });
  await writeFile('wrangler.installation.jsonc', JSON.stringify(config, null, 2), { mode: 0o600 });
  const args = ['node_modules/wrangler/bin/wrangler.js', 'deploy', '--config', 'wrangler.installation.jsonc', '--strict', '--keep-vars'];
  if (dryRun) args.push('--dry-run', '--outdir', '.worker-check-working');
  else {
    // Refuse an outdated installation pin or a concurrently changed Worker.
    assert.ok(await currentMain(), 'Installation configuration changed during preflight; run again.');
    assert.deepEqual(await cloud(`${worker}/deployments`), deployments, 'Another deployment changed the target during preflight.');
    args.push('--tag', sha.slice(0, 12), '--message', `${version} ${sha}`);
  }
  const result = spawnSync(process.execPath, args, { stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
  assert.equal(result.status, 0, 'Wrangler deployment/check failed.');
  if (dryRun) { console.log('Existing-target preflight and exact-config dry run passed; no deployment or migration performed.'); return; }
  assertBindingsUnchanged(before.bindings, (await cloud(`${worker}/settings`)).bindings);
  assert.deepEqual(await cloud(`${worker}/subdomain`), subdomain, 'Worker hostname settings changed.');
  const assets = async (prefix = ''): Promise<string[]> => {
    const paths: string[] = [];
    for (const entry of await readdir(`dist/${prefix}`, { withFileTypes: true })) {
      const path = prefix + entry.name;
      if (entry.isDirectory()) paths.push(...await assets(path + '/'));
      else if (!['_headers', '_redirects', '.assetsignore'].includes(entry.name)) paths.push(path);
    }
    return paths;
  };
  const paths = await assets();
  let mismatches: string[] = [];
  for (let attempt = 0; attempt < 13; attempt++) {
    mismatches = [];
    for (const name of paths) {
      const response = await fetch(`${config.vars.APP_ORIGIN}/${name}`, { headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(30000) });
      if (!response.ok || !Buffer.from(await response.arrayBuffer()).equals(await readFile(`dist/${name}`))) mismatches.push(name);
    }
    if (!mismatches.length) break;
    console.log(`Hosted assets still propagating (${mismatches.length} mismatches); read-only verification attempt ${attempt + 1}/13.`);
    if (attempt < 12) await new Promise(resolve => setTimeout(resolve, 10000));
  }
  assert.deepEqual(mismatches, [], 'Hosted build differs after bounded verification; inspect active version before redeploying.');
  for (const path of ['/api/session', '/api/budget', '/api/users']) {
    const response = await fetch(config.vars.APP_ORIGIN + path, { signal: AbortSignal.timeout(30000) });
    assert.equal(response.status, 401, 'Anonymous access was not denied.'); await response.body?.cancel();
  }
  const final = await cloud(`${worker}/deployments`);
  const deployedVersion = final.deployments[0].versions[0].version_id;
  await writeFile(receipt.replace('-before', '-result'), JSON.stringify({ release: version, sha, version: deployedVersion, previous: deployments.deployments[0].versions[0].version_id }), { mode: 0o600 });
  console.log(`Verified deployment for source ${sha}; bindings preserved, served assets match, anonymous APIs denied.`);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `### Verified Worker deployment\n\nRelease: \`${version}\`\n\nSource: \`${sha}\`\n\nWorker version: \`${deployedVersion}\`\nPrevious compatible Worker version: \`${deployments.deployments[0].versions[0].version_id}\`\n\nAll frontend assets match; existing bindings and hostname settings preserved; anonymous budget/account APIs return 401. No migrations or account/budget writes performed.\n`);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dryRun = process.argv.includes('--dry-run');
  assert.ok(dryRun || process.argv.includes('--deploy'), 'Specify --dry-run or --deploy explicitly.');
  run(dryRun, process.argv.includes('--local'), process.argv.includes('--staging')).catch(error => { console.error(error instanceof Error ? error.message : 'Deployment failed.'); process.exitCode = 1; });
}
