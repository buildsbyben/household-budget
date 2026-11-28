# Accounts and owner recovery

## Status and boundary

Username/password sign-in supports one owner-admin, private member provisioning and terminal recovery. No email provider or public signup is required.

See [shared-budget setup and recovery](SHARED-BUDGET.md) for persistence.

On a fresh, empty installation, the first launch opens Admin setup instead of sign-in. The installer generates a private setup link from their own terminal with Cloudflare access; the owner chooses their own username/password in the browser. Other members are created inside Settings → Household users. Everyone belongs to this installation’s single household; there is no public signup, role promotion, account impersonation, or hosted multi-tenancy. Disabling users preserves their identities and future historical references.

## Implementation

- Better Auth **1.7.19**, username + admin plugins, native D1 adapter. Dependency/lockfile pinned; no custom password/session protocol.
- Passwords: library scrypt hashes, minimum 12 / maximum 128 characters. Usernames: 3–30 letters, digits, dots, underscores; normalized lowercase and unique.
- Better Auth’s mandatory email column receives a random `@users.invalid` identifier. These are never deliverable addresses, user-supplied email, or a login method. Email login/reset/signup routes are not exposed.
- Exactly one admin is enforced by a D1 unique partial index. The app cannot disable the owner, create additional admins, or change roles. Direct Cloudflare database administration remains outside the app’s access-control boundary.
- Sessions expire **14 days after sign-in**, without sliding renewal. Installation owner may set `SESSION_DAYS` to `7`, `14`, or `30`; changes affect new sessions. Persistent cookies are HttpOnly, SameSite=Lax, and Secure on HTTPS. No cookie session cache: database session/member state is authoritative.
- Atomic D1 rate limits: five sign-in attempts per minute per IP **and** normalized username, plus library database-backed rate limits. Hosted IP comes from Cloudflare’s overwritten `CF-Connecting-IP`. Old limiter records are pruned during sign-in; no recurring job.
- API writes require the configured same origin and JSON. Alternate hosts are rejected; only essential authentication endpoints are forwarded. Account responses use no-store. App shell/assets contain no secrets and are public so they can render sign-in; all account data requires server authentication. Shared-budget endpoints independently require enabled household membership.
- D1 triggers revoke all existing sessions when a password changes or an account is disabled. Own password changes return to sign-in. App rechecks sessions on focus and once a minute while signed in; server revocation is immediate even before the UI rechecks.
- Passwords cannot be viewed. Admins set/reset member passwords and share them privately outside the app. New members must change their initial password immediately after normal sign-in, then sign in again with their new password before accessing the budget. Admin-reset passwords require the same sequence. Established members may also change their own password in Profile. No delivery service is invoked.

## Set up an isolated installation

Use Node 24+, your own Cloudflare account, and an authorized Wrangler login. Keep staging and production databases, secrets, and origins separate. Never deploy `tests/fixtures/auth-local.jsonc` or its seeded local acceptance server.

1. Install dependencies and check the source:

   ```sh
   npm ci --include=dev
   npm run check
   ```

2. In Cloudflare, open **Storage & databases → D1** and create a new, separately named staging database. Inspect it before applying migrations. Do not point this app at an existing unrelated database.
3. Copy `wrangler.installation.example.jsonc` to ignored `wrangler.installation.jsonc`. Set the Worker/database names, your D1 ID, and the exact HTTPS application origin (scheme + hostname, no trailing slash). There is deliberately no demo flag in this configuration. Use no real financial data yet.
4. Apply the versioned migrations to that explicit target after confirming it is the new staging database:

   ```sh
   npx wrangler d1 migrations apply DB --config wrangler.installation.jsonc --remote
   npm run build
   npx wrangler deploy --config wrangler.installation.jsonc --dry-run
   ```

5. Once that staging revision is approved for deployment, deploy it. Until its secret is configured the account API fails closed. Use Cloudflare’s Worker **Settings → Variables and Secrets** or Wrangler’s private secret prompt to set `AUTH_SECRET` to a randomly generated secret of at least 32 characters. Never commit it or paste it into chat:

   ```sh
   npx wrangler deploy --config wrangler.installation.jsonc
   npx wrangler secret put AUTH_SECRET --config wrangler.installation.jsonc
   ```

6. In your own terminal, enable first-start setup for this empty installation:

   ```sh
   npm run setup -- --config wrangler.installation.jsonc --remote
   ```

   Confirm the target by typing `setup`. The command refuses existing users/budgets and sets only a new private `SETUP_KEY` Worker secret; it never replaces `AUTH_SECRET`, an owner account, or a password. Open the private link printed in your own terminal. Do not log, commit, share or paste it into chat. The link fills the claim key automatically and removes it from the address bar. If you open the ordinary app URL first, it still opens Admin setup, with a setup-key field until you use the link. Missing setup-key configuration fails closed, not open signup.

   Choose your own admin username/password, currency, timezone and up to five optional members (more can be added later). Review, then Finish setup. This atomically saves the owner, members and empty budget/preferences and prompts the owner to sign in for the first time. No sample budget or old browser data is imported. The app switches to ordinary sign-in after setup; stale links cannot create/replace an owner. You may remove `SETUP_KEY` from Worker secrets afterward. Existing installations need neither a new key nor setup.

   If an interrupted request may have completed setup, use the Sign in action or reload; do not delete data or initialize again. The account you just chose remains authoritative. Owner recovery below is unchanged.

   **Importing an existing budget instead:** the browser wizard deliberately starts an empty household. For a replacement installation that should explicitly review/import a JSON backup, use the existing private `npm run owner -- init --config wrangler.installation.jsonc --remote` terminal path instead, then sign in and use the uninitialized-budget import screen. Never delete an established budget to force an import.
7. Sign in, add one synthetic member, then verify login, reset, disable, logout and recovery against hosted D1 before any production promotion. Verify hashing fits the chosen Workers plan’s CPU allowance; local emulation does not measure hosted CPU limits. No paid plan is selected or authorized. Delete/disable test members as appropriate; the app deliberately provides disabling rather than destructive deletion.

Local setup uses the same config with `--local`, a loopback `APP_ORIGIN`, and an ignored `.dev.vars` containing `AUTH_SECRET`. Start Wrangler with `npx wrangler dev --config wrangler.installation.jsonc --ip 127.0.0.1 --port 8787`. Vite alone is not an authentication server. Database bindings without the origin/secret fail closed; there is no local login bypass.

## Admin recovery

### Household member

Ask the owner-admin to open **Settings → Household users → Reset password**. They enter a replacement password, which signs that member out on all devices. Share it privately. The member can then use **Settings → Profile → Change password**.

### Owner-admin locked out

You do not need the old application password, another admin, or an email sender. You **do** need your installation’s repository/configuration and authorized access to its Cloudflare account.

1. Open your local repository checkout and run `npm ci --include=dev` if dependencies are missing.
2. Confirm `wrangler.installation.jsonc` selects the correct installation/D1 database. If needed, privately sign in using `npx wrangler login` in your terminal/browser. This is Cloudflare authorization, not the application login.
3. Run:

   ```sh
   npm run owner -- reset --config wrangler.installation.jsonc --remote
   ```

4. Enter the installed admin username, confirm `reset`, then enter/repeat a new password. Input is not echoed. Passwords are not accepted in command arguments, environment variables, pipes, or chat.
5. The command checks the existing admin/credential, hashes with the same library, updates only that admin’s password, and revokes their sessions through the database trigger in the same SQLite statement. It prints a result without displaying the password/hash. Sign in at your app address with the new password.

A private mode-0600 SQL file temporarily contains the hash (not the password) and is deleted in normal/error cleanup. An abrupt OS/process kill can leave that file in your private system temp directory; remove the task-specific `household-owner-*` directory if needed. SQL/provider error output is not printed by the command. Do not use third-party online hash generators or paste plaintext into D1.

If you forget the username, Cloudflare **Storage & databases → D1 → your database → Console** can inspect:

```sql
SELECT username FROM user WHERE role = 'admin';
```

Then run the recovery command. If Cloudflare account access itself is lost, recover it with Cloudflare; the app intentionally has no public recovery backdoor. Keep database backups and Cloudflare access protected. Never restore an old authentication database as a routine password-reset method.

## Verification and remaining release work

`npm test` covers the budget model. `npm run test:auth` builds/typechecks, bundles the actual Worker, and runs synthetic tests against workerd + disposable D1. It checks login/logout, cookie policy, expiry, anonymous/forged/cross-origin requests, role isolation, rename uniqueness, disabling, password changes/resets, recovery SQL, single-admin enforcement, atomic rate limits, and demo isolation.

`node tests/auth-preview.mjs` starts a **local-only synthetic acceptance server** after `npm run test:auth`. Its fixture admin is for automated review only and must never be used in a hosted installation. Stop the process after review. Public demo configuration remains explicitly `DEMO_MODE=true` with no database/secret bindings.

Validate authentication and persistence in your own installation before using real data. Authentication never imports older browser budgets automatically.

## Username spelling — updated 2026-11-11

The username is also the visible account name. There is no separate display-name setting. The admin can change usernames, including capitalization-only changes, in Settings → Household users. Entering `Example` displays `Example`; sign-in and uniqueness remain case-insensitive. Internally, Better Auth keeps a lowercase login key and the entered spelling in its existing displayUsername column. No schema migration is needed. Existing transaction author snapshots are preserved; new transactions use the current username spelling.

## Browser initial setup — 2026-11-12

`GET /api/config` reports only whether all account/budget/revision tables are empty. `POST /api/setup` requires the configured same-origin JSON policy and an installer-held key (at least32 characters, generated as32 random bytes by the setup command); comparisons use fixed-length digests and do not expose the secret in config. Server validates every username/password, case-insensitive uniqueness, at most5 members, allowed currency/timezone and bounded request bytes. Authorized setup attempts are durably rate-limited before library hashing. The existing Better Auth hasher and credential schema are reused; there is no custom password/session scheme.

The initial-owner insert condition and credential foreign key form an empty-install compare-and-set inside a D1 transactional batch. All user/credential rows, empty budget/preferences, revision and weekly backup commit together or roll back. The existing single-admin unique index remains a second guard. Concurrent claims have one winner; initialized installs reject every further claim, with or without a retained key. The first-start claim itself needs no existing-account reset. Member onboarding additionally uses migration0005 as described below. No endpoint allows existing household recovery or setup-key generation; those remain Cloudflare-authorized terminal operations.

Settings → Onboarding preview remains non-writing for design review. Only the actual empty-install flow saves accounts/preferences. The preview performs no account writes; real member sign-in enforces the password-change gate described below. Automated local Worker coverage includes successful owner/member sign-in, preference persistence, missing/wrong key and origin denial, validation, competing claims, late-failure rollback, throttling and existing/demo isolation. Fresh hosted-install hashing/CPU acceptance is separate from disposable local acceptance.


## Member first-login onboarding

Members begin at ordinary sign-in using the username/initial password shared privately by their admin. After successful sign-in, the app immediately requires a different personal password (12–128 characters, repeated for confirmation). Save new password revokes every session, opens ordinary sign-in and asks the member to sign in again with the new password. No further onboarding steps precede the shared budget. Initial-password sessions may read only their session and use password change/sign-out; budget reads, saves, revisions and backups remain server-denied. Reloads and deep links cannot bypass this gate.

Migration `0005_member_onboarding.sql` preserves all existing accounts with onboarding complete by default. A trigger marks newly created members as requiring a password change, including members created in first-start setup. Self-service replacement uses Better Auth’s current-password verification and supported hasher; completion and session revocation happen atomically with the password write. Admin resets use the same library hasher and a D1 transactional batch so replacement, revocation and re-arming cannot partially commit. The owner-admin is exempt, including private owner recovery. Never restore old passwords/sessions from a pre-migration export to roll back application code.

Apply pending migrations to the explicit installation before deploying this revision. Back up the existing database privately first and verify unchanged credentials, current budget and established users afterward. Do not delete accounts or reset passwords to test a hosted installation. The member Settings preview runs the full sign-in → change password → sign-in sequence without account writes or ending the current session.
