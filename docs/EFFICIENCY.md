# Resource use and efficiency

Household Budget favors bounded work for a small shared household. A current household installation runs on Cloudflare’s free tier, as reported by its owner. This is not a measured guarantee for every workload; authentication CPU, budget/history size and account-wide usage can affect whether another installation fits within the free allowances.

## Refreshes and saves

- While actively used, an eligible view checks the budget version at 15-second intervals. After one minute without interaction, checks slow to once per minute; after five minutes they slow to once every five minutes. Returning focus, visibility or connectivity requests a prompt refresh. Near-simultaneous events are coalesced.
- Hidden tabs, pending/failed saves, overlapping requests and active editing do not background-refresh the budget. Failures back off to a maximum five-minute interval; reconnect/focus can retry sooner.
- Unchanged responses contain the version, not the budget document. They still perform server-side authentication and membership checks; those safeguards are not cached away.
- Saves retain the existing short debounce. Unchanged edits do not issue a new save. A successful save supplies its accepted version, eliminating an immediate redundant read; the next eligible refresh checks for other members' changes.
- Conflict checks, uncertain-response retry identities, pending-draft recovery and server-attributed transaction authors remain intact.

## Storage trade-offs

The current budget is one indexed record. Each real accepted save also records a revision and refreshes the current weekly checkpoint. Monthly snapshots change when a closure changes. Retention remains 10 recent revisions, up to six active-month weekly checkpoints, and up to 24 monthly snapshots. These writes are intentional recovery protection.

Records contain complete budget documents. Small row counts do not mean zero storage or CPU cost: larger histories cost more to validate, serialize, transfer and retain. The application bounds incoming save payloads. Avoid replacing the document model or weakening recovery solely to reduce row counts without workload evidence and a separate migration design.

Migration `0006_login_cleanup_index.sql` adds a range index on login-attempt expiry windows. It changes no credentials, limits or retention rules. The index uses some storage and adds index-maintenance work to login-attempt writes; it avoids repeatedly scanning all active attempts to find expired ones. Existing installations must review/apply this additive migration before deploying the release; the updater refuses pending migrations. Old application code remains compatible with this index, so ordinary code rollback does not require dropping it or restoring data.

## Reproducible local evidence

`npm run check` includes a disposable D1 efficiency fixture. With 1,010 login-attempt rows (10 expired, 1,000 active), the expiry-selection measurement fell from 1,010 rows read to 11 after indexing. The deletion preserved all 1,000 active attempts and their counters. These are local Miniflare/D1 metrics, not production billing measurements.

The deterministic refresh-policy fixture models one unattended visible hour: 18 background checks versus the prior 240, excluding initial load and user/focus/reconnect events. These are budget-version checks only: independent visible-tab session checks remain once per minute so account changes and revoked access are noticed promptly. Thus a quiet visible hour has approximately 78 scheduled budget/session requests rather than 300, before initial load and other events. Each request can read multiple rows. Multiple tabs/devices each perform their own checks. Browser acceptance covers actual idle, hidden, focus/reconnect and no-op-edit behavior on phone and desktop sizes; save/reliability suites cover uncertain responses and conflicts.

Re-run against the intended version and inspect Cloudflare's actual CPU and D1 metrics before promising free hosting. Never log private budget contents to collect performance data. See [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/).
