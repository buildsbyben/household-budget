# Resource use and efficiency

Household Budget favors bounded work for a small shared household. My household installation runs on Cloudflare’s free tier. This is not a measured guarantee for every workload; authentication CPU, budget/history size and account-wide usage can affect whether another installation fits within the free allowances.

## Free or paid hosting

I have used my household installation on the free tier for several weeks without issues, including before the optimizations below. Your mileage may vary. Password hashing remains unchanged; ordinary authenticated requests reuse the session rather than hashing a password every time.

As checked on December 1, 2026, [Workers Paid](https://developers.cloudflare.com/workers/platform/pricing/) starts at $5 USD/month per account. Its default HTTP-request CPU allowance is 30 seconds, versus 10 ms on Free, providing headroom for the password checks measured below. Check any explicitly configured CPU limit as well; upgrading is not a guarantee against unrelated failures. See [CPU limits](https://developers.cloudflare.com/workers/platform/limits/#cpu-time).

The base plan supports multiple projects on the same account, not just this budget app; existing Workers Paid customers do not need another base subscription for it. Included usage is shared, overages and other services may cost extra, and prices can change. Consult current Workers and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) before choosing a plan. This can be an alternative to a separate budgeting subscription, especially for existing Cloudflare users, but self-hosting still requires updates, backups, and account management.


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


## Hosted release-readiness sample

A 2026-12-01 staging sample with fictional data recorded 177 successful Worker invocations and one client disconnect, with zero reported Worker errors. For the successful invocations, Cloudflare Analytics reported median CPU time of about 12.6 ms and 99th-percentile CPU time of about 176 ms. The API reports these values in microseconds; the values here are converted to milliseconds. These are aggregate observations, not endpoint-specific profiling or a load test.

Those values exceed Cloudflare’s documented 10 ms Workers Free CPU allowance. Successful requests do **not** establish reliable free-tier headroom; occasional execution flexibility is not a capacity guarantee. Authentication and ordinary data operations still need separate profiling before making a stronger free-tier claim. Do not weaken password hashing or other access controls to meet a performance target. See [Workers CPU limits](https://developers.cloudflare.com/workers/platform/limits/#cpu-time).

## Authentication service lifetime

Reuse the configured Better Auth service within a Worker isolate, keyed by the D1 binding and checked against origin, secret, and session duration. This avoids rebuilding the library’s adapter, plugins, and endpoint definitions for every request. Configuration/setup checks do not initialize the general authentication router. Failed initialization is evicted so a later request can retry.

This is not a user/session cache: each request still verifies its session and current membership against the database. Cookie caching remains disabled; logout, password changes, and account disablement retain immediate revocation. Password hashing parameters, login throttling, and budget conflict/retry protection are unchanged.

### Bounded before/after staging check

A same-browser, same-region request probe measured the following Worker CPU times using live tail events (milliseconds, rounded by the provider). These are small samples, not an SLA, load test, or proof of Free-plan capacity.

| Request | Before | After configuration reuse |
| --- | --- | --- |
| Configuration read | median 3.5 ms (6 captured) | median 0 ms, range 0–1 ms (4 captured) |
| Session read | median 9 ms (7 captured) | median 3.5 ms, range 2–5 ms (6 captured) |
| Budget read | median 9.5 ms (4 captured) | median 4 ms, range 3–7 ms (8 captured) |

After the change, three saves of the unchanged fictional document and one duplicate retry consumed 20, 7, 8, and 7 ms. They preserved the document; the duplicate did not advance its revision. This does not establish save CPU for larger budgets or complex closeout changes. Rejected-login probes still consumed 76–105 ms before and 142 ms in one captured request afterward. The small login sample does not establish a regression or improvement: password work remains expensive and unchanged.

The installed authentication library already selects its native `node:crypto` scrypt implementation for Workers, using its existing N=16384, r=16, p=1, 64-byte derived key. Unknown-user login deliberately performs password work too, so rejecting it cheaply would alter an account-enumeration safeguard. No hash cost, login limit, or revocation check was reduced. Reliable operation under a strict 10 ms CPU ceiling remains unresolved.

## Additional bounded work reduction

- Parse the previous saved budget once per save request and reuse the already computed canonical request during recovery checks. This does not cache a budget across requests or remove transition validation.
- Reuse date/time formatter configuration, bounded to 32 timezone entries, across validation and calendar calculations. Dates and results are computed fresh; invalid timezones are still rejected. Fixed month-label formatters are also reused.
- Skip transaction-search text construction when the search is empty, and memoize closeout calculations against all their inputs so unrelated renders do not repeat them.

A local Node microbenchmark of 2,000 identical timezone-date calculations took approximately 208 ms with a new formatter each time and 31 ms with reuse. This isolates formatter construction; it is not an end-to-end Worker CPU or billing measurement. Regression coverage includes timezone month boundaries, DST, invalid zones, eviction, budget recovery, and save conflicts. No new dependency, migration, background job, or reduced authentication/retention policy is required.
