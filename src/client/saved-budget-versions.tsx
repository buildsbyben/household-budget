import React, { useEffect, useRef, useState } from 'react';
import { useAccounts } from './accounts.tsx';
import { useSharedBudget, readResponse, downloadBudget } from './shared-budget.tsx';
import { backupPath, type BudgetBackup } from '../shared/backups.ts';
import { monthLabel } from '../shared/budget.ts';
export function SavedBudgetVersions() {
  const { demo, user } = useAccounts(); const { budget, version, saving, restore, restoreBackup } = useSharedBudget();
  const [revisions, setRevisions] = useState<{ version: number; updatedAt: number; updatedBy: string }[]>([]);
  const [backups, setBackups] = useState<BudgetBackup[]>([]), [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [selectedRecovery, setSelectedRecovery] = useState<{ version: number; updatedAt: number; updatedBy: string } | null>(null);
  const recentDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (selectedRecovery) recentDialog.current?.showModal(); else recentDialog.current?.close(); }, [selectedRecovery]);
  const recoveryDate = (timestamp: number) => new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const recoveryTime = (timestamp: number) => new Date(timestamp).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  useEffect(() => {
    if (demo) return;
    const controller = new AbortController();
    void Promise.all(['/api/budget/backups', '/api/budget/revisions'].map(path => fetch(path, { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) }).then(readResponse)))
      .then(([points, recent]) => { setBackups(points.backups); setRevisions(recent.revisions); setError(''); })
      .catch(() => { if (!controller.signal.aborted) setError('Could not load recovery points.'); });
    return () => controller.abort();
  }, [demo, version, attempt]);
  if (demo) return null;
  const download = async (path: string, filename: string) => { try { const data = await readResponse(await fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(15000) })); if (!data.budget) throw new Error(); downloadBudget(data.budget, filename); } catch { setError('Could not download that recovery point.'); } };
  return <section className="saved-budget-versions"><h3>Recovery points</h3><p>Weekly snapshots for the open month and finalized months for two years. Downloads contain the full saved budget; Recover month changes only the selected month.</p>{error && <p role="alert">{error} <button onClick={() => setAttempt(value => value + 1)}>Retry recovery points</button></p>}
    {(['weekly', 'monthly'] as const).map(kind => <section className="backup-group" key={kind}><h4>{kind === 'weekly' ? 'This month’s weekly backups' : 'Finalized months'}</h4>
      {!backups.some(backup => backup.kind === kind) && <p>{kind === 'weekly' ? 'Weekly recovery points appear as you save changes.' : 'Closing a month keeps its finalized snapshot here.'}</p>}
      <ul>{backups.filter(backup => backup.kind === kind).map(backup => { const label = kind === 'monthly' ? monthLabel(backup.period) : `Week of ${backup.slot} · ${monthLabel(backup.period)}`; return <li key={backupPath(backup)}><span><strong>{label}</strong><small>Saved {new Date(backup.updatedAt).toLocaleString()} · {backup.updatedBy}</small></span><div className="backup-actions"><button aria-label={`Download ${label}`} onClick={() => void download(backupPath(backup), `household-budget-${kind}-${backup.period}-${backup.slot}.json`)}>Download</button>{user?.role === 'admin' && <button disabled={saving || (kind === 'monthly' ? !budget.monthClosures?.[backup.period] : budget.activeMonth !== backup.period)} aria-label={`Recover ${label}`} onClick={() => void restoreBackup({ kind: backup.kind, period: backup.period, slot: backup.slot }).catch(problem => setError((problem as Error).message))}>Recover month</button>}</div></li>; })}</ul>
    </section>)}
    <details className="recent-recovery"><summary>Recent recovery · last 10 saves</summary><p>For undoing a recent mistake. Restoring one replaces the entire budget, including changes made afterward.</p>
      <ul className="recent-recovery-grid">{revisions.map(revision => <li key={revision.version}><button className="recent-recovery-point" aria-label={`${revision.version === version ? 'Current save' : 'Recovery point'} ${recoveryDate(revision.updatedAt)} at ${recoveryTime(revision.updatedAt)}`} onClick={() => setSelectedRecovery(revision)}><time dateTime={new Date(revision.updatedAt).toISOString()}><strong>{recoveryDate(revision.updatedAt)}</strong><span>{recoveryTime(revision.updatedAt)}</span></time></button></li>)}</ul>
    </details>
    <dialog ref={recentDialog} className="shared-recovery recent-recovery-dialog" aria-labelledby="recent-recovery-title" onCancel={event => { event.preventDefault(); setSelectedRecovery(null); }}>
      {selectedRecovery && <><h2 id="recent-recovery-title">Recovery point</h2>{error && <p role="alert">{error} <button onClick={() => setAttempt(value => value + 1)}>Retry recovery points</button></p>}<p><strong>{recoveryDate(selectedRecovery.updatedAt)}</strong><br />{recoveryTime(selectedRecovery.updatedAt)} · {selectedRecovery.updatedBy}</p>
        {selectedRecovery.version === version ? <p>This is the current save.</p> : <p>Restoring replaces the entire budget, including changes made afterward.</p>}
        <div className="shared-actions"><button onClick={() => void download(`/api/budget/revisions/${selectedRecovery.version}`, `household-budget-${new Date(selectedRecovery.updatedAt).toISOString().replaceAll(':', '-')}.json`)}>Download backup</button>
          {user?.role === 'admin' && selectedRecovery.version !== version && <button className="primary" disabled={saving} onClick={() => { const point = selectedRecovery; setSelectedRecovery(null); void restore(point.version, `${recoveryDate(point.updatedAt)} at ${recoveryTime(point.updatedAt)}`); }}>Restore budget</button>}
          <button onClick={() => setSelectedRecovery(null)}>Close</button></div></>}
    </dialog>
  </section>;
}
