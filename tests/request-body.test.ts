import test from 'node:test';
import assert from 'node:assert/strict';
import { accountBody } from '../src/server/request-body.ts';
const request = (body: string) => new Request('https://test.invalid', { method: 'POST', body });
test('account bodies reject malformed JSON and non-object payloads without service errors', async () => {
  for (const body of ['null', '[]', '1', '"text"', '{']) await assert.rejects(accountBody(request(body)), { statusCode: 400 });
  assert.deepEqual((await accountBody(request('{"name":"Review"}'))).input, { name: 'Review' });
});
test('account body limit counts UTF-8 bytes, not JavaScript characters', async () => {
  await assert.rejects(accountBody(request(JSON.stringify({ name: 'é'.repeat(2100) }))), { statusCode: 413 });
});
test('chunked oversized account bodies stop reading and cancel before parsing', async () => {
  let cancelled = false, pulls = 0;
  const stream = new ReadableStream({ pull(controller) { pulls++; controller.enqueue(new Uint8Array(2048)); }, cancel() { cancelled = true; } });
  await assert.rejects(accountBody(new Request('https://test.invalid', { method: 'POST', body: stream, duplex: 'half' } as RequestInit)), { statusCode: 413 });
  assert.equal(cancelled, true); assert.ok(pulls <= 4);
});
