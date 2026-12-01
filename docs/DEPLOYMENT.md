# Deploy and maintain your own household

The baseline is one Cloudflare Worker, one D1 database, and no external email, monitoring or backup service. Each installation owns its accounts and data. GitHub hosts source, automated checks and optional checks-gated deployment; it is not required to run the deployed app. Project code is licensed under MIT; preserve the license and applicable third-party notices when redistributing. See [privacy and data handling](PRIVACY.md) for hosting and storage boundaries.

For canonical `main`, version tags and the distinction between a source release and a live deployment, see [RELEASING.md](RELEASING.md). Prefer an exact reviewed release tag for installation and upgrades.

For button-based provisioning and its remaining manual security/setup steps, see [Deploy to Cloudflare installation guide](DEPLOY-BUTTON.md).

## Fresh installation

1. Obtain the source and use Node 24. Run `npm ci --include=dev`, then `npm run check`.
2. Follow [account setup](AUTH.md#set-up-an-isolated-installation): authorize Wrangler in your own Cloudflare account, create a dedicated D1 database, copy the installation example to the ignored installation config, and fill in your own names, database ID and exact HTTPS origin. The tracked default config is a locked portable deployment template, not a configured household. Credential-free build checks use `wrangler.check.jsonc`.
3. Apply migrations to the new database, dry-run and deploy with the explicit installation config, set a private random `AUTH_SECRET`, and run `npm run setup -- --config wrangler.installation.jsonc --remote` from your own terminal to generate a private first-start setup link. Do not copy anyone else's installation config, secret, database or local test credentials.
4. Open the private setup link. The app opens Admin setup instead of sign-in: choose your username/password, currency/timezone and optional members, review, and create the household. This starts an empty budget and prompts you to sign in for the first time. Future visits use ordinary sign-in. To import an existing JSON budget into a replacement installation instead, use the alternate terminal-owner path in AUTH.md before initializing a budget. Additional members can be added under Settings → Household users. Validate a save/reload and export on your new installation before relying on it.

One installation is sufficient for ordinary use. A separate staging installation is optional for testing upgrades; if used, it must have its own database, secret and origin. The example's “staging” names are placeholders, not an additional mandatory service.

Never use `wrangler.demo.jsonc` for a shared household: it intentionally has no accounts or shared saves. `npm run dev` is the frontend preview, not the authenticated Worker.

## Automated checks

`.github/workflows/checks.yml` runs on pushes and pull requests. It installs the lockfile and runs the same `npm run check` command available locally:

- Domain/request tests.
- Frontend and Worker TypeScript checks and frontend build.
- Real Worker authentication/storage tests using disposable local D1, synthetic users and local test secrets.
- Worker bundle dry run against the tracked, account-independent config.

CI explicitly includes optional platform binaries and verifies workerd/esbuild before checks. Version-scoped install-script approvals in package.json cover only the locked esbuild/workerd tooling; re-review approvals when updating those versions.

The checks job uses no repository secrets, Cloudflare login, live database, deployment or scheduled job. Source CI never deploys. A separate installation repository can run manual version-pinned updates as documented in UPDATES.md, using private installation credentials. Read-only repository permission, pinned GitHub actions, a 15-minute timeout and cancellation of superseded runs keep the workflow bounded. GitHub-hosted runner usage is subject to your account's allowance; no paid budget is required or enabled by this setup. If Actions is disabled on your copy, enable it in the repository's Actions settings or run the command locally. Branch protection and mandatory merge checks are not configured automatically.

CI also installs sandboxed Chromium and runs the synthetic phone/desktop browser suites. Screenshot review and physical-device acceptance remain separate; a green check is not proof that a fresh hosted installation works.

## Updating an existing installation

1. Download the current budget from Settings → Export data. Record the deployed Worker version in Cloudflare. Retain your private configuration and secret.
2. Review the intended source revision and release/migration notes; update a clean checkout without overwriting local configuration. Run `npm ci --include=dev` and `npm run check`.
3. Review pending migrations with `npx wrangler d1 migrations list DB --config wrangler.installation.jsonc --remote`. Before database changes, also make a private full database export. Only apply reviewed migrations to the confirmed target.
4. For a configured installation repository, manually run Verify then Deploy for the pinned release; the workflow refuses pending migrations. Otherwise, run `npm run build`, then `npx wrangler deploy --config wrangler.installation.jsonc --dry-run`. Publish the reviewed build with the same command without `--dry-run`.
5. Confirm sign-in, budget load and expected UI at your URL. Do not rerun owner initialization, recreate the database or rotate the secret for ordinary updates.

For rollback, use a recorded compatible Worker version. Code rollback does not undo migrations. Never restore old authentication/session data as an ordinary code rollback; consult migration compatibility first.

## Export and restore

| Situation | Recovery |
| --- | --- |
| Undo a recent accepted budget change | Installation administrator: Settings → Export data → select and confirm a retained version. Restore creates a new revision. |
| Keep an independent copy | Download JSON from Export data and store it privately outside the hosting account. Unsaved edits have their own recovery download. |
| Replace a lost installation | Create a fresh installation and owner; import the JSON at initial budget setup. Recreate member logins separately. |
| Recover an owner password | Use the private `npm run owner -- reset` procedure in AUTH.md. No database rewind. |
| Database-level disaster | Consider D1 Time Travel or a private database export, understanding that the full database includes accounts and sessions, not just budget amounts. |

The app retains weekly open-month recovery points, finalized monthly snapshots for24 calendar months, and10 recent saves for quick whole-budget undo. JSON exports contain budget data, not passwords, sessions, Worker configuration or secrets. JSON import is available only before a household budget has been initialized; do not delete a live budget to force an import. Existing installations use retained-version restoration.

D1 automatically offers [Time Travel recovery](https://developers.cloudflare.com/d1/reference/time-travel/) with retention dependent on the Cloudflare plan. This is provider-level recovery, not an independent copy. For a private full database export:

```sh
npx wrangler d1 export DB --config wrangler.installation.jsonc --remote --output /your/private/backup-directory/household.sql
```

Choose a protected directory outside the repository; the SQL includes authentication records. Never commit it. Before full database recovery, preserve the current state when possible, stop household edits and plan for restored account/session state. Use Cloudflare's documented restore procedure for your chosen recovery method; do not treat a full SQL import as a routine merge.

Scheduled external backups and persisted logging/alerts are optional additions, not deployment prerequisites. No schedule or additional service is enabled by this baseline.

## Verification boundary

The automated suites exercise local migrations, authentication, shared saves, exports/revision reads and conflict-checked version restoration. The public deploy-button path and a separate authenticated staging installation have also been exercised. Check your own account, installed version, and backup/restore procedure before relying on them.

### Recovery retention update (2026-11-12)

This release requires additive migration0004 before Worker publication. Follow the existing-install update steps above, including a private full database export and explicit installation config. It replaces last50 retention with weekly open-month points, finalized months for24 calendar months and10 recent undo/retry saves. It does not create a scheduler or independent backup service. Existing closed data is seeded; current budget/history/accounts are not rewritten. Keep the new backup calendar/API support in code rollback/fix-forward; never roll authentication or budget data backward as routine deployment recovery. See SHARED-BUDGET.md for month-only recovery semantics and limitations.


### Single payment document compatibility (2026-11-13)

The optional boolean singlePayment is accepted on budget lines and closed line snapshots. No D1 migration or account change is required; legacy documents remain valid and existing items default off. Ship the compatible Worker validator and frontend together. Once an enabled/disabled value or upgraded snapshot has been saved, pre-feature strict validators cannot read that document: fix forward or retain this compatible reader during code rollback. Never delete the field or rewind budget/auth data to make an old binary work. Existing open tabs should reload to pick up the new frontend.


### Immediate Single payment and undo compatibility (staged 2026-11-13)

Transactions may now carry an optional boolean `singlePayment` origin marker. This is provenance, not a paid status; completion remains derived. The marker survives shared saves, export/reload and revisions and cannot be changed on an existing transaction. Undo deletes only the latest marked transaction for the selected item/month, never a manual or legacy unmarked entry. No D1 migration is needed. Deploy compatible frontend and Worker validation together and reload existing clients. Once a marked transaction is saved, the preceding strict transaction reader is incompatible: fix forward or retain the compatible reader; do not strip provenance or rewind data/authentication for a code rollback.


### Confirmed Single payment remainder compatibility (staged2026-11-13)

Transactions can now include optional immutable `singlePaymentRemainder: { targetId, amountCents }` for a linked monthly-plan allocation move. Deploy the compatible Worker validator and frontend together; reload existing clients. No D1 migration is required. Once saved, earlier strict readers cannot read this field: retain the compatible reader or fix forward; never strip metadata or roll budget/auth data backward. Removing the linked transaction through supported UI reverses the allocation delta as well; preserve that behavior in recovery builds.

### Future Expenses classification (staged 2026-11-15)

The new `Future Expenses` bucket separates expected nonmonthly costs from long-term Savings. No D1 migration is needed. Publish the compatible frontend and Worker validator together before moving any live items. Once a document uses this section (including in section-order arrays or closed snapshots), older strict readers cannot read it: retain the compatible reader or fix forward; do not strip classification or restore budget/authentication data as code rollback.

Settings → Budget organization → Separate future expenses moves only explicitly selected Savings items. It preserves IDs, account labels, carryover types/targets, plans, balances and transactions, snapshots closed classification, and supports organization-only Undo. Contributions remain reserved at closeout; only Savings funds can receive surplus. Account subtotals combine assigned Savings and Future Expenses balances, not real bank balances. Monthly allocation combines Future Expenses with Spending (no separate Future Expenses slice). History shows combined planned Spending with the Future Expenses subtotal explicitly marked as included; the savings percentage uses planned income, not the pie denominator when over budget. Existing items are never reclassified automatically.

### Read-only historical imports (staged 2026-11-15)

The optional `historicalMonths` document field stores isolated imported source snapshots. Publish the compatible frontend and Worker reader before saving any such document. Older strict readers reject this field: retain the new reader or fix forward, never rewind budget/authentication records or strip imported history to roll back code. No D1 schema migration is required. Existing documents remain valid.

The EveryDollar converter preserves original assigned budget month, signed allocation amounts, original transaction dates (including cross-month paychecks), source item/group labels, carried balances, targets, notes, split allocation IDs and original open/closed status. Imported snapshots are read-only under History, not fabricated native closed months, and never enter the live ledger's rollover calculations. They are included in ordinary JSON export/revision/backup storage. Only admins can add imports; normal household saves preserve them unchanged. The bounded converter rejects overlapping/duplicate/current/future months and current/future-dated activity. Preserve a private raw source and current-budget snapshot; validate all per-month counts/amounts, prove the native working document is unchanged, and perform a fresh version-conflict-checked save. No automatic source login/bank connections or source-side writes.

## Investing bucket

Investing is a separate major bucket with its own monthly allocation slice, independent of Savings. Add items or move existing items explicitly through Budget organization; no automatic reclassification or amount changes. Existing monthly/carryover item behavior applies; no portfolio valuation, returns or bank connectivity. Existing bucket colors remain stable. No database migration is required. After Investing is saved, retain a compatible frontend and Worker reader on rollback; older strict readers reject this bucket.


## Month-scoped item deletion

Edit Item has a bottom Delete item action with confirmation. Delete is allowed only in the open month, with no transactions (including net-zero expense/refund pairs or incoming payment remainders), no unresolved carried-in money and no later activity/carryover corrections. It removes that item’s current/future plans and notes and records `deletedFromMonth`; stable identity, prior transactions, prior amounts and closed-month snapshots remain. Deleted items are excluded from Favorites, organization, pickers, allocation, closeout and later plan copying. Adding the same name later creates a new identity. Save failures keep the existing retry/recovery behavior. No database migration is needed. After deletion data is saved, retain compatible frontend/Worker readers or fix forward; older strict readers reject the new field. Never rewind budget/auth data to roll code back.


## Closeout deficit choices

Use a compact decision-first closeout with collapsed calculation details. Unspent ordinary monthly plans are distinct from unallocated income; show their source items. Each negative carryover balance requires an explicit savings-fund coverage or negative-rollover choice. Coverage records conserved reserve transfers in the closure, not transactions or income, checks cumulative source availability and leaves the original starting-plan template intact. Latest-close reopening removes transfers and restores the starting plan. No D1 migration is needed. Once new deficitChoices/reserveTransfers closure fields are saved, retain a compatible frontend and Worker or fix forward; older strict readers reject them. Do not rewind household/authentication data to roll code back.
