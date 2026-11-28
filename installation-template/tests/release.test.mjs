import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePin, resolveRelease } from '../scripts/release.mjs';
const pin = { repository: 'buildsbyben/household-budget', version: 'v1.0.0', commit: 'a'.repeat(40) };
test('only exact stable version and commit pins from the expected source are accepted', () => {
  assert.deepEqual(validatePin(pin), pin);
  for (const patch of [{repository:'other/source'}, {version:'main'}, {version:'v1.0.0-rc.1'}, {commit:'main'}, {commit:'a'.repeat(39)}]) assert.throws(() => validatePin({...pin,...patch}));
});
test('release selection resolves a published stable release to its immutable commit', async () => {
  const get = async path => path.startsWith('releases/') ? {tag_name:'v1.0.0',draft:false,prerelease:false} : {sha:pin.commit};
  assert.deepEqual(await resolveRelease('v1.0.0',get),pin);
  for (const patch of [{draft:true}, {prerelease:true}, {tag_name:'v2.0.0'}]) {
    await assert.rejects(resolveRelease('v1.0.0', async path => path.startsWith('releases/') ? {...await get(path),...patch} : get(path)));
  }
});
