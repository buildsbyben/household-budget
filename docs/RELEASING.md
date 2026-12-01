# Versioned application releases

## Single source

`buildsbyben/household-budget` is the canonical application source. Develop on short-lived feature branches from `dev`, review the diff and merge only after the Tests, types and Worker build check (including browser regressions) passes. Checks remain credential-free. A separate post-check job deploys pushes to `dev` only to the isolated staging installation using a dev-only GitHub environment; there is no production deployment job. Environment branch restrictions and target checks guard deployment; provider credential permissions remain a separate boundary. The canonical repository is public. Project code is licensed under MIT.

Each installation independently pins a published release tag **and its exact commit**. Its private deployment repository contains no maintained app copy. Changing upstream main or publishing a release does not update any household. See [UPDATES.md](UPDATES.md) and [the installation template](../installation-template/README.md).

## Version one and subsequent releases

The version-one baseline is `v1.0.0`. Package and root lockfile versions must agree with the tag; About reads the package version. Use semantic major/minor/patch versioning after 1.0. Application versions and budget `schemaVersion` are separate. Keep existing 0.x releases and history unchanged.

1. Set package.json and package-lock.json root versions; update CHANGELOG.md with migrations, saved-document compatibility and rollback limits.
2. Run `npm ci --include=dev --include=optional` and `npm run check`. Run synthetic browser regression suites and inspect rendered phone/desktop output for UI changes. Keep builds immutable during review.
3. Merge the reviewed PR and verify checks on the exact merged commit. Never move an existing tag or force-push release history.
4. Create a draft GitHub Release for a new `vX.Y.Z` tag targeting that exact full commit SHA. Review its notes, then publish the release. The included MIT license applies to project code.
5. Installation owners select the published release separately. A successful source release is not a successful deployment. Retain previous compatible Worker versions and private deployment receipts.

No application source or generated bundle may contain household configuration, credentials, accounts, exports or private receipts. Release source archives are generic; deployment builds use each household's own configuration. Installer tooling lives in installation-template and is copied deliberately when changed; updating app code does not silently replace installation workflows.

## Compatibility and recovery

Version 1.0.0 includes additive migration `0006_login_cleanup_index.sql`, which indexes expired login-attempt cleanup. It does not rewrite budgets, passwords, sessions, or retention rules. Fresh installs require all six migrations. Existing development installations apply only missing migrations after a private backup; code compatible with the previous schema can retain the added index during rollback. Older installations must review [DEPLOYMENT.md](DEPLOYMENT.md) and explicitly apply any missing migrations after private backup before deploying.

Rollback is only to a compatible application reader. Never rewind budget records, passwords, sessions or rotated credentials merely to roll back code. Pending migrations stop the updater. A failed hosted check is reported as failure without automatically rolling back code or data; inspect the retained compatible version and fix forward as appropriate.


## Development and staging

`main` is stable; `dev` integrates the next release. Features branch from `dev`, pass checks, and merge back to `dev`. A push to `dev` deploys its exact commit only after the complete check job (including phone/desktop browser regressions) passes. Pull requests, forks, tags and `main` never run the staging deployment job. The `staging` environment permits only the `dev` branch. Failed checks leave the previous staging build running.

Staging deployments are serialized and reject a checkout superseded by a newer `dev` head before upload. They preserve the existing Worker, database, secrets and hostname, reject pending migrations, and record exact source/current/previous Worker versions in the job summary. Apply reviewed migrations separately after backup; do not automatically roll back data or credentials. Hosted-file verification retries read-only comparisons for propagation; it never retries the upload automatically.

Review staging before promoting `dev` into `main` and publishing a new stable tag. Production installations remain explicitly release-pinned and manually deployed. Publishing a stable release does not update them. Never move published tags. Delete merged feature/release branches only after confirming their work is preserved and no worktree has unfinished changes.
