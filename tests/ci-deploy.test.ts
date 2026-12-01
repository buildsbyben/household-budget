import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateConfig, assertExistingTarget, assertBindingsUnchanged, verifyReleaseCheckout, assertDeploymentContext, assertStagingContext, run } from '../scripts/ci-deploy.ts';
const config = () => ({ name: 'synthetic-household', main: 'src/server/index.ts', workers_dev: true, preview_urls: false, assets: { directory: './dist', binding: 'ASSETS' }, d1_databases: [{ binding: 'DB', database_id: '00000000-0000-4000-8000-000000000001', migrations_dir: 'migrations' }], vars: { APP_ORIGIN: 'https://synthetic.example', SESSION_DAYS: '14' } });
const bindings = () => [{ name: 'DB', type: 'd1', id: config().d1_databases[0].database_id }, { name: 'APP_ORIGIN', type: 'plain_text', text: 'https://synthetic.example' }, { name: 'SESSION_DAYS', type: 'plain_text', text: '14' }, { name: 'AUTH_SECRET', type: 'secret_text' }, { name: 'ASSETS', type: 'assets' }];
test('deployment accepts an existing configured household and all applied migrations', () => { const c = validateConfig(config()); assertExistingTarget(c, bindings(), ['0001.sql', '0002.sql'], ['0001.sql', '0002.sql']); });
test('deployment refuses new/pending migrations without modifying the database', () => { assert.throws(() => assertExistingTarget(validateConfig(config()), bindings(), ['0001.sql'], ['0001.sql', '0002.sql']), /Pending database migrations/); });
test('deployment refuses wrong database, changed origin and missing authentication', () => { const c = validateConfig(config()); for (const b of [bindings().map(b => b.name === 'DB' ? { ...b, id: 'different' } : b), bindings().map(b => b.name === 'APP_ORIGIN' ? { ...b, text: 'https://wrong.example' } : b), bindings().filter(b => b.name !== 'AUTH_SECRET')]) assert.throws(() => assertExistingTarget(c, b, [], [])); });
test('deployment refuses unexpected bindings and executable configuration hooks', () => { assert.throws(() => assertExistingTarget(validateConfig(config()), [...bindings(), { name: 'OTHER_DB', type: 'd1', id: 'other' }], [], [])); assert.throws(() => validateConfig({ ...config(), build: { command: 'unreviewed-command' } }), /Unsupported/); });
test('deployment verifies unchanged bindings independent of provider key order', () => { assertBindingsUnchanged(bindings(), bindings().reverse()); assert.throws(() => assertBindingsUnchanged(bindings(), bindings().filter(b => b.name !== 'AUTH_SECRET'))); });

test('deployment entrypoint rejects pull requests and non-main branches before using credentials', async () => {
  const saved = { event: process.env.GITHUB_EVENT_NAME, ref: process.env.GITHUB_REF };
  try {
    for (const [event, ref] of [['pull_request', 'refs/heads/main'], ['push', 'refs/heads/feature/example']]) {
      process.env.GITHUB_EVENT_NAME = event; process.env.GITHUB_REF = ref;
      await assert.rejects(run(), /Only manual main/);
    }
  } finally {
    if (saved.event === undefined) delete process.env.GITHUB_EVENT_NAME; else process.env.GITHUB_EVENT_NAME = saved.event;
    if (saved.ref === undefined) delete process.env.GITHUB_REF; else process.env.GITHUB_REF = saved.ref;
  }
});


test('release verification refuses moved tags, wrong versions, dirty files and unpinned source', () => {
  const sha = 'a'.repeat(40);
  verifyReleaseCheckout('v1.0.0', sha, '1.0.0', sha, sha, '');
  for (const args of [
    ['v1.0.0', sha, '1.0.0', sha, 'b'.repeat(40), ''],
    ['v1.0.0', sha, '0.6.0', sha, sha, ''],
    ['v1.0.0', sha, '1.0.0', sha, sha, ' M src/server/index.ts'],
    ['v1.0.0', 'main', '1.0.0', sha, sha, ''],
    ['v1.0.0', sha, '1.0.0', 'b'.repeat(40), sha, ''],
  ]) assert.throws(() => verifyReleaseCheckout(...args as [string, string, string, string, string, string]));
});
test('manual release deployment cannot be triggered by pushes, PRs or Actions local-mode bypass', () => {
  assertDeploymentContext({ GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/main' });
  for (const event of ['push', 'pull_request', 'release']) assert.throws(() => assertDeploymentContext({ GITHUB_EVENT_NAME: event, GITHUB_REF: 'refs/heads/main' }));
  assert.throws(() => assertDeploymentContext({ GITHUB_ACTIONS: 'true' }, true));
  assertDeploymentContext({}, true);
});


test('staging cannot deploy a PR, fork, production target, stale checkout, or different database', () => {
  const sha = 'a'.repeat(40);
  const config = JSON.parse(readFileSync('wrangler.installation.example.jsonc', 'utf8'));
  config.name = 'household-budget-staging';
  config.vars.APP_ORIGIN = 'https://household-budget-staging.example.workers.dev';
  const env = { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/dev', GITHUB_REPOSITORY: 'buildsbyben/household-budget', GITHUB_SHA: sha, STAGING_DATABASE_ID: config.d1_databases[0].database_id };
  assertStagingContext(env, config, sha, '');
  for (const changes of [{GITHUB_EVENT_NAME:'pull_request'}, {GITHUB_REF:'refs/heads/main'}, {GITHUB_REPOSITORY:'other/fork'}, {STAGING_DATABASE_ID:'wrong'}]) assert.throws(() => assertStagingContext({...env,...changes}, config, sha, ''));
  assert.throws(() => assertStagingContext(env, {...config,name:'household-budget'}, sha, ''));
  assert.throws(() => assertStagingContext(env, config, 'b'.repeat(40), ''));
  assert.throws(() => assertStagingContext(env, config, sha, ' M source'));
});
