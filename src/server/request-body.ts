/** Limit bytes while streaming, including chunked requests without Content-Length. */
export class RequestBodyError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) { super(message); this.statusCode = statusCode; }
}
export async function accountBody(request: Request): Promise<{ raw: string; input: Record<string, unknown> }> {
  const limit = 4096;
  if (Number(request.headers.get('Content-Length')) > limit) throw new RequestBodyError('Request too large.', 413);
  const reader = request.body?.getReader();
  if (!reader) throw new RequestBodyError('A JSON object is required.', 400);
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new RequestBodyError('Request too large.', 413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  let input: unknown; const raw = new TextDecoder().decode(bytes);
  try { input = JSON.parse(raw); } catch { throw new RequestBodyError('Invalid JSON request.', 400); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new RequestBodyError('A JSON object is required.', 400);
  return { raw, input: input as Record<string, unknown> };
}
