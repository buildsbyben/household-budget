import { AppSelect } from './app-select.tsx';
import { MemberOnboardingPreview } from './member-onboarding.tsx';
import { PasswordInput } from './password-input.tsx';
import React, { useEffect, useRef, useState } from 'react';
import { type Budget } from '../shared/budget.ts';
import { currencies, currencyNames } from '../shared/preferences.ts';
import { TimezonePicker } from './timezone-picker.tsx';

type Kind = 'admin' | 'member';
type Member = { username: string };
const capitalizeUsername = (event: React.ChangeEvent<HTMLInputElement>) => {
  const input = event.currentTarget;
  input.value = input.value.charAt(0).toUpperCase() + input.value.slice(1);
};

export type InitialSetup = { username: string; password: string; currency: Budget['currency']; timezone: string; setupKey: string; members: { username: string; password: string }[] };
export function FirstStartSetup({ create, signIn }: { create: (value: InitialSetup) => Promise<void>; signIn: () => void }) {
  const [setupKey] = useState(() => {
    const fragment = new URLSearchParams(location.hash.slice(1)), key = fragment.get('setup') ?? '';
    return key;
  });
  useEffect(() => { if (new URLSearchParams(location.hash.slice(1)).has('setup')) history.replaceState(null, '', location.pathname + location.search); }, []);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const budget: Budget = { schemaVersion: 1, currency: 'USD', timezone, sessionDays: 14, lines: [], transactions: [], plans: {} };
  return <div className="onboarding-preview"><OnboardingFlow kind="admin" budget={budget} onExit={signIn} create={create} initialSetupKey={setupKey} /></div>;
}

/** Review-only: no account/budget API, persistent storage or password retention. */
export function OnboardingPreview({ budget }: { budget: Budget }) {
  const [kind, setKind] = useState<Kind | null>(null);
  return <div className="onboarding-preview">{kind ? kind === 'member' ? <MemberOnboardingPreview onExit={() => setKind(null)} /> : <OnboardingFlow key={kind} kind={kind} budget={budget} onExit={() => setKind(null)} /> : <>
    <h2>A good start, for everyone</h2><p>Walk through the first-time experience for each household role.</p>
    <p className="onboarding-notice">Preview only. Nothing here changes accounts, passwords, or your budget. Use made-up passwords to try it.</p>
    <div className="onboarding-choices"><button className="settings-action" onClick={() => setKind('admin')}><span><strong>Admin setup</strong><small>Create your admin login, choose household preferences, and add members.</small></span><span aria-hidden="true">›</span></button>
    <button className="settings-action" onClick={() => setKind('member')}><span><strong>Member welcome</strong><small>Sign in, choose a personal password, then sign in again.</small></span><span aria-hidden="true">›</span></button></div>
  </>}</div>;
}

function OnboardingFlow({ kind, budget, onExit, create, initialSetupKey = '' }: { kind: Kind; budget: Budget; onExit: () => void; create?: (value: InitialSetup) => Promise<void>; initialSetupKey?: string }) {
  const live = !!create;
  const ownerPassword = useRef(''), memberPasswords = useRef<Record<string, string>>({});
  const [setupKey, setSetupKey] = useState(initialSetupKey), [busy, setBusy] = useState(false);
  useEffect(() => () => { ownerPassword.current = ''; memberPasswords.current = {}; }, []);
  const admin = kind === 'admin';
  const steps = admin ? ['Your account', 'Household preferences', 'Household members', 'Ready to begin'] : ['Your password', 'Ready to begin'];
  const [step, setStep] = useState(0);
  const [finished, setFinished] = useState(false);
  const [currency, setCurrency] = useState(budget.currency);
  const [timezone, setTimezone] = useState(budget.timezone);
  const [username, setUsername] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [step]);
  const last = step === steps.length - 1;
  function next() { setError(''); setStep(value => value + 1); }
  function back() { setError(''); if (step === 0) onExit(); else setStep(value => value - 1); }
  if (finished) return <><h2>Sign in to your household</h2><p>After setup, everyone signs in with their own username and password.</p><p className="onboarding-notice">Preview only. No accounts were created and you are still signed in to your existing household.</p><button className="primary" onClick={onExit}>Back to previews</button></>;
  return <>
    <div className="onboarding-meta"><span>{admin ? 'Admin setup' : 'Member welcome'}{!live && ' · Preview'}</span>{!live && <button type="button" onClick={onExit}>Exit preview</button>}</div>
    <ol className="onboarding-progress" aria-label="Setup progress">{steps.map((label, index) => <li key={label} aria-current={index === step ? 'step' : undefined} className={index <= step ? 'reached' : ''}><span className="sr-only">{index + 1}. {label}{index < step ? ', completed' : ''}</span></li>)}</ol>
    <p className="muted">Step {step + 1} of {steps.length}</p>
    <h2 ref={heading} tabIndex={-1}>{last ? (admin ? 'Your household, ready to go' : 'Welcome to the household') : step === 0 ? (admin ? 'Create your admin account' : 'Make this account yours') : steps[step]}</h2>
    {error && <p role="alert" className="error">{error}</p>}
    {step === 0 && <form key="password" autoComplete="off" onSubmit={event => {
      event.preventDefault(); const form = event.currentTarget, data = new FormData(form);
      if (data.get('password') !== data.get('confirmation')) { setError('Passwords do not match. Try again.'); return; }
      if (!admin && data.get('current') === data.get('password')) { setError('Choose a password different from your initial password.'); return; }
      if (admin) {
        const login = String(data.get('username')).trim();
        if (members.some(member => member.username.toLowerCase() === login.toLowerCase())) { setError('That username is already on your member list.'); return; }
        setUsername(login);
        if (live) ownerPassword.current = String(data.get('password'));
      }
      form.reset(); next();
    }}><p>{admin ? 'This is a brand-new household. Choose your own username and password to create the first admin account.' : 'Your admin gave you an initial password. Replace it with a personal one before you begin.'}</p>
      {!live && <p className="onboarding-notice">Try this with made-up passwords. Passwords are not saved or changed in this preview.</p>}
      {live && !initialSetupKey && <><label>Setup key<PasswordInput name="setupKey" value={setupKey} onChange={event => setSetupKey(event.target.value)} autoComplete="off" required minLength={32} maxLength={128} /></label><p className="muted">Use the private link or key from your installation terminal. This protects your new household until you create your account.</p></>}
      {admin ? <label>Username<input name="username" defaultValue={username} pattern="[a-zA-Z0-9_.]{3,30}" minLength={3} maxLength={30} autoComplete="off" autoCapitalize="sentences" onChange={capitalizeUsername} spellCheck={false} required /></label> : <label>Initial password<PasswordInput name="current" autoComplete="off" maxLength={128} required /></label>}
      <label>{admin ? 'Password' : 'New password'}<PasswordInput name="password" autoComplete="off" minLength={12} maxLength={128} required aria-describedby="onboarding-password-help" /></label>
      <label>{admin ? 'Repeat password' : 'Repeat new password'}<PasswordInput name="confirmation" autoComplete="off" minLength={12} maxLength={128} required /></label>
      <p id="onboarding-password-help" className="muted">Use 12–128 characters.</p><div className="onboarding-actions">{(!live || step > 0) && <button type="button" onClick={back}>Back</button>}<button className="primary">Continue</button></div>
    </form>}
    {admin && step === 1 && <form key="preferences" onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); setCurrency(String(data.get('currency')) as Budget['currency']); setTimezone(String(data.get('timezone'))); next(); }}>
      <p>These preferences are shared by everyone in your household.</p><label>Currency<span className="preference-select-row"><AppSelect aria-label="Currency" name="currency" defaultValue={currency}>{currencies.map(code => <option key={code} value={code}>{code} — {currencyNames[code]}</option>)}</AppSelect></span></label>
      <p className="muted">Sets how amounts are displayed; it does not convert money.</p><TimezonePicker initialTimezone={timezone} /><p id="timezone-help" className="muted">Used for today’s date and new transactions.</p>
      <div className="onboarding-actions">{(!live || step > 0) && <button type="button" onClick={back}>Back</button>}<button className="primary">Continue</button></div>
    </form>}
    {admin && step === 2 && <>
      <p>Give each person a separate login. You can add more members later in Settings.</p>
      <form key="members" autoComplete="off" onSubmit={event => {
        event.preventDefault(); const form = event.currentTarget, data = new FormData(form), memberUsername = String(data.get('username')).trim();
        if (memberUsername.toLowerCase() === username.toLowerCase() || members.some(member => member.username.toLowerCase() === memberUsername.toLowerCase())) { setError('That username is already on your list.'); return; }
        if (live && members.length >= 5) { setError('Add up to five members now. You can add more in Settings.'); return; }
        if (live) memberPasswords.current[memberUsername.toLowerCase()] = String(data.get('initial'));
        setMembers(value => [...value, { username: memberUsername }]); form.reset(); setError('');
      }}><label>Username<input name="username" pattern="[a-zA-Z0-9_.]{3,30}" minLength={3} maxLength={30} autoCapitalize="sentences" onChange={capitalizeUsername} spellCheck={false} autoComplete="off" required /></label>
        <label>Initial password<PasswordInput name="initial" minLength={12} maxLength={128} autoComplete="off" required /></label><p className="muted">{live ? 'Share each login privately. Members sign in, choose their own password, then sign in again.' : 'Use a made-up initial password here. Members sign in with their initial login, choose a personal password, then sign in again.'}</p><button className="full" type="submit">{live ? 'Add member' : 'Add to preview'}</button></form>
      {members.length > 0 && <ul className="onboarding-members">{members.map(member => <li key={member.username}><span><strong>{member.username}</strong><small>Member</small></span><button type="button" aria-label={`Remove ${member.username}`} onClick={() => { delete memberPasswords.current[member.username.toLowerCase()]; setMembers(value => value.filter(item => item !== member)); }}>Remove</button></li>)}</ul>}
      <div className="onboarding-actions"><button type="button" onClick={back}>Back</button><button className="primary" onClick={next}>{members.length ? 'Review setup' : 'Skip for now'}</button></div>
    </>}
    {last && <><p>{admin ? (live ? 'Review your account, household preferences, and member list before creating your household.' : 'Here’s how your household setup would look.') : 'With your own password set, you would be ready to use the shared household budget.'}</p>
      {admin && <dl className="onboarding-summary"><div><dt>Currency</dt><dd>{currency} — {currencyNames[currency]}</dd></div><div><dt>Timezone</dt><dd>{timezone.replaceAll('_', ' ')}</dd></div><div><dt>Users</dt><dd><ul className="onboarding-user-summary"><li><strong>{username}</strong><span>Admin</span></li>{members.map(member => <li key={member.username}><strong>{member.username}</strong><span>Member</span></li>)}</ul></dd></div></dl>}
      {!live && <p className="onboarding-notice">Preview complete. No changes were saved. This walkthrough does not change an existing household.</p>}
      <div className="onboarding-actions"><button type="button" disabled={busy} onClick={back}>Back</button><button className="primary" disabled={busy} onClick={async () => {
        if (!create) { if (admin) setFinished(true); else onExit(); return; }
        setError(''); setBusy(true);
        try {
          await create({ username, password: ownerPassword.current, currency, timezone, setupKey, members: members.map(member => ({ username: member.username, password: memberPasswords.current[member.username.toLowerCase()] })) });
          ownerPassword.current = ''; memberPasswords.current = {}; setSetupKey('');
        } catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not create your household. Try again.'); }
        finally { setBusy(false); }
      }}>{busy ? 'Creating household…' : live ? 'Finish setup' : 'Finish preview'}</button></div>
      {live && <p>Finish setup to save your household, then sign in with your new admin account.</p>}
      {live && <button type="button" className="text-button" disabled={busy} onClick={onExit}>Already completed setup? Sign in</button>}
    </>}
  </>;
}
