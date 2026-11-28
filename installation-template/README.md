# Household installation repository

This is deployment control, not another copy of the app. Shared code lives in `buildsbyben/household-budget`; `release.json` selects the published version and exact commit this household intends to run. Cloudflare holds the actual app, accounts and budget data.

## Initial setup

1. Complete the manual Worker/D1/account installation in the source repository's docs/DEPLOYMENT.md and docs/AUTH.md. This updater intentionally refuses to create or rebind resources.
2. Copy this directory's contents, including `.github`, into a small private repository with `main` as its default branch. Keep only installation tooling here; do not copy application source or data. Preserve your own installation documentation when updating this template.
3. Using Node 24, run `node scripts/release.mjs select v1.0.0` once that release is published. Review/commit `release.json`; `release.example.json` is only a placeholder, never a working pin.
4. Configure Actions repository secrets privately: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and `WORKER_DEPLOY_CONFIG` (complete existing installation JSON). The Cloudflare token needs Worker deployment/settings access and D1 migration-table read access. It is not used to apply migrations or change financial/account records.
5. While upstream is private, also configure `UPSTREAM_READ_TOKEN` with access to the source repository. Prefer a fine-grained token limited to source Contents read and Metadata read. The built-in GITHUB_TOKEN cannot read a different private repository. Remove this extra secret once upstream is public and confirm verification works with the built-in token. Never put a token in Git or the pin file.
6. Actions → Update household → Run workflow → main → **verify**. After success, run **deploy**. Existing secrets, database, URL and accounts are retained.

## Updates

Read the new release notes, then run `node scripts/release.mjs select vX.Y.Z` (with authorized read credentials privately supplied if needed). Review/commit the new release.json to main and run Verify, then Deploy. You may also edit the pin manually using the exact release commit; verification rejects mismatch. No pushes automatically deploy. Leave the pin unchanged to stay on the existing version.

Checks on pushes/PRs only validate installer tools and pin format, without credentials. Manual verification additionally checks that the upstream release is published and stable and its tag still matches the pinned commit. Builds/tests run without Cloudflare credentials; these enter only the final deployment/preflight step. No credentials are persisted by checkout.

Keep your private installation docs and recovery records separate. Workflow logs include source identity and results; Cloudflare metadata includes the release and commit. A chosen pin and a Verify pass do not establish that Deploy completed. Keep the prior compatible Worker version; code rollback is not permission to rewind budget/auth data. Pending migrations require a private backup and a separately reviewed manual migration.

The workflow uses normal GitHub Actions allowances; no paid plan, recurring job or automatic update is configured. Installation tooling is updated explicitly from a reviewed upstream template, not silently during application updates. Terminal deployment remains available; see upstream docs/UPDATES.md.
