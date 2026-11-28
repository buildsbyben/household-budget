import { MemberPasswordChange } from './member-onboarding.tsx';
import type { InitialSetup } from './onboarding.tsx';
import { lazyScreen } from './lazy-screen.tsx';
const FirstStartSetup = lazyScreen(async () => { const module = await import('./onboarding.tsx'); return { default: module.FirstStartSetup }; });
import { PasswordInput } from './password-input.tsx';
import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { StartupSplash } from './startup-splash.tsx';
import { ThemePreference } from './theme.tsx';
export type Account = { id: string; username: string; name: string; role: 'admin' | 'user'; banned: number; passwordChangeRequired?: boolean };
type Session = { user: Account | null; demo: boolean; sessionDays: number; refresh: () => Promise<void> };
const Accounts = createContext<Session>({ user: null, demo: true, sessionDays: 14, refresh: async () => {} });
export const useAccounts = () => useContext(Accounts);
export async function api(path: string, body?: unknown) {
  const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(15000), ...(body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  const data = await response.json();
  if (!response.ok) throw new Error(response.status === 429 ? 'Too many attempts. Wait a minute and try again.' : data.error?.message ?? data.error ?? data.message ?? 'Account request failed.');
  return data;
}
export function RecoveryHelp() {
  return <details className="recovery-help"><summary>Forgot password?</summary><p><strong>Household member:</strong> ask your household admin to reset your password.</p><p><strong>Owner-admin:</strong> open your copy of the repository and follow <code>docs/AUTH.md → Admin recovery</code>. Use the recovery command from your own terminal with access to the installation’s Cloudflare account.</p><p>In your repository folder, run <code>npm run owner -- reset --config wrangler.installation.jsonc --remote</code>. To find the admin username, open <a href="https://dash.cloudflare.com/" target="_blank" rel="noreferrer">Cloudflare Dashboard</a> → Storage &amp; databases → D1 → your database → Console. The recovery guide has the lookup query.</p><p>This app does not send password-reset emails. Never paste passwords into chat or directly into a D1 password field.</p></details>;
}
function AccountHeader() {
  return <header><h1><img src="/icon.svg" width="32" height="32" alt="" aria-hidden="true" />Household Budget</h1></header>;
}
export function AccountGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ demo: boolean; user: Account | null; sessionDays: number; setupRequired?: boolean } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [setupCreated, setSetupCreated] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState('');
  const config = useRef<{ mode: string; sessionDays: number; setupRequired?: boolean } | null>(null);
  const flight = useRef<Promise<void> | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retries = useRef(0);
  const mounted = useRef(true);
  // One check at a time: focus, visibility and a resumed timer can fire together.
  // Network failure is not evidence of expiry; only a server denial signs out.
  const check = useCallback((): Promise<void> => {
    if (flight.current) return flight.current;
    if (retryTimer.current) { clearTimeout(retryTimer.current); retryTimer.current = null; }
    const request = (async () => {
      try {
        // Installation mode is stable once configured; session authorization is never cached.
        if (!config.current || config.current.setupRequired) config.current = await api('/api/config');
        const settings = config.current!;
        if (settings.setupRequired && settings.mode !== 'demo') {
          if (mounted.current) { setState({ demo: false, user: null, sessionDays: settings.sessionDays, setupRequired: true }); setError(''); }
          return;
        }
        if (settings.mode === 'demo') {
          if (mounted.current) { setState({ demo: true, user: null, sessionDays: 14 }); setError(''); }
          return;
        }
        const response = await fetch('/api/session', { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(15000) });
        if (response.status === 401 || response.status === 403) {
          if (mounted.current) { setState({ demo: false, user: null, sessionDays: settings.sessionDays }); setError(''); }
          retries.current = 0;
          return;
        }
        if (!response.ok) throw new Error('Account service unavailable. Try again.');
        const session = await response.json();
        if (!session?.user?.id || ![7, 14, 30].includes(session.sessionDays)) throw new Error('Invalid session response.');
        if (mounted.current) { setState({ demo: false, user: session.user, sessionDays: session.sessionDays }); setError(''); }
        retries.current = 0;
      } catch (problem) {
        if (mounted.current) {
          // Retain the mounted budget and open forms, including unsaved input.
          // With no verified session yet, the normal Retry screen remains available.
          setError('Could not reach the account service. Check your connection or retry.');
          if (document.visibilityState !== 'hidden' && retries.current < 2) {
            const delay = [1000, 3000][retries.current++];
            retryTimer.current = setTimeout(() => { retryTimer.current = null; void check().catch(() => {}); }, delay);
          }
        }
        throw problem;
      }
    })();
    flight.current = request;
    void request.finally(() => { if (flight.current === request) flight.current = null; }).catch(() => {});
    return request;
  }, []);
  // Explicit refreshes follow account mutations. Do not reuse a check that began
  // before sign-out, a password change or a profile update.
  async function refresh() {
    if (flight.current) await flight.current.catch(() => {});
    retries.current = 0;
    await check();
  }
  useEffect(() => {
    mounted.current = true;
    const resume = () => {
      if (document.visibilityState === 'hidden') return;
      retries.current = 0;
      void check().catch(() => {});
    };
    resume();
    window.addEventListener('focus', resume);
    window.addEventListener('online', resume);
    window.addEventListener('pageshow', resume);
    document.addEventListener('visibilitychange', resume);
    const timer = window.setInterval(resume, 60000);
    return () => {
      mounted.current = false;
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', resume);
      window.removeEventListener('pageshow', resume);
      document.removeEventListener('visibilitychange', resume);
      window.clearInterval(timer);
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
  }, [check]);
  if (!state && !error) return <StartupSplash />;
  if (!state) return <div className="auth-page"><AccountHeader /><main className="auth-card card"><p role="alert">{error}</p><button onClick={() => { setError(''); void refresh().catch(() => {}); }}>Retry</button></main></div>;
  async function createHousehold(value: InitialSetup) {
    try { await api('/api/setup', value); }
    catch (problem) {
      // The setup response may be lost after the atomic commit. Re-read state
      // before offering a retry; never try to replace an already-created owner.
      const latest = await api('/api/config').catch(() => null);
      if (latest && !latest.setupRequired) { showFirstLogin(); return; }
      throw problem;
    }
    showFirstLogin();
  }
  function showFirstLogin() {
    // Setup never creates a session. The owner explicitly signs in for the first
    // time, including after a lost setup response.
    config.current = null;
    setSetupCreated(true);
    setError('');
    setState({ demo: false, user: null, sessionDays: state!.sessionDays });
  }
  if (state.setupRequired) return <div className="auth-page"><AccountHeader /><main className="settings-detail initial-setup"><FirstStartSetup create={createHousehold} signIn={() => { void refresh().catch(() => {}); }} /></main></div>;
  if (!state.demo && state.user?.role === 'user' && state.user.passwordChangeRequired) return <div className="auth-page"><AccountHeader /><main className="settings-detail initial-setup"><MemberPasswordChange save={async value => {
    let notice = 'Your password has been changed. Sign in again with your new password.';
    try { await api('/api/auth/change-password', value); }
    catch (problem) {
      // A lost response after the password commit must not strand the member in
      // the old session or repeat the password change. Recheck without a cache.
      const session = await fetch('/api/session', { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(15000) }).catch(() => null);
      if (!session || ![401, 403].includes(session.status)) throw problem;
      notice = 'Sign in again. If your password change completed, use your new password; otherwise use your initial password.';
    }
    if (flight.current) await flight.current.catch(() => {});
    setPasswordNotice(notice); setError(''); setState({ demo: false, user: null, sessionDays: state.sessionDays });
  }} signOut={async () => { await api('/api/auth/sign-out', {}); await refresh(); }} /></main></div>;
  if (!state.demo && !state.user) return <div className="auth-page"><AccountHeader /><main className="auth-card card"><h2>Sign in</h2>{passwordNotice && <p role="status">{passwordNotice}</p>}{setupCreated && <p role="status">Your household is ready. Sign in with your new admin username and password.</p>}<form onSubmit={async event => {
    event.preventDefault(); const form = event.currentTarget; const values = new FormData(form); setBusy(true); setError('');
    try { await api('/api/auth/sign-in/username', { username: values.get('username'), password: values.get('password'), rememberMe: true }); form.reset(); setSetupCreated(false); setPasswordNotice(''); await refresh(); }
    catch (error) { setError(error instanceof Error ? error.message : 'Could not sign in.'); }
    finally { setBusy(false); }
  }}><label>Username<input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={30} /></label><label>Password<PasswordInput name="password" autoComplete="current-password" required maxLength={128} /></label>{error && <p role="alert" className="error">{error}</p>}<button className="primary full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button></form><RecoveryHelp /></main></div>;
  return <Accounts.Provider value={{ ...state, refresh }}>{children}</Accounts.Provider>;
}
export function AccountProfile() {
  const { user, demo, refresh } = useAccounts();
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const passwordButton = useRef<HTMLButtonElement>(null);
  const passwordForm = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (changingPassword) passwordForm.current?.querySelector<HTMLInputElement>('input')?.focus();
  }, [changingPassword]);
  function closePassword() { setChangingPassword(false); setError(''); passwordButton.current?.focus(); }
  if (demo) return <><ThemePreference /><div className="account-preview"><div><h2>No account connected</h2><p>Accounts are not connected in this preview.</p></div></div></>;
  return <div className="account-profile"><div className="profile-heading"><div className="profile-identity"><h2>{user?.name}</h2><p>@{user?.username} · {user?.role === 'admin' ? 'Admin' : 'Member'}</p></div><button className="profile-signout" disabled={busy} onClick={async () => { setBusy(true); try { await api('/api/auth/sign-out', {}); await refresh(); } catch { setError('Could not sign out. Try again.'); } finally { setBusy(false); } }}>Sign out</button></div><ThemePreference />
    {error && <p role="alert" className="error">{error}</p>}
    <button ref={passwordButton} className="profile-password-toggle" aria-expanded={changingPassword} aria-controls="profile-password-panel" disabled={busy} onClick={() => changingPassword ? closePassword() : setChangingPassword(true)}><span>Change password</span><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true" style={{ transform: changingPassword ? 'rotate(180deg)' : undefined }}><path d="m6 9 6 6 6-6" /></svg></button>
    <div id="profile-password-panel" hidden={!changingPassword}>{changingPassword && <form ref={passwordForm} id="profile-password-form" aria-label="Change password" onSubmit={async event => {
      event.preventDefault(); const form = event.currentTarget; const values = new FormData(form); setError('');
      if (values.get('newPassword') !== values.get('confirmPassword')) { setError('New passwords do not match.'); return; }
      setBusy(true);
      try { await api('/api/auth/change-password', { currentPassword: values.get('currentPassword'), newPassword: values.get('newPassword'), revokeOtherSessions: true }); form.reset(); closePassword(); await refresh(); }
      catch (error) { setError(error instanceof Error ? error.message : 'Could not change password.'); }
      finally { setBusy(false); }
    }}><label>Current password<PasswordInput name="currentPassword" autoComplete="current-password" required /></label><label>New password<PasswordInput name="newPassword" autoComplete="new-password" minLength={12} maxLength={128} required /></label><label>Repeat new password<PasswordInput name="confirmPassword" autoComplete="new-password" minLength={12} maxLength={128} required /></label><p>12–128 characters. Other devices will be signed out.</p><div className="profile-password-actions"><button className="primary full" disabled={busy}>Save password</button><button type="button" className="full" disabled={busy} onClick={closePassword}>Cancel</button></div></form>}</div>
  </div>;
}
