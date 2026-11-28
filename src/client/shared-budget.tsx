import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { type Budget, type Transaction, monthInZone } from '../shared/budget.ts';
import { activeBudgetMonth } from '../shared/closeout.ts';
import { canonical, validateBudget } from '../shared/budget-document.ts';
import { demoBudget } from '../shared/demo.ts';
import { useAccounts, AccountProfile } from './accounts.tsx';
import { backupPath, restoreBudgetMonth, type BackupReference } from '../shared/backups.ts';
import { monthLabel } from '../shared/budget.ts';
import { refreshDelay } from '../shared/refresh-policy.ts';
import { StartupSplash } from './startup-splash.tsx';
const legacyKey = 'household-budget-prototype-v1';
type Pending = { budget: Budget; expectedVersion: number; operationId: string; restoreVersion?: number; restoreBackup?: BackupReference };
type SharedState = { budget: Budget; save: (budget: Budget) => void; saving: boolean; version: number; restore: (version: number, label?: string) => Promise<void>; restoreBackup: (backup: BackupReference) => Promise<void> };
const Shared = createContext<SharedState | null>(null);
export function useSharedBudget() { const value = useContext(Shared); if (!value) throw new Error('Budget is not ready.'); return value; }
function downloadRaw(value: string, filename: string) { const url = URL.createObjectURL(new Blob([value], { type: 'application/json' })); const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
function legacyBudget(): Budget | null {
  try { const raw = localStorage.getItem(legacyKey); if (!raw) return null; const budget = validateBudget(JSON.parse(raw)); return { ...budget, activeMonth: activeBudgetMonth(budget) }; } catch { return null; }
}
function blankBudget(): Budget {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', activeMonth = monthInZone(timezone);
  return { schemaVersion: 1, currency: 'USD', timezone, sessionDays: 14, activeMonth, lines: [], transactions: [], plans: { [activeMonth]: {} } };
}
export function downloadBudget(budget: Budget, filename = 'household-budget-backup.json') {
  const url = URL.createObjectURL(new Blob([JSON.stringify(budget, null, 2)], { type: 'application/json' }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function readResponse(response: Response) {
  let data; try { data = await response.json(); } catch { throw new Error('Could not reach shared budget storage.'); }
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Could not save the shared budget.');
  return data;
}
export function SharedBudgetGate({ children }: { children: React.ReactNode }) {
  const { demo, user, refresh: refreshAccount } = useAccounts();
  const [budget, setBudget] = useState<Budget | null>(null), [phase, setPhase] = useState<'loading' | 'setup' | 'ready' | 'unavailable'>('loading');
  const [error, setError] = useState(''), [saving, setSaving] = useState(false), [version, setVersion] = useState(0);
  const [candidate, setCandidate] = useState<Budget | null>(() => legacyBudget()), [showAccount, setShowAccount] = useState(false);
  const [setupBusy, setSetupBusy] = useState(false), [recovered, setRecovered] = useState(false);
  const versionRef = useRef(0), pending = useRef<Pending | null>(null), flight = useRef(false), failure = useRef(false), timer = useRef<ReturnType<typeof setTimeout> | null>(null), mounted = useRef(true), loadingRemote = useRef(false), durable = useRef(true);
  // Keep the exact in-flight identity even if newer edits replace the queued draft.
  const uncertain = useRef<Pending | null>(null);
  const lastRemote = useRef(0), lastActivity = useRef(Date.now()), refreshFailures = useRef(0);
  const recoveryDialog = useRef<HTMLDialogElement>(null), unreadable = useRef<string | null>(null);
  const [legacyRaw] = useState(() => { try { return localStorage.getItem(legacyKey); } catch { return null; } });
  const key = `household-budget-unsaved:${user?.id ?? 'demo'}`;
  function persist() { try { if (pending.current) localStorage.setItem(key, JSON.stringify({ ...pending.current, ...(uncertain.current ? { retry: uncertain.current } : {}) })); else localStorage.removeItem(key); durable.current = true; } catch { durable.current = false; } }
  function accept(next: Budget, revision: number) { versionRef.current = revision; setVersion(revision); setBudget(next); setPhase('ready'); }
  async function remote(knownVersion?: number) { lastRemote.current = Date.now(); return readResponse(await fetch('/api/budget', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(15000), ...(knownVersion === undefined ? {} : { headers: { 'X-Budget-Version': String(knownVersion) } }) })); }
  async function refreshRemote(force = false) {
    if (document.visibilityState === 'hidden' || demo || loadingRemote.current || pending.current || flight.current || failure.current || (!force && document.querySelector('form, [role=dialog], dialog[open], input:focus, textarea:focus, select:focus, [contenteditable=true]:focus'))) return;
    loadingRemote.current = true;
    try { const data = await remote(versionRef.current); refreshFailures.current = 0; if (!mounted.current || pending.current || flight.current || (!force && document.querySelector('form, [role=dialog], dialog[open], input:focus, textarea:focus, select:focus, [contenteditable=true]:focus'))) return;
      if (data.budget && data.version > versionRef.current) accept(validateBudget(data.budget), data.version);
    } catch { refreshFailures.current++; /* Saves surface actionable failures; transient background checks do not discard the displayed version. */ }
    finally { loadingRemote.current = false; }
  }
  async function flush() {
    if (flight.current || failure.current || !pending.current) return;
    flight.current = true; const submitted = uncertain.current ?? pending.current;
    uncertain.current = submitted; persist();
    try {
      const data = await readResponse(await fetch('/api/budget', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(submitted), signal: AbortSignal.timeout(15000) }));
      if (!mounted.current) return;
      versionRef.current = data.version; setVersion(data.version);
      if (data.transactionAuthors && Object.keys(data.transactionAuthors).length) {
        const authors: Record<string, NonNullable<Transaction['addedBy']>> = data.transactionAuthors;
        const apply = (value: Budget): Budget => ({ ...value, transactions: value.transactions.map(entry => authors[entry.id] ? { ...entry, addedBy: authors[entry.id] } : entry) });
        setBudget(current => current ? apply(current) : current);
        if (pending.current && pending.current !== submitted) pending.current = { ...pending.current, budget: apply(pending.current.budget) };
      }

      uncertain.current = null;
      if (pending.current?.operationId === submitted.operationId) pending.current = null;
      else if (pending.current) pending.current = { ...pending.current, expectedVersion: data.version, operationId: crypto.randomUUID() };
      persist(); setRecovered(false); setError('');
      lastRemote.current = Date.now(); refreshFailures.current = 0;
    } catch (problem) {
      if (!mounted.current) return;
      // An uncertain response retries this exact operation, never invents a second save.
      failure.current = true; setError(problem instanceof Error ? problem.message : 'Shared save failed. Your changes are still here.');
    } finally {
      flight.current = false;
      if (mounted.current) {
        setSaving(Boolean(pending.current));
        if (pending.current && !failure.current) timer.current = setTimeout(() => void flush(), 200);
        // The accepted save already supplies the authoritative version.
        // The next background check catches changes from other members.
      }
    }
  }
  function save(next: Budget) {
    if (failure.current) return;
    const validated = validateBudget(next);
    // Avoid writing a new revision/checkpoint for an unchanged edit. Compare the
    // newest queued draft first so reverting an in-flight edit still gets saved.
    const latest = pending.current?.budget ?? budget;
    if (latest && canonical(validated) === canonical(latest)) return;
    setBudget(validated);
    if (demo) { try { localStorage.setItem(legacyKey, JSON.stringify(validated)); setError(''); } catch { setError('Could not save on this device. Download a backup before closing this tab.'); } return; }
    pending.current = { budget: validated, expectedVersion: versionRef.current, operationId: crypto.randomUUID() };
    persist(); setSaving(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 400);
  }
  async function load() {
    setError(''); setPhase('loading');
    try {
      if (demo) { const initial = legacyBudget() ?? demoBudget(); accept({ ...initial, activeMonth: activeBudgetMonth(initial) }, 0); return; }
      const data = await remote(); if (!mounted.current) return;
      let stored: Pending | null = null;
      let raw: string | null = null; try { raw = localStorage.getItem(key); } catch { durable.current = false; }
      if (raw) try {
        const value = JSON.parse(raw);
        if (!Number.isSafeInteger(value.expectedVersion) || typeof value.operationId !== 'string') throw new Error();
        stored = { budget: validateBudget(value.budget), expectedVersion: value.expectedVersion, operationId: value.operationId, ...(value.restoreVersion === undefined ? {} : { restoreVersion: value.restoreVersion }), ...(value.restoreBackup === undefined ? {} : { restoreBackup: value.restoreBackup }) };
        if (value.retry) {
          if (!Number.isSafeInteger(value.retry.expectedVersion) || typeof value.retry.operationId !== 'string') throw new Error();
          uncertain.current = { ...value.retry, budget: validateBudget(value.retry.budget) };
        }
      } catch { unreadable.current = raw; failure.current = true; setError('A stored unsaved draft could not be read. Download its original data before using the latest shared budget.'); }
      if (stored) { pending.current = stored; accept(stored.budget, stored.expectedVersion); failure.current = true; setSaving(true); setRecovered(true); setError('Unsaved changes from your previous visit are preserved. Retry their save or download a backup before using the latest shared budget.'); }
      else if (data.budget) accept(validateBudget(data.budget), data.version);
      else { versionRef.current = 0; setPhase('setup'); }
    } catch { if (mounted.current) { setPhase('unavailable'); setError('Could not load the shared budget. Check your connection and retry.'); } }
  }
  useEffect(() => { mounted.current = true; void load(); return () => { mounted.current = false; if (timer.current) clearTimeout(timer.current); }; }, [demo, user?.id]);
  useEffect(() => {
    if (demo || phase !== 'ready') return;
    const check = () => {
      if (Date.now() - lastRemote.current >= refreshDelay(Date.now() - lastActivity.current, refreshFailures.current)) void refreshRemote();
    };
    const resume = () => {
      if (document.visibilityState === 'hidden') return;
      lastActivity.current = Date.now(); refreshFailures.current = 0; void refreshRemote();
    };
    const activity = () => {
      const idle = Date.now() - lastActivity.current; lastActivity.current = Date.now();
      if (idle >= 60_000) void refreshRemote();
    };
    const beforeUnload = (event: BeforeUnloadEvent) => { if (pending.current) { event.preventDefault(); event.returnValue = ''; } };
    document.addEventListener('visibilitychange', resume);
    const interval = setInterval(check, 15000);
    window.addEventListener('focus', resume); window.addEventListener('online', resume); window.addEventListener('beforeunload', beforeUnload);
    const activityEvents = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    for (const event of activityEvents) window.addEventListener(event, activity, { passive: true });
    return () => {
      document.removeEventListener('visibilitychange', resume); clearInterval(interval);
      window.removeEventListener('focus', resume); window.removeEventListener('online', resume); window.removeEventListener('beforeunload', beforeUnload);
      for (const event of activityEvents) window.removeEventListener(event, activity);
    };
  }, [phase, demo]);
  useEffect(() => { const dialog = recoveryDialog.current; if (!dialog) return; if (error && phase === 'ready' && !demo && !dialog.open) dialog.showModal(); else if ((!error || phase !== 'ready') && dialog.open) dialog.close(); }, [error, phase, demo]);
  async function initialize(next: Budget) {
    if (setupBusy) return; setSetupBusy(true); setError('');
    try { const validated = validateBudget(next); if (unreadable.current) { localStorage.setItem(key + ':recovery', unreadable.current); unreadable.current = null; } failure.current = false; accept(validated, 0); pending.current = { budget: validated, expectedVersion: 0, operationId: crypto.randomUUID() }; persist(); setSaving(true); await flush(); }
    catch (problem) { setError((problem as Error).message); } finally { setSetupBusy(false); }
  }
  async function restore(revision: number, label?: string) {
    if (pending.current || flight.current) return;
    const expectedVersion = versionRef.current;
    if (!confirm(`Restore ${label ? `the saved budget from ${label}` : 'this saved budget'} for everyone in your household? This replaces the current budget; the current save remains available as a backup.`)) return;
    try {
      const data = await readResponse(await fetch(`/api/budget/revisions/${revision}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) }));
      if (!data.budget) throw new Error('That saved version is no longer available.');
      const next = validateBudget(data.budget);
      if (pending.current || flight.current || versionRef.current !== expectedVersion) throw new Error('The shared budget changed while loading this recovery point. Try again.');
      pending.current = { budget: next, expectedVersion, operationId: crypto.randomUUID(), restoreVersion: revision };
      setBudget(next); persist(); setSaving(true); await flush();
    } catch (problem) { setError((problem as Error).message); }
  }
  async function restoreBackup(backup: BackupReference) {
    if (pending.current || flight.current || !budget) return;
    const expectedVersion = versionRef.current;
    try {
      const data = await readResponse(await fetch(backupPath(backup), { cache: 'no-store', signal: AbortSignal.timeout(15000) }));
      if (!data.budget) throw new Error('That backup is no longer available.');
      const next = restoreBudgetMonth(budget, validateBudget(data.budget), backup);
      if (pending.current || flight.current || versionRef.current !== expectedVersion) throw new Error('The shared budget changed while loading this recovery point. Try again.');
      if (!confirm(`Recover ${monthLabel(backup.period)} from this ${backup.kind === 'weekly' ? 'weekly recovery point' : 'finalized snapshot'}? Only this month’s amounts and activity will be replaced. Later plans, transactions and carryover balances, household settings and item organization are preserved.`)) return;
      pending.current = { budget: next, expectedVersion, operationId: crypto.randomUUID(), restoreBackup: backup };
      setBudget(next); persist(); setSaving(true); await flush();
    } catch (problem) { setError((problem as Error).message); throw problem; }
  }
  async function useLatest() {
    if (!confirm('Use the latest shared budget instead of this unsaved draft? Download your draft first if you need to reapply its changes.')) return;
    try {
      const data = await remote(); if (!data.budget) throw new Error('No shared budget exists yet. Retry your setup save instead.');
      const next = validateBudget(data.budget);
      // Retain the last rejected draft locally for recovery, scoped to this account.
      if (pending.current || unreadable.current) { try { localStorage.setItem(key + ':recovery', unreadable.current ?? JSON.stringify(pending.current)); } catch { throw new Error('Could not preserve the draft on this device. Download it before trying again.'); } }
      pending.current = null; uncertain.current = null; unreadable.current = null; persist(); failure.current = false; setSaving(false); setError(''); setRecovered(false); accept(next, data.version);
    } catch (problem) { setError((problem as Error).message); }
  }
  if (phase === 'loading') return <StartupSplash />;
  if (phase !== 'ready' || !budget) return <div className="auth-page"><header><h1>Household Budget</h1></header><main className="auth-card card shared-setup">
    {phase === 'unavailable' ? <><p role="alert">{error}</p><button className="primary full" onClick={() => void load()}>Retry connection</button></> : <>
      <h2>Set up your shared budget</h2>{error && <p role="alert" className="error">{error}</p>}
      {user?.role === 'admin' ? <><p>Choose one budget for everyone in your household. Nothing saved in this browser will be uploaded until you choose it.</p>
        <button className="primary full" disabled={setupBusy} onClick={() => void initialize(blankBudget())}>Start a new budget</button>
        {legacyRaw && !candidate && <p>A budget was found in this browser but could not be validated. <button onClick={() => downloadRaw(legacyRaw, 'original-browser-budget.json')}>Download original browser data</button></p>}
        {unreadable.current && <button onClick={() => downloadRaw(unreadable.current!, 'original-unsaved-draft.json')}>Download stored draft</button>}
        <label>Or choose a budget backup<input type="file" accept=".json,application/json" disabled={setupBusy} onChange={async event => { const file = event.currentTarget.files?.[0]; if (!file) return; try { if (file.size > 750000) throw new Error('This backup is too large.'); const value = validateBudget(JSON.parse(await file.text())); setCandidate({ ...value, activeMonth: activeBudgetMonth(value) }); setError(''); } catch (problem) { setError((problem as Error).message); } }} /></label>
        {candidate && <section aria-label="Budget to import"><h3>Review before sharing</h3><p>{candidate.lines.length} items · {candidate.transactions.length} transactions · {Object.keys(candidate.plans).length} planned months.</p><details><summary>Review budget items</summary><ul>{candidate.lines.slice(0, 100).map(line => <li key={line.id}>{line.section} · {line.name}</li>)}</ul>{candidate.lines.length > 100 && <p>Download the backup to review all items.</p>}</details><button className="full" onClick={() => downloadBudget(candidate, 'browser-budget-backup.json')}>Download this budget first</button><form onSubmit={event => { event.preventDefault(); void initialize(candidate); }}><label className="check"><input type="checkbox" required /> I reviewed this budget and want to share it with my household.</label><button className="primary full" disabled={setupBusy}>Use this budget for our household</button></form></section>}
      </> : <><p>Your household admin needs to start or import the shared budget first.</p><button className="primary full" onClick={() => void load()}>Check again</button></>}
    </>}
    <button className="full" onClick={() => setShowAccount(!showAccount)}>{showAccount ? 'Hide account settings' : 'Account settings'}</button>{showAccount && <AccountProfile />}
  </main></div>;
  return <Shared.Provider value={{ budget, save, saving, version, restore, restoreBackup }}>
    <div inert={Boolean(pending.current?.restoreVersion || pending.current?.restoreBackup)}>{children}</div>
    {saving && !error && !demo && <p className="shared-saving" role="status">Saving household budget…</p>}
    {demo && error && <aside className="shared-error" role="alert">{error}<button onClick={() => downloadBudget(budget)}>Download backup</button></aside>}
    <dialog ref={recoveryDialog} className="shared-recovery" aria-labelledby="shared-recovery-title" onCancel={event => event.preventDefault()}><h2 id="shared-recovery-title">{recovered ? 'Recover unsaved changes' : 'Budget not saved yet'}</h2><p role="alert">{error}</p><p>Your changes have not been discarded.{!durable.current && ' Keep this tab open: a device backup could not be written.'}</p><div className="shared-actions"><button className="primary full" disabled={flight.current || !pending.current} onClick={() => { failure.current = false; setError(''); void flush(); }}>Retry save</button><button className="full" onClick={() => { if (unreadable.current) downloadRaw(unreadable.current, 'original-unsaved-draft.json'); else downloadBudget(budget, 'unsaved-household-budget.json'); }}>Download my unsaved changes</button><button className="full" onClick={() => void useLatest()}>Use latest shared budget</button><button className="full" onClick={() => { void refreshAccount().catch(() => setError('Could not check sign-in. Check your connection and retry.')); }}>Check sign-in</button></div></dialog>
  </Shared.Provider>;
}
