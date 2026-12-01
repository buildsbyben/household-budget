import type { D1Database } from '@cloudflare/workers-types';
import { backupCalendar, restoreBudgetMonth, type BackupReference } from '../shared/backups.ts';
import type { Budget, Transaction } from '../shared/budget.ts';
import { canonical, validateBudget, validateTransition } from '../shared/budget-document.ts';
type Member = { id: string; role: string; name: string; username: string };
function authorUpdates(saved: Budget, incoming: Budget) {
  const original = new Map(incoming.transactions.map(entry => [entry.id, entry.addedBy]));
  return Object.fromEntries(saved.transactions.filter(entry => entry.addedBy && canonical(entry.addedBy) !== canonical(original.get(entry.id))).map(entry => [entry.id, entry.addedBy!]));
}
type Row = { version: number; document: string; operation_id: string; content_hash: string; updated_at: number; updated_by: string };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
export async function budgetStorage(request: Request, db: D1Database, member: Member): Promise<Response> {
  const path = new URL(request.url).pathname;
  if (request.method === 'GET') {
    if (path === '/api/budget/revisions') {
      const rows = await db.prepare('SELECT r.version, r.updated_at AS updatedAt, u.name AS updatedBy FROM budget_revision r JOIN user u ON u.id = r.updated_by ORDER BY r.version DESC LIMIT 10').all();
      return json({ revisions: rows.results });
    }
    if (path === '/api/budget/backups') {
      const current = await db.prepare('SELECT document FROM household_budget WHERE id = 1').first<{ document: string }>();
      const calendar = backupCalendar(current ? JSON.parse(current.document).timezone : 'UTC');
      const rows = await db.prepare(`SELECT b.kind, b.period, b.slot, b.version, b.updated_at AS updatedAt, u.name AS updatedBy FROM budget_backup b JOIN user u ON u.id = b.updated_by
        WHERE b.kind = 'weekly' OR (b.kind = 'monthly' AND b.period >= ?) ORDER BY b.period DESC, b.slot DESC`).bind(calendar.oldestMonth).all();
      return json({ backups: rows.results });
    }
    const backupMatch = /^\/api\/budget\/backups\/(weekly|monthly)\/(\d{4}-\d{2})\/(final|\d{4}-\d{2}-\d{2})$/.exec(path);
    if (backupMatch) {
      const row = await db.prepare('SELECT document, version FROM budget_backup WHERE kind = ? AND period = ? AND slot = ?').bind(...backupMatch.slice(1)).first<{ document: string; version: number }>();
      return row ? json({ budget: JSON.parse(row.document), version: row.version }) : json({ error: 'That backup is no longer available.' }, 404);
    }
    const match = /^\/api\/budget\/revisions\/(\d+)$/.exec(path);
    if (path !== '/api/budget' && !match) return json({ error: 'Not found.' }, 404);
    // Read only the small version column for unchanged authenticated polls.
    if (path === '/api/budget' && request.headers.has('X-Budget-Version')) {
      const current = await db.prepare('SELECT version FROM household_budget WHERE id = 1').first<{ version: number }>();
      if (request.headers.get('X-Budget-Version') === String(current?.version ?? 0)) return json({ unchanged: true, version: current?.version ?? 0 });
    }
    const row = match ? await db.prepare('SELECT * FROM budget_revision WHERE version = ?').bind(Number(match[1])).first<Row>() : await db.prepare('SELECT * FROM household_budget WHERE id = 1').first<Row>();
    return row ? json({ budget: JSON.parse(row.document), version: row.version, updatedAt: row.updated_at }) : json({ budget: null, version: 0 });
  }
  if (path !== '/api/budget' || request.method !== 'POST') return json({ error: 'Not found.' }, 404);
  // Bounded streaming read, before parsing or hashing private budget data.
  if (Number(request.headers.get('Content-Length')) > 800_000) return json({ error: 'Budget is too large to save. Export a backup.' }, 413);
  const reader = request.body?.getReader(); if (!reader) return json({ error: 'Budget data is required.' }, 400);
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (size > 800_000) { await reader.cancel(); return json({ error: 'Budget is too large to save. Export a backup.' }, 413); } chunks.push(value); }
  const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  let body: { budget: unknown; expectedVersion: number; operationId: string; restoreVersion?: number; restoreBackup?: BackupReference };
  try { body = JSON.parse(new TextDecoder().decode(bytes)); } catch { return json({ error: 'Invalid budget request.' }, 400); }
  if (!body || !Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 0 || typeof body.operationId !== 'string' || !/^[a-zA-Z0-9-]{16,100}$/.test(body.operationId)) return json({ error: 'A saved version and operation identity are required.' }, 400);
  const restoring = body.restoreVersion !== undefined || body.restoreBackup !== undefined;
  if (body.restoreVersion !== undefined && body.restoreBackup !== undefined) return json({ error: 'Choose one recovery point.' }, 400);
  if (restoring && member.role !== 'admin') return json({ error: 'Only your admin can restore a saved budget version.' }, 403);
  if (body.restoreVersion !== undefined && (!Number.isSafeInteger(body.restoreVersion) || body.restoreVersion! < 1)) return json({ error: 'Choose a saved budget version.' }, 400);
  let budget;
  try { budget = validateBudget(body.budget); } catch (error) { return json({ error: (error as Error).message }, 400); }
  const requestedDocument = canonical(budget);
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(requestedDocument)))).map(byte => byte.toString(16).padStart(2, '0')).join('');
  const duplicate = await db.prepare('SELECT version, document, content_hash, updated_by, updated_at FROM budget_revision WHERE operation_id = ?').bind(body.operationId).first<Row>();
  if (duplicate) return duplicate.content_hash === hash && duplicate.updated_by === member.id ? json({ version: duplicate.version, updatedAt: duplicate.updated_at, repeated: true, transactionAuthors: authorUpdates(JSON.parse(duplicate.document), budget) }) : json({ error: 'This save identity was already used for different changes.' }, 409);
  if (body.restoreVersion !== undefined) {
    const archived = await db.prepare('SELECT document FROM budget_revision WHERE version = ?').bind(body.restoreVersion).first<{ document: string }>();
    if (!archived) return json({ error: 'That saved version is no longer available. No changes made.' }, 404);
    if (canonical(JSON.parse(archived.document)) !== requestedDocument) return json({ error: 'Restoration must exactly match the selected saved version.' }, 400);
  }
  const previous = await db.prepare('SELECT * FROM household_budget WHERE id = 1').first<Row>();
  if (!previous && member.role !== 'admin') return json({ error: 'Your admin must set up the shared budget first.' }, 403);
  if ((previous?.version ?? 0) !== body.expectedVersion) return json({ error: 'The shared budget changed on another device. Your unsaved changes are preserved.', conflict: true }, 409);
  const previousBudget: Budget | null = previous ? JSON.parse(previous.document) : null;
  if (body.restoreBackup !== undefined) {
    const ref = body.restoreBackup;
    if (!ref || !['weekly', 'monthly'].includes(ref.kind) || !/^\d{4}-\d{2}$/.test(ref.period) || !/^(final|\d{4}-\d{2}-\d{2})$/.test(ref.slot) || !previous) return json({ error: 'Choose a weekly or monthly recovery point.' }, 400);
    const archived = await db.prepare('SELECT document FROM budget_backup WHERE kind = ? AND period = ? AND slot = ?').bind(ref.kind, ref.period, ref.slot).first<{ document: string }>();
    if (!archived) return json({ error: 'That backup is no longer available. No changes made.' }, 404);
    try {
      const expected = restoreBudgetMonth(previousBudget!, JSON.parse(archived.document), ref);
      if (canonical(expected) !== requestedDocument) return json({ error: 'Recovery must exactly match the selected month preview.' }, 400);
    } catch (error) { return json({ error: (error as Error).message }, 400); }
  }

  if (previous && member.role !== 'admin' && canonical(previousBudget!.historicalMonths) !== canonical(budget.historicalMonths)) return json({ error: 'Only your admin can import historical budgets.' }, 403);
  const incoming = budget;
  if (previous && !restoring) {
    const old = previousBudget!;
    const ids = new Set(old.transactions.map(entry => entry.id));
    const addedBy: NonNullable<Transaction['addedBy']> = { id: member.id, name: member.name, username: member.username };
    // Authenticate the actor, ignoring any creator supplied for a new entry.
    // Imported/restored history is not relabeled as if it was entered now.
    budget = { ...budget, transactions: budget.transactions.map(entry => ids.has(entry.id) ? entry : { ...entry, addedBy }) };
  }
  const transactionAuthors = authorUpdates(budget, incoming);
  const document = canonical(budget);
  try { if (previous && !restoring) validateTransition(previousBudget!, budget); } catch (error) { return json({ error: (error as Error).message }, 400); }
  const now = Date.now(), calendar = backupCalendar(budget.timezone, new Date(now));
  const result = await db.prepare(`INSERT INTO household_budget(id, version, document, operation_id, content_hash, updated_by, updated_at, backup_day, backup_week)
    SELECT 1, 1, ?, ?, ?, ?, ?, ?, ? WHERE ? = 0 OR EXISTS (SELECT 1 FROM household_budget WHERE id = 1 AND version = ?)
    ON CONFLICT(id) DO UPDATE SET version = household_budget.version + 1, document = excluded.document,
      operation_id = excluded.operation_id, content_hash = excluded.content_hash, updated_by = excluded.updated_by, updated_at = excluded.updated_at, backup_day = excluded.backup_day, backup_week = excluded.backup_week
    WHERE household_budget.version = ?
    RETURNING version, updated_at`).bind(document, body.operationId, hash, member.id, now, calendar.day, calendar.week, body.expectedVersion, body.expectedVersion, body.expectedVersion).first<{ version: number; updated_at: number }>();
  if (result) return json({ version: result.version, updatedAt: result.updated_at, ...(Object.keys(transactionAuthors).length ? { transactionAuthors } : {}) });
  // A concurrent identical request may have committed between duplicate check and CAS.
  const retry = await db.prepare('SELECT version, document, content_hash, updated_by, updated_at FROM budget_revision WHERE operation_id = ?').bind(body.operationId).first<Row>();
  if (retry?.content_hash === hash && retry.updated_by === member.id) return json({ version: retry.version, updatedAt: retry.updated_at, repeated: true, transactionAuthors: authorUpdates(JSON.parse(retry.document), incoming) });
  return json({ error: 'The shared budget changed on another device. Your unsaved changes are preserved.', conflict: true }, 409);
}
