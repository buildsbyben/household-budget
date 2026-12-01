# Privacy and data handling

Household Budget is designed for privacy-conscious, manual household budgeting. Each installation runs in its installation owner’s Cloudflare account; there is no central Household Budget service receiving every installation's budget. These statements describe the supplied application, not independently modified copies or additional services an installation owner enables.

## What the app does and does not send

- The browser loads the application and uses same-origin APIs for sign-in, accounts, budget records and recovery points.
- The Worker processes requests and stores household data in the installation's D1 database. Accounts, sessions and authentication/rate-limit metadata are also stored there; technical metadata can include IP addresses and user-agent information.
- No bank connection, bank credential collection, advertising integration or built-in usage analytics is included. Better Auth telemetry is explicitly disabled in the application configuration.
- Fonts/icons and application assets are bundled rather than loaded from third-party font or analytics services. Links to GitHub or Cloudflare open those services only when followed; those services have their own policies.
- Source hosting and build tooling are separate from running the app. GitHub Actions and development/provider tools have their own processing, logging and telemetry settings. An installation owner can introduce additional logging or integrations; this document cannot promise that every installation has identical settings.

## Cloud-hosted, not zero-knowledge

The supported deployment uses Cloudflare Workers and D1 in your account. It is not local-only, offline-first or end-to-end encrypted. The application backend must be able to read budget records to serve household members. Infrastructure administrators with sufficient account/database access can read them too.

Cloudflare documents D1 encryption at rest and in transit, with Cloudflare-managed keys. This protects different boundaries than end-to-end encryption and does not make the provider unable to process data. See [Cloudflare D1 data security](https://developers.cloudflare.com/d1/reference/data-security/). Hosting, request metadata and provider retention remain subject to Cloudflare's services and your configuration.

Self-hosting removes the need for a centrally operated budgeting-service account. It does not eliminate trust in the hosting provider, protect a compromised device, or guarantee that an incorrectly configured installation is secure.

## Browser storage and downloads

The app stores theme preferences locally. Pending changes and recovery copies can include budget data in browser local storage so failed saves do not silently discard work. Preview/demo data and legacy local budgets can also be stored on the device. This browser storage is not application-encrypted and should be treated as sensitive; signing out is not a promise to erase every recovery copy.

Downloaded JSON exports contain budget information and are not application-encrypted. Store them privately, preferably using encrypted storage under your control. Avoid shared browser profiles, and preserve any needed recovery drafts before clearing site data.

## Access, history and recovery

Household members share the household budget; separate logins do not create separate private financial compartments. Public signup is disabled and the owner-admin manages membership. Authentication is not a substitute for restricting access to the hosting account and database.

Saved revisions, recovery points and exports can retain earlier budget content. Removing an item from the current view is not a promise of immediate deletion from every retained copy or provider backup. Budget JSON exports are separate from database/account backups; follow [deployment and recovery](DEPLOYMENT.md#export-and-restore) for the distinctions.

## Owner responsibilities

- Secure the Cloudflare account, credentials, household logins and devices; grant access only where needed.
- Review updates and apply them deliberately. Source releases do not automatically update an installation.
- Keep private exports and a tested recovery plan; do not publish real budget data in screenshots, issues, logs or source repositories.
- Review any additional provider logging, analytics, backups or integrations you enable, and explain relevant choices to household members.

“Privacy-focused” describes these design choices, not an independent security certification or a guarantee of anonymity. Report suspected vulnerabilities using [the security policy](../SECURITY.md), not a public issue containing private data.
