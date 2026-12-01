# Development instructions

Read README.md and docs/PLAN.md before editing.

- Keep this a manual, single-household application; no bank connections or hosted multi-tenancy.
- Use Node 24 and locked dependencies. Run `npm run check`; UI changes also require `npm run test:browser` and rendered phone/desktop review.
- Use synthetic fixtures only. Never commit household data, credentials, exports, installation bindings, private screenshots, machine-specific paths or internal operational notes.
- Preserve integer minor units, stable identities, idempotent saves, negative balances, carryover and closed-month guards. Carryover is not new income.
- Preserve Better Auth username/password accounts, one owner-admin, admin-managed members and private terminal recovery. Never add a hosted auth bypass.
- Browser-only demo and authenticated shared storage are separate modes. Do not infer persistence from UI alone.
- Keep installation-specific deployment resources and credentials outside source. Never deploy without scoped authorization; migrations and code deployment are separate actions.
- Branch features from dev; merge reviewed features into dev, then promote reviewed dev to main for releases. Preserve contributor authorship and require successful checks before merging. Do not force-push release history or move published tags.
- Use the MIT license for project code; preserve third-party licenses and notices. Keep private installation details out of this public repository.
- Do not add paid services or recurring jobs without approval.
