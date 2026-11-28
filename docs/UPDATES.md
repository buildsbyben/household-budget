# Choose when your household updates

The Cloudflare Worker and D1 database run independently of GitHub. The shared source supplies versions, not shared hosting or shared household data. No automatic updates, central deployment service or in-app update button is included in version one.

## GitHub installation repository (recommended for convenient manual updates)

Use the [installation template](../installation-template/README.md) in your own small repository after completing initial installation. Keep deployment settings and secrets in that repository's Actions secrets, never source control. Each update is:

1. Read the release notes and compatibility/migration requirements.
2. Select a published stable release with `node scripts/release.mjs select v1.0.0` in the installation repo. While source is private, supply authorized `UPSTREAM_READ_TOKEN` privately; public source needs no personal token. This writes only `release.json`.
3. Review and commit the version and full commit pin to your installation's main branch. Pin selection itself does not deploy.
4. Open Actions → Update household → Run workflow on main, choosing **verify** first. This resolves the published release, checks exact tag/commit/package identity, runs source tests/builds, checks the existing installation and performs a dry run. No code or database changes occur.
5. Run the same workflow with **deploy**. It uploads to the existing Worker, preserves bindings and secrets, compares hosted assets and verifies anonymous account/budget APIs remain denied. No migrations run automatically.

A main change during preflight stops deployment. Updates are serialized; no run silently follows upstream main. A moved tag, unpublished version, modified tracked source, mismatched database or pending migration fails closed. Read-only checks on pull requests never receive deployment secrets. Treat installation workflow/main changes as privileged and review them.

The selected pin is not proof of the currently running release: the successful Deploy workflow and Cloudflare deployment metadata are the receipt. Verify-only runs do not change the installed version. Retain the previous compatible Worker version before deployment; the runner's detailed receipts are temporary and must not be published as public artifacts.

## Without a GitHub account / without Actions

Once the source is public, a GitHub account is not needed to clone it. While it is private, source access requires an authorized GitHub identity. Cloudflare credentials are still required to deploy in either case.

Use Node 24, Git and the release's locked Wrangler dependency. Clone the repository, fetch tags and check out the **full commit SHA from the published release**, not main. Confirm its tag matches. Keep your existing installation JSON and provider credentials outside version control. Run:

```sh
npm ci --include=dev --include=optional
npm run check
# Set RELEASE_VERSION=v1.0.0 and RELEASE_SHA to the reviewed full commit.
# Privately supply CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID,
# and WORKER_DEPLOY_CONFIG (the existing installation JSON).
node scripts/ci-deploy.ts --local --dry-run
node scripts/ci-deploy.ts --local --deploy
```

These are explicit existing-install update commands, not database initialization. Use a clean Git checkout with the selected tag available. The local path validates tag, package, commit, existing target and migrations; the operator confirms publication/release notes. It does not need a GitHub API token. Before invoking, load deployment credentials via your chosen private credential manager; never put token values in shell history or chat. `WORKER_DEPLOY_CONFIG` may be loaded from the ignored installation config. `.worker-check-working/deployment-before.json` and `deployment-result.json` contain private recovery metadata; retain them privately.

For first installation, follow [DEPLOYMENT.md](DEPLOYMENT.md) and [AUTH.md](AUTH.md). For migrations, privately back up and apply only the reviewed required migration before rerunning the update. Existing 0.6.0 installations need no new migration for 1.0.0. No export/import, new accounts or new Worker are necessary for that update.
