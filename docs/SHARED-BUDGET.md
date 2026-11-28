# Shared household storage

One installation is one household. Every enabled signed-in member can read/edit that household’s budget; only the owner-admin can initialize or restore it. No public budget API, bank connection, new account, email sender or separate synchronization service is introduced.

## First use and existing browser data

After login, the admin chooses **Start a new budget** (empty items/amounts, current month and browser timezone), or reviews and explicitly shares the budget already in this browser. A JSON budget backup can also be selected before initialization. The browser budget is never automatically uploaded or deleted. Download/review it before sharing if unsure; other household devices may have different old local budgets, which are not merged automatically. Only one initialization wins if two devices attempt setup. Other members wait for the admin, then choose Check again or reload.

A failed validation leaves original local data in place and provides a raw download. Initial import validates schema, currency, dates, references, unique identities, integer money, bounded sizes and period/fund consistency. Legacy closeouts receive stable classification/order snapshots. Import is deliberately unavailable after initialization; it cannot silently replace an existing household budget.

## Saving and other devices

The current budget loads from authenticated `/api/budget`, never from a previous user’s cached shared snapshot. Edits use a version check and random operation identity. The database commits the current snapshot and its author/versioned backup atomically through triggers in migration `0003_shared_budget.sql`. A stale version receives409 instead of replacing newer changes. Identical retried saves by the same author return the original accepted version. Reusing a save identity with different content or another author is rejected.

Changes queue briefly and save in order. Other open devices refresh when focused and every15 seconds when no edit/form/dialog or pending save is active. Server data arriving after an edit starts is ignored rather than replacing that work. Refresh immediately to see a just-saved update on another device. A focused form retains its original base version, so submitting it after another device’s edit conflicts instead of silently rebasing its old values.

Month close/start/reopen controls wait for other saves. The server repeats lifecycle rules, preserves existing item/fund identity, and rejects edits to closed/unopened financial activity or amounts. Existing money/carryover/organization calculations remain in the shared model. Username/password changes remain separate account operations.

## Failure and conflict recovery

While saving, the current draft is retained locally under a key scoped to the signed-in account, not used as another account’s starting budget. An unsaved draft survives reload where browser storage is available; it is only shown after that account signs in. This is not encryption against other people with access to the browser/OS.

On network failure/conflict the app retains the draft and opens a recovery dialog:

- **Retry save** first repeats the exact uncertain in-flight operation, then saves any newer queued draft against the acknowledged version. Both snapshots survive reload where device storage is available. Requests time out after15 seconds and expose recovery rather than spinning indefinitely. Unknown responses do not create duplicate transactions/revisions.
- **Download my unsaved changes** exports the current draft independently of the server.
- **Use latest shared budget** asks for confirmation, retains a local recovery copy, and loads the current server version. It never force-overwrites someone else’s changes. Reapply the intended changes to the current version if needed; there is no automatic financial-data merge.
- **Check sign-in** lets an expired session return to the login flow without deleting the draft.

If device storage cannot be written, keep the tab open and download a backup. Offline operation is recovery-oriented, not an indefinitely offline multi-device editing mode. No service worker or background sync is claimed. Clearing browser storage can erase unsaved work, but not a budget already accepted by D1.

## Backups and restoration

**Settings → Export data** downloads the current JSON budget and groups recovery points into:

- **Weekly backups:** the latest saved state in each household-local Monday-start week for the open budget month (up to six weekly points, covering a month that touches six calendar weeks). Captured on accepted saves; an unchanged week needs no duplicate. No cron, new service or independent scheduled backup is added. Older open-period weekly points are retired when the month closes or another month becomes active.
- **Finalized months:** one snapshot when a month closes, retained for the current calendar month plus the preceding23 months (at most24). Re-closing replaces that month’s finalized point. Ordinary later saves do not overwrite it. Existing closed-month data is seeded from the preserved current document on upgrade; original historical save times/weekly points are not invented.
- **Recent recovery:** the latest10 accepted saves, collapsed by default, for undo and exact retry receipts. Restoring a recent save replaces the entire budget and explicitly warns about later changes.

Any enabled household member can download retained snapshots. Downloads contain the complete budget document captured at that point, including its preserved history. Only the owner-admin can recover data. **Recover month** replaces only the chosen period’s plans, transactions, notes, carried-in adjustments and, for a finalized month, its frozen closeout record. It retains current household settings and item organization and leaves later plans/transactions/closed snapshots intact. A single next-month carryover offset preserves later derived balances. Recovery rejects unavailable item identities and duplicate cross-period transaction IDs rather than guessing. Weekly recovery requires the same open month; monthly recovery requires a currently closed month. All recoveries are confirmed, exact-source validated server-side, version-conflict checked, atomic new revisions and retry-safe after response loss/reload.

Pruning removes backup copies, **not budget history**. Cleanup runs with saves; expired monthly points are also hidden when reading the list. Retained backups are still in the same D1 database, not an off-provider disaster backup. Download JSON separately if you want an independent copy. Snapshots keep the existing800,000-byte request/1000-item/5000-transaction/1200-period bounds. Owner setup can import a JSON backup into a fresh installation; account recovery remains separate and never restores passwords/sessions with budget data.

### Migration and rollback

Apply reviewed migration `0004_budget_backups.sql` after a private full D1 export, before deploying this code. It adds calendar metadata, the archive table and replacement atomic retention triggers, seeding up to24 preserved closed months without changing the current budget document/version or account data. Existing recent revisions are preserved during migration; the next accepted save trims them to10. Never drop budget/auth tables or restore old session/credential data for code rollback. A rollback/fix-forward should retain the new backup calendar/retention API support; old pre-0004 code does not maintain weekly calendar metadata.

## Verification and release boundary

`npm run test:auth` builds and exercises actual Worker/D1 authentication and storage with disposable synthetic databases. Storage coverage includes scope/initialization, parallel CAS, duplicate/uncertain requests, validation/limits, closed-month/fund guards, trigger rollback, bounded history, admin restoration and disabled sessions. The local browser review covers two independent signed-in browsers, a stale phone edit, downloadable recovery, offline+reload, a committed-but-lost response, month close/start, export, restoration and desktop/phone rendering.

Each release targets only the explicitly selected installation. Inspect live schema/migration ledger and preserve the current deployment before applying the additive migration. Verify tables/triggers/foreign keys and deployment bindings; preserve users, secrets and the separate public synthetic demo. Compare hosted files with the reviewed build and verify anonymous denial. Do not seed a live budget or create temporary live accounts merely for testing. Full authenticated cross-device flows are exercised locally with synthetic users; live setup/import remains the signed-in owner’s deliberate choice.

Rollback is code-only to the recorded preceding Worker version while retaining the new budget tables, revisions and migration ledger. An old local-only UI must not be treated as the latest shared data; export D1 data before any future migration or recovery. Never drop tables, restore an older authentication database, rotate credentials or erase an accepted budget as a routine code rollback.
