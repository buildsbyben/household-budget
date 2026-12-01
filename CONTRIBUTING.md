# Contributing

Household Budget is licensed under the [MIT License](LICENSE). Preserve applicable copyright, license and third-party notices in contributions and redistributions.

I welcome focused fixes, clearer documentation, and suggestions that fit the app’s manual, single-household scope. For larger changes, open an issue first so we can discuss the approach.

1. Read README.md, AGENTS.md and docs/PLAN.md. Keep the app manual and single-household; do not add bank connections or multi-tenancy incidentally.
2. Branch from current `main` using `feature/`, `fix/` or `chore/`. Keep changes focused, preserve existing authorship and submit a pull request to `main`.
3. Use Node 24 and `npm ci --include=dev`. Run `npm run check`; for UI changes, build and run `npm run test:browser` with a sandbox-capable Chromium, then inspect phone/desktop screenshots. See README.md for the browser setup.
4. Test relevant financial/storage invariants with synthetic fixtures, including stable IDs, exact cents, carryover, retries and closed-month guards. Do not use real household data or shared credentials in tests.
5. Explain behavior, compatibility/migrations, checks and any incomplete acceptance in the pull request. Include a changelog entry for user-visible changes. Follow docs/RELEASING.md for release version bumps.

Never commit installation config, secrets, SQL/database exports, actual budgets, account records or private screenshots. Keep test captures under ignored test-results/. Reviewed public documentation screenshots must use fictional data and contain no private information. Do not include private records in issues or pull requests. Preserve authentication and keep ordinary code rollback separate from financial/account recovery.

I review contributions before merging and require successful checks. Source pushes and pull requests never deploy a household. Each installation deliberately selects a published version and exact commit, then runs the separate manual Verify and Deploy workflow described in [versioned updates](docs/UPDATES.md). There is no automatic npm publication or release-on-every-push. Release tags and deployments follow [the release policy](docs/RELEASING.md).

For suspected vulnerabilities, follow [the security policy](SECURITY.md). Do not put exploit details, credentials or household records in public issues or pull requests.

Feature pull requests target `dev`. After checks and staging review, promote `dev` to `main` for a stable release. Staging deployment is not production deployment.
