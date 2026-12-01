# Changelog

This changelog records the application baseline and earlier feature changes. Historical entries do not imply that their tags or development commits are included in this independently prepared repository.

## [Unreleased] — 1.0.0 candidate

Prepared for the first official release of the independently published Household Budget source; not yet tagged or released. Earlier entries below document development milestones, not prior releases from this repository.

### Included

- Manual household budgeting with separate admin/member logins, shared saves, exact-cent plans, contextual transactions, savings goals, Investing, Future Expenses, carryover, and deliberate monthly closeout.
- Responsive desktop and phone layouts, light/dark themes, transaction search, versioned budget recovery, and JSON export.
- MIT licensing, third-party notices, privacy/security guidance, and a gallery using fictional data.
- A guided Deploy to Cloudflare path with separate Worker/D1 resources, explicit migrations, and protected first-admin setup. The button provisions infrastructure; setup is not a one-click managed service.
- Manual version-pinned installation updates. Source pushes and releases do not automatically update household installations.
- Avoid repeated saved-document parsing and date formatter construction; skip inactive search work and repeated closeout calculations on unrelated renders.
- Reuse authentication service configuration within each Worker isolate without caching sessions or authorization. Configuration/setup checks skip general authentication-router initialization.
- Activity-aware refresh intervals and failure backoff; unchanged edits and redundant post-save reads are skipped while conflict/retry protection remains intact.

### Installation and compatibility

- Fresh installs require migrations `0001` through `0006`. Existing development installations apply only missing migrations after a private backup.
- `0006_login_cleanup_index.sql` adds an index for expired login-attempt cleanup. It does not change credentials, rate limits, retention, or budget documents; compatible earlier code can retain this index.
- Keep a compatible reader for existing saved-document fields. Never rewind budgets, passwords, or sessions merely to roll back application code.
- Hosting usage depends on your account and workload. Successful installation is not a promise that every workload fits the free tier. A staging CPU sample exceeded the documented Free-plan allowance despite zero observed Worker errors; reliable free-tier headroom remains unproven.

## [0.6.0] - 2026-11-28

- Compact inline Planned controls to Set, minus and plus; add a signed green/red shortcut that fills the exact adjustment needed to balance monthly allocations.
- Preview before Enter/blur save; retain Escape cancel, cents accuracy, Favorites synchronization and shared-save recovery. Disable already-balanced or invalid negative/oversized adjustments. Income reverses direction to balance without changing recorded receipts.
- No new dependencies, schema/authentication changes or migrations.

## [0.5.1] - 2026-11-28

- Hide the closeout Unspent section when the available balance is zero and Overspent when there are no overspent line items.
- Keep calculation details, negative shortfalls and readiness validation available; no money, schema or authentication changes.

## [0.5.0] - 2026-11-27

- Use consistent in-app dropdowns across theme, preferences, item/group/account editors, organization, setup and closeout.
- Short lists stay simple choices; lists with more than six choices are searchable. Timezone and transaction-item search remain available.
- Preserve selected values, keyboard/touch navigation, required-choice validation and existing save/cancel behavior. No new dependencies, schema/authentication changes or migrations.

## [0.4.0] - 2026-11-27

- Make transaction line-item selection searchable by item, category and group, with keyboard navigation and explicit result selection.
- Preserve automatic selection for contextual entry; allow searching for a replacement. Reuse the existing payment-remainder picker.
- No new dependencies, data/schema/authentication changes or migrations.

## [0.3.3] - 2026-11-27

- Align Unspent total with its section title; show a matching aggregate Overspent total when multiple ordinary/carried items are overspent, without changing closeout calculations.
- Keep Close month disabled and neutral until review is checked and required resolutions/destination are valid; checked readiness makes it green and clickable. Unchecking disables it again.
- No data, schema, authentication or migration changes.

## [0.3.2] - 2026-11-26

- Compact closeout: place Log transaction and Move to savings side by side, reduce choice/content spacing, and remove the divider above Remaining to save.
- Label the final action Close month to distinguish month finalization from saving edits or dismissing the dialog. Existing closeout and data rules are unchanged; no migration.

## [0.3.1] - 2026-11-26

- Make Unspent an exclusive radio choice: Log transaction, Move to savings, or Contribute to overspent item when applicable. Show only the selected controls; transaction save/cancel returns to recalculated closeout. Switching choices clears inactive contribution/destination drafts. Partial contributions retain remainder saving.
- No storage, schema or migration changes; retain the 0.3.0 compatible-reader requirements.

## [0.3.0] - 2026-11-26

- Separate closeout into Unspent at the top and Overspent below. Contribute available unspent money to carried deficits in full or in part, then save only the remainder to a savings item with its account shown. Ordinary monthly overspending is listed separately and already deducted from available unspent money.
- Persist exact unspent contributions with the closure; preserve source transactions and original next-month plans. Validate pooled availability and residual savings coverage/negative carryover on both client and server. Latest-close reopening reverses all closeout allocations.
- No D1 migration. Saved `unspentAllocations` requires compatible frontend/Worker readers; older strict readers reject the field. Fix forward or retain a compatible reader; never rewind budget/authentication data for code rollback.

## [0.2.1] - 2026-11-26

- Style closeout and next-month setup like Add transaction, with a pinned close/title/action row and independently scrolling body. Preserve review, validation, calculations and all close/start behavior. No data/schema/migration changes.

## [0.2.0] - 2026-11-26

- Simplify closeout to decisions and an optional calculation. Distinguish unspent monthly allocations from unallocated income and show their item sources.
- Let each overspent carryover item explicitly carry its negative balance forward or be covered by a selected savings fund. Reserve transfers conserve money, preserve transactions and starting-plan templates, and reverse when the latest month is reopened.
- No database migration. After a closeout with deficit choices/transfers is saved, retain a compatible frontend/Worker reader; older strict readers reject these closure fields. Never rewind budget or authentication records for code rollback.

- Simplify Account balances to independent account cards, without introductory text or an enclosing card. Totals and item breakdowns are unchanged.

- Collapse Budget allocation into a slim, non-interactive summary below the header while scrolling. Show the planned allocation percentage and any unallocated/over-budget amount, updating with plan edits; restore the full card at the top. Preserve selected-month totals and desktop item details. No data, API or migration changes.

- Add confirmed Delete item at the bottom of Edit Item for unused open-month items. Preserve closed history, block activity/carried-balance loss, and exclude deleted items from later budgets; no database migration.

- Add a separate Investing bucket and allocation slice, with item creation/grouping and history-safe organization moves. Existing items and amounts are unchanged; no database migration. Saved Investing documents require compatible frontend/Worker readers.

- Use the same allocation control in History and Budget, without duplicate headings or extra footers/totals; show Future Expenses as its own major-bucket slice.
- History now leads with recorded income and net tracked outgoings, with an initially collapsed allocation pie and planned breakdown; full-budget opening and imported snapshots remain available.

- Keep desktop Budget allocation pinned below the header, with independently scrollable item details and unchanged phone layout.

- Opt-in main-only automatic Worker deployment after all checks/browser regressions pass, with private installation secrets, existing-target/binding verification, stale-commit protection and hosted asset/authentication checks.
- Deployments stop on pending migrations; no automatic database, account or budget changes.
- Public-facing README no longer advertises the maintainer’s private household URL.

## [0.1.0] - 2026-11-17

Initial versioned baseline, previously developed and deployed incrementally.

### Included

- Manual, zero-based budgeting for one household with separate username/password accounts, owner-admin user management and protected first-install setup.
- Shared D1 saves with conflict detection, retry recovery, versioned backups and JSON export.
- Planned, Spent and Remaining views; inline plan adjustments, contextual transactions, Favorites and responsive item details.
- Single payment/receipt confirmation from Remaining amounts, including date/amount editing, optional remainder allocation and duplicate-payment guards.
- Savings, carryover spending and Future Expenses, monthly closeout and read-only imported historical months.
- Credential-free GitHub checks covering types, domain/integration tests, builds, Worker dry run and synthetic phone/desktop browser regressions.
- Main-branch, contribution and versioned-release documentation.
- Browser resize acceptance waits for the real constrained form layout before measuring pinned controls, preventing an asynchronous viewport-event race.
- Explicit optional build-tool dependencies, version-scoped install-script approvals for esbuild/workerd, and early CI runtime-binary verification.

### Installation and compatibility

- Node 24; install locked dependencies and build the source. Each household supplies its own Cloudflare Worker/D1 configuration and secrets outside Git.
- Fresh installations require all included migrations (`0001` through `0005`) and private first-start setup; existing installations apply only their pending reviewed migrations. This release-organization change itself adds no migration.
- Frontend and Worker must be published together. Saved Single payment metadata, Future Expenses and historical imports require compatible readers; do not roll back to earlier strict readers or rewind budget/authentication data.
- No bank connectivity, public signup or hosted multi-tenancy. A separate-account installation and full disaster recovery still need a documented rehearsal before broader public release.
- Repository remains private and no open-source license has been selected. No license grant is implied by this version.

See [deployment](docs/DEPLOYMENT.md), [accounts](docs/AUTH.md) and [release policy](docs/RELEASING.md).
