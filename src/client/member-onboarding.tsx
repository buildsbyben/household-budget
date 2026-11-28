import React, { useEffect, useRef, useState } from 'react';
import { PasswordInput } from './password-input.tsx';

type PasswordChange = { currentPassword: string; newPassword: string };
export function MemberPasswordChange({ save, signOut, preview = false }: { save: (value: PasswordChange) => Promise<void>; signOut: () => Promise<void>; preview?: boolean }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <div className="onboarding-preview"><h2 ref={heading} tabIndex={-1}>Choose your own password</h2>
    <p>You’re signed in with an initial password from your admin. Replace it before opening the household budget. You’ll then sign in again with your new password.</p>
    {preview && <p className="onboarding-notice">Preview only. Use made-up passwords; nothing is saved or changed.</p>}
    <form autoComplete="off" onSubmit={async event => {
      event.preventDefault(); const form = event.currentTarget, data = new FormData(form);
      const currentPassword = String(data.get('currentPassword')), newPassword = String(data.get('newPassword'));
      if (newPassword !== data.get('confirmation')) { setError('Passwords do not match. Try again.'); return; }
      if (newPassword.normalize('NFKC') === currentPassword.normalize('NFKC')) { setError('Choose a password different from your initial password.'); return; }
      setError(''); setBusy(true);
      try { await save({ currentPassword, newPassword }); form.reset(); }
      catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not change your password. Try again.'); }
      finally { setBusy(false); }
    }}>
      <label>Initial password<PasswordInput name="currentPassword" autoComplete="current-password" required maxLength={128} /></label>
      <label>New password<PasswordInput name="newPassword" autoComplete="new-password" required minLength={12} maxLength={128} /></label>
      <label>Repeat new password<PasswordInput name="confirmation" autoComplete="new-password" required minLength={12} maxLength={128} /></label>
      <p>Use 12–128 characters.</p>{error && <p className="error" role="alert">{error}</p>}
      <button className="primary full" disabled={busy}>{busy ? 'Changing password…' : 'Save new password'}</button>
    </form>
    <button className="full" disabled={busy} onClick={async () => { setBusy(true); setError(''); try { await signOut(); } catch { setError('Could not sign out. Try again.'); } finally { setBusy(false); } }}>{preview ? 'Exit preview' : 'Sign out'}</button>
  </div>;
}

/** A complete, non-writing rehearsal; passwords are not retained between steps. */
export function MemberOnboardingPreview({ onExit }: { onExit: () => void }) {
  const [step, setStep] = useState(0);
  if (step === 1) return <MemberPasswordChange preview save={async () => setStep(2)} signOut={async () => onExit()} />;
  if (step === 3) return <><h2>You’re ready to begin</h2><p>After signing in again with the new password, the household budget opens. That’s the complete member onboarding.</p><p className="onboarding-notice">Preview complete. No passwords, accounts, or budget data were changed.</p><button className="primary" onClick={onExit}>Finish preview</button></>;
  return <><div className="onboarding-meta"><span>Member welcome · Preview</span><button onClick={onExit}>Exit preview</button></div>
    <h2>Sign in</h2><p>{step === 0 ? 'Start at the normal sign-in screen using the username and initial password your admin shared privately.' : 'Your password has been changed. Sign in again with your new password.'}</p>
    <p className="onboarding-notice">Preview only. Use a made-up login; nothing is saved or changed.</p>
    <form key={step} onSubmit={event => { event.preventDefault(); event.currentTarget.reset(); setStep(value => value + 1); }}>
      <label>Username<input name="username" autoCapitalize="none" autoComplete="off" spellCheck={false} required maxLength={30} /></label>
      <label>Password<PasswordInput name="password" autoComplete="off" required maxLength={128} /></label>
      <button className="primary full">Sign in</button>
    </form></>;
}
