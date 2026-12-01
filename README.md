# Household Budget

Privacy-focused, self-hosted budgeting for one household. Plan spending, record transactions manually, and manage savings without connecting bank accounts.

I built Household Budget for my own household and am sharing it for people who want the same hands-on approach. My goal is to keep the everyday work straightforward: plan the month, record what happens, and see where things stand.

Household Budget is for people who want to give their money a purpose and control their own budgeting installation instead of relying on a centrally operated budgeting service. Household members share one budget through separate logins. You enter income and spending yourself; the app does not fetch bank transactions or move money.

Built with React, TypeScript, a Cloudflare Worker and D1. The supported deployment runs in **your own Cloudflare account**. This is not a local-only desktop app or a ready-made hosted subscription.

## Features

- Separate username/password accounts with one admin and household members.
- Shared budget saves, conflict detection, retry recovery and JSON export.
- Planned, Spent and Remaining views; contextual transactions and inline plan adjustments with a signed budget-balancing shortcut.
- Savings goals, a separate Investing bucket, carryover spending, Future Expenses and monthly closeout.
- Versioned recovery points and read-only historical imports.
- Responsive phone/desktop layout, themes and installable app metadata.

Each installation owns its database, configuration and credentials. Browser previews use synthetic data and do not provide shared saving or authentication. The authenticated application requires an explicitly configured Worker and D1 database. No offline synchronization is provided.

## See it before you install

Explore the [desktop and mobile screenshot gallery](docs/SCREENSHOTS.md), including light and dark themes, item details, transactions, savings goals, and future-expense accounts. All screenshots use fictional sample data.

[![Household Budget desktop overview in light mode, with favorites and the allocation chart](docs/screenshots/01-desktop-budget-light.png)](docs/SCREENSHOTS.md)

<p>
  <a href="docs/SCREENSHOTS.md"><img src="docs/screenshots/06-mobile-groceries-dark.png" alt="Mobile spending details in dark mode" width="260"></a>
  <a href="docs/SCREENSHOTS.md"><img src="docs/screenshots/07-mobile-savings-goal-light.png" alt="Mobile savings goal in light mode" width="260"></a>
</p>

## Privacy and household control

Built with privacy and household control in mind. Run your own installation, keep your budget in your own Cloudflare account, and track spending without connecting bank accounts. The app includes no advertising or built-in usage analytics.

**Privacy-focused does not mean end-to-end encrypted.** Your browser sends budget data to your installation's backend, which stores it in Cloudflare D1. The backend can read that data; Cloudflare provides the hosting and manages database encryption. Installation administrators with infrastructure access can access stored records. Browser recovery drafts and downloaded exports can also contain sensitive information.

Read [Privacy and data handling](docs/PRIVACY.md) for the data flow, browser storage, hosting boundaries and installation-owner responsibilities. Self-hosting gives you control over an installation; it does not remove the need to trust your hosting provider or secure your accounts and devices.

## Deploy your own

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/buildsbyben/household-budget)

Create a separate installation in your own Cloudflare account. Read the [installation checklist](docs/DEPLOY-BUTTON.md) before starting: database migrations, the app address, a private secret, and first-owner setup still need configuration. The public button has been tested through provisioning, deployment, and first-admin setup. Check your own installation before entering real household data.

## Start here

| What you want to do | Where to start |
| --- | --- |
| Use an existing household installation | Ask your installation administrator for the app URL and your login; follow the walkthrough below. |
| Host your own household | Read [deployment](docs/DEPLOYMENT.md) and [account setup](docs/AUTH.md). |
| Update an existing installation | Follow [version-pinned updates](docs/UPDATES.md); updates are manual. |
| Explore or contribute to the source | Use the development commands below and read [Contributing](CONTRIBUTING.md). |

### Everyday budgeting

1. **Set up the plan.** In Budget, choose the open month, organize your categories/items, and enter planned income and allocations. Zero-based budgeting means assigning the money you plan to receive to spending, savings or other purposes—not spending your bank balance down to zero.
2. **Record what happens.** Add income when received and enter expenses or refunds against the appropriate item. The app does not import transactions automatically from your bank.
3. **Review the difference.** Compare planned, spent and remaining amounts. Open an item for its transactions and details; use Transactions to search across recorded months.
4. **Keep savings and future expenses visible.** Use savings goals and carryover items for money reserved beyond the current month. Account balance summaries show budget allocations, not independently reconciled bank balances.
5. **Close the month deliberately.** Review the closeout calculation and resolve overspending before confirming. Start the next month with a blank plan or a prior plan; closed months remain available in History.
6. **Keep independent exports.** Download your budget through Settings → Export data and store it privately. Budget JSON exports do not replace a complete account/database recovery plan.

### Hosting requirements

You need your own Cloudflare account, a Worker and D1 database, Node 24 or newer, and enough terminal familiarity to configure an installation and run setup commands. GitHub is optional for deployment automation; it is not required to use the running app. Provider usage limits and charges depend on your account and usage; this project does not promise unlimited free hosting.

**Free-tier hosting:** I have been using my installation on Cloudflare’s free tier for several weeks without issues, including before the latest efficiency improvements. Your mileage may vary: usage, budget/history size, other projects sharing your account, and Cloudflare’s limits all matter. Staging measurements exceeded the documented Free-plan CPU allowance on some requests, particularly password checks, so successful use is not a guarantee of free hosting. See [measured limitations](docs/EFFICIENCY.md#hosted-release-readiness-sample).

**If you need more headroom:** Cloudflare Workers Paid starts at **$5 USD per month per account**, as checked on December 1, 2026. Its higher per-request CPU allowance addresses the specific Free-plan limit discussed above without weakening password security. This is an account-wide developer-platform plan, not a subscription to Household Budget: its included usage can also support your other Cloudflare projects. If you already pay for Workers, you do not need a separate base subscription for this app. Usage above included allowances and other services can add charges; $5 is a starting price, not a guaranteed total. Check current [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [CPU limits](https://developers.cloudflare.com/workers/platform/limits/#cpu-time), and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/).

For someone already building on Cloudflare, sharing that hosting plan across projects may be more useful than paying a separate budgeting-app subscription. The trade-off is that you manage this installation, updates, and backups yourself.

The guided [Deploy to Cloudflare installation path](docs/DEPLOY-BUTTON.md) has been exercised using this public source. It still requires the configuration and setup steps in the checklist.

You are responsible for access, updates, and backups for your installation. Setup is documented but is not a one-click managed service. Local and CI checks do not replace testing your own installation and recovery plan.

Follow [deployment](docs/DEPLOYMENT.md), [account setup and recovery](docs/AUTH.md), and [shared storage](docs/SHARED-BUDGET.md). Use your own installation configuration and credentials, never test credentials or demo configuration for a real household.

Source CI checks never deploy a household. Installations choose a published version and exact commit; updates are manual through a small separate installation repository or a local checkout. See [versioned updates](docs/UPDATES.md) and the [installation template](installation-template/README.md). No database migrations are applied automatically.

## Development preview

Use Node 24 or newer:

```sh
npm ci --include=dev --include=optional
npm run dev
```

Open the loopback URL printed by Vite. This is a frontend preview, **not an authenticated shared household**; do not enter real financial data into a preview. For a real installation, follow the hosting instructions above.

To verify the source:

```sh
npm run check
npx playwright install --with-deps chromium
npm run test:browser
```

Checks cover domain behavior, types, builds, Worker authentication/storage against disposable local D1, and a Worker dry run. Browser regressions use synthetic accounts and intercepted requests at phone and desktop sizes. Chromium sandboxing stays enabled; `BROWSER_EXECUTABLE` optionally selects an installed sandbox-capable Chromium. Test screenshots belong in ignored `test-results/`; reviewed public examples using fictional data live in `docs/screenshots/`.

## Feature details

### Transaction search

Transactions includes an always-visible search beneath its title. Search payee, note, item name, date/month or amount across recorded budget months; clearing the search restores the selected month. Results remain newest first and closed months stay read-only. Entry metadata shows the date and optional note without repeating the item name. Imported source snapshots remain available separately through History.

### Account balances

Settings → Account balances shows the current budget month’s Savings and Future Expenses bank-account groups, expected account totals and the amount reserved for each line item. Between budgets it shows the latest closed month. Totals include carried balances plus planned contributions, less recorded spending and plus refunds; they are not reconciled or connected bank balances. Unassigned items stay separate, and zero/negative balances remain visible. This read-only page preserves existing Settings access, refresh and browser Back/Forward behavior.


### Monthly closeout

Closeout shows unspent monthly allocations, not a claim that the budget is unallocated or that a bank has extra cash. See calculation reveals received/planned income, reserved contributions and the items behind the difference. For each overspent carryover item, explicitly choose a savings fund to cover it or carry the negative balance into the next month. Savings coverage moves reserved balances only; no expense, income or bank transfer is invented. Sources cannot be overdrawn, including when covering several items. Closing requires review; the next month retains its blank/prior-plan choice. Reopening the latest closed month reverses closeout transfers and final allocations without changing transactions.

### Searchable transaction items

Transaction entry uses a searchable budget-item field. Search words across item name, category and group, then choose a result using touch, mouse or arrow keys and Enter. Contextual shortcuts still preselect their item; focus and type to search for another. Payment-remainder destinations use the same picker. Unmatched text cannot be saved as an item.

### In-app dropdowns

Dropdowns use the same in-app styling across forms. Short lists stay simple touch/keyboard choices; lists with more than six choices add word search. Timezones and transaction items always support search. Choose a result explicitly; Escape restores the selected value, and unresolved searches cannot be submitted.

## Project documentation

- [Project scope](docs/PLAN.md)
- [Contributing](CONTRIBUTING.md)
- [Resource use and efficiency](docs/EFFICIENCY.md)
- [Privacy and data handling](docs/PRIVACY.md)
- [Security reporting](SECURITY.md)
- [Releases](docs/RELEASING.md) and [changelog](CHANGELOG.md)
- [Publication checklist](docs/OPEN-SOURCE.md)
- [Third-party notices](docs/third-party/README.md)

## License

Household Budget is licensed under the [MIT License](LICENSE). Third-party components and artwork retain their own licenses; see [third-party notices](docs/third-party/README.md).
