# Versioned application releases

## Single source

`buildsbyben/household-budget` is the canonical application source. Develop on short-lived branches from `main`, review the diff and merge only after the Tests, types and Worker build check (including browser regressions) passes. Source CI has no deployment job or household credentials. The canonical repository is public. Project code is licensed under MIT.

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
