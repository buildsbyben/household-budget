import assert from 'node:assert/strict';
import { readFile, writeFile, appendFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
export function validatePin(pin) {
  assert.equal(pin.repository, 'buildsbyben/household-budget', 'Unexpected source repository.');
  assert.match(pin.version, /^v[1-9]\d*\.\d+\.\d+$/, 'Select a stable release, v1.0.0 or newer.');
  assert.match(pin.commit, /^[0-9a-f]{40}$/, 'Pin a full commit SHA, not a branch.');
  return pin;
}
async function api(path) {
  const token = process.env.UPSTREAM_READ_TOKEN || process.env.GITHUB_TOKEN;
  const r = await fetch(`https://api.github.com/repos/buildsbyben/household-budget/${path}`, {
    headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    signal: AbortSignal.timeout(30000),
  });
  assert.ok(r.ok, `Cannot read source release (HTTP ${r.status}); private source needs authorized read access.`);
  return r.json();
}
export async function resolveRelease(version, get = api) {
  assert.match(version, /^v[1-9]\d*\.\d+\.\d+$/);
  const release = await get(`releases/tags/${version}`);
  assert.equal(release.tag_name, version);
  assert.equal(release.draft, false, 'Draft releases cannot be installed.');
  assert.equal(release.prerelease, false, 'Prereleases cannot be installed.');
  const commit = await get(`commits/${version}`);
  return validatePin({ repository: 'buildsbyben/household-budget', version, commit: commit.sha });
}
export async function main(args) {
  if (args[0] === 'select') {
    const pin = await resolveRelease(args[1]);
    await writeFile('release.json', JSON.stringify(pin, null, 2) + '\n');
    console.log(`Selected ${pin.version} at ${pin.commit}. Review and commit release.json; selection does not deploy.`);
  } else {
    const pin = validatePin(JSON.parse(await readFile('release.json', 'utf8')));
    if (args[0] === 'verify') assert.deepEqual(await resolveRelease(pin.version), pin, 'Release tag changed; refusing deployment.');
    else assert.equal(args[0], 'validate');
    if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `repository=${pin.repository}\nversion=${pin.version}\ncommit=${pin.commit}\n`);
    console.log(`${pin.version} ${pin.commit}`);
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
}
