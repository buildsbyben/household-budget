# Deploy to Cloudflare: fresh installation

The public-button flow has been exercised through private installation-repository creation, separate Worker/D1 provisioning, deployment, explicit migrations, and first-admin setup. This is a guided self-hosted installation, not a zero-configuration managed service.

## What the button does

The button below can copy this public source into your GitHub/GitLab account and provision a Worker with its own D1 binding:

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/buildsbyben/household-budget)

Cloudflare's [deploy-button documentation](https://developers.cloudflare.com/workers/platform/deploy-buttons/) requires a public source repository. Deploying through Wrangler is a separate supported path, not a test of the button’s account-consent and provisioning flow.

The root `wrangler.jsonc` is a portable installation template: no account ID, database ID, household data or credentials. Wrangler supports [automatic D1 provisioning](https://developers.cloudflare.com/changelog/post/2025-10-24-automatic-resource-provisioning/) when the binding has no database ID. Use a unique Worker and database name and confirm the selected account before deployment. Never attach another household's database.

Cloudflare should select `npm run build` and `npm run deploy`. The deploy command publishes code and provisions the binding; it deliberately does **not** apply migrations or create accounts. The empty `AUTH_SECRET` example advertises the private secret input, not a usable default. The `.invalid` application origin deliberately locks account APIs until configured. Version-preview URLs are disabled.

## Complete the new installation

1. Choose the hosting account and who will retain infrastructure access. The app’s administrator and the Cloudflare account owner are separate roles. You can host an installation for someone who does not have a GitHub account; connect your own Git account and keep responsibility for infrastructure clear. Check your account’s plan and limits; do not assume successful deployment guarantees free-tier capacity.
2. Use a new clone of the reviewed source with Node 24 and `npm ci --include=dev --include=optional`. For terminal-based installation, follow [the explicit installation configuration path](AUTH.md#set-up-an-isolated-installation). For the button, select unique resource names and retain the generated repository/configuration containing the provisioned D1 ID. Never run installation commands from the canonical source checkout. Choose a private generated repository if you want your installation configuration kept private. After new Git provider consent, reopen the deploy-button link if Cloudflare returns to a general repository selector.
3. Inspect the newly provisioned database and confirm it has no household data. In the generated installation repository, set `vars.APP_ORIGIN` to the exact HTTPS Worker URL (no path or trailing slash). Preserve its generated Worker name and database binding. Keep this configuration in the installation repository, never copy it back upstream. If the generated configuration has no database ID, obtain the new database's ID from the Cloudflare dashboard and record it before continuing.
4. Disable automatic deployments in the installation's Workers Builds settings before pushing configuration changes. Keep updates manual and review migrations before each deployment. Source GitHub checks do not deploy; a button-created Workers Builds connection is separate and can deploy on pushes unless disabled.
5. With that repository and database explicitly selected, apply migrations and deploy the configured build:

   ```sh
   npm run db:migrate -- --config wrangler.jsonc
   npm run build
   npx wrangler deploy --config wrangler.jsonc --dry-run
   npm run deploy
   ```

   All migrations, including the login-cleanup index, are required. If any migration fails, stop and diagnose that exact target; do not delete the database or run setup. For later updates, take a private backup and apply migrations **before** deploying compatible code. The button's initial locked deployment is not the existing-install update procedure.
6. Set a unique random `AUTH_SECRET` of at least 32 characters privately in the Cloudflare secret field or with `npx wrangler secret put AUTH_SECRET --config wrangler.jsonc`. If it was already set through the button, preserve it. Do not place secrets in config, command arguments, chat, screenshots or build logs. Never rotate an existing installation's secret as a setup step.
7. In the installer's own interactive terminal, run:

   ```sh
   npm run setup -- --config wrangler.jsonc --remote
   ```

   The command inspects the empty database, asks for confirmation and creates only a private setup key. Open its private link directly. Let the intended household owner choose their username/password; do not create an account on their behalf without agreement. Start with no optional members for the first CPU/owner-setup test. The resulting budget is empty, not seeded from a demo or another installation.
8. Finish setup, sign in, and run the acceptance checklist below with explicitly synthetic entries. Remove `SETUP_KEY` after setup. Stale links must already be rejected by the server. Keep a private receipt of the tested source commit, Worker version and migration state outside the source repository.

## Hosted acceptance checklist

- [ ] Correct account, distinct Worker/D1, correct origin and no demo flag.
- [ ] Migrations complete; no real budget or accounts copied from another installation.
- [ ] Missing/wrong setup key cannot claim the app; setup succeeds once only.
- [ ] Owner chooses credentials, signs in and sees an empty budget.
- [ ] Synthetic item/transaction save survives reload and a second browser session.
- [ ] Phone and desktop login, navigation, logout and persistence work.
- [ ] Optional member must replace the initial password before accessing the budget.
- [ ] Anonymous requests, alternate origins and repeat owner setup are denied.
- [ ] Setup/sign-in hashing and normal saves fit the chosen Workers plan’s CPU allowance; inspect Cloudflare errors/usage, not just browser success. Free-tier mileage varies; [Workers Paid starts at $5 USD/month per account](https://developers.cloudflare.com/workers/platform/pricing/) (checked December 1, 2026), with usage-based extras. See [hosting trade-offs](EFFICIENCY.md#free-or-paid-hosting).
- [ ] Private export/recovery instructions are usable; no destructive recovery on the new owner's data.
- [ ] Automatic builds disabled; manual update and backup instructions understood.
- [ ] If using the button, verify the actual provisioning flow and generated configuration/secret prompts.

Do not use the new household's real data for project screenshots. Capture the gallery separately with fictional fixtures; never reuse setup links, passwords, account identifiers or personal budget exports.

## Rollback and unresolved evidence

No remote resources are created by source tests, builds or dry runs. An abandoned test installation should remain isolated; remove only explicitly approved test resources after confirming ownership and retention needs. For code rollback, preserve D1 data, accounts and secrets; keep a compatible reader or fix forward. Never restore old passwords to roll back code.

Local tests cannot establish hosted CPU limits, account consent, provider-level recovery or successful public-button provisioning. Use the checklist for your own installation; successful tests of one installation do not establish another installation’s limits or recovery readiness.
