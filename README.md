# Household Budget

A self-hosted, manual zero-based budget for one household. Built with React, TypeScript, a Cloudflare Worker and D1. No bank connections, public signup or hosted multi-tenancy.

## Features

- Separate username/password accounts with one admin and household members.
- Shared budget saves, conflict detection, retry recovery and JSON export.
- Planned, Spent and Remaining views; contextual transactions and inline plan adjustments with a signed budget-balancing shortcut.
- Savings goals, a separate Investing bucket, carryover spending, Future Expenses and monthly closeout.
- Versioned recovery points and read-only historical imports.
- Responsive phone/desktop layout, themes and installable app metadata.

Each installation owns its database, configuration and credentials. Browser previews use synthetic data and do not provide shared saving or authentication. The authenticated application requires an explicitly configured Worker and D1 database. No offline synchronization is provided.

## Development

Use Node 24 or newer:

```sh
npm ci --include=dev --include=optional
npm run dev
```

Open the loopback URL printed by Vite. To verify the application:

```sh
npm run check
npx playwright install --with-deps chromium
npm run test:browser
```

Checks cover domain behavior, types, builds, Worker authentication/storage against disposable local D1, and a Worker dry run. Browser regressions use synthetic accounts and intercepted requests at phone and desktop sizes. Chromium sandboxing stays enabled; `BROWSER_EXECUTABLE` optionally selects an installed sandbox-capable Chromium. Screenshots belong in ignored `test-results/`.

## Install and maintain

Follow [deployment](docs/DEPLOYMENT.md), [account setup and recovery](docs/AUTH.md), and [shared storage](docs/SHARED-BUDGET.md). Copy the installation example to the ignored configuration filename and supply your own account settings. Never use test credentials or demo configuration for a household installation.

This repository is the single application source. CI checks require no deployment credentials and never deploy a household. Installations choose a published version and exact commit; updates are manual, using a small separate installation repository or a local checkout. See [versioned updates](docs/UPDATES.md) and the [installation template](installation-template/README.md). No database migrations are applied automatically.

## Project documentation

- [Project scope](docs/PLAN.md)
- [Contributing](CONTRIBUTING.md)
- [Security reporting](SECURITY.md)
- [Releases](docs/RELEASING.md) and [changelog](CHANGELOG.md)
- [Publication checklist](docs/OPEN-SOURCE.md)
- [Third-party notices](docs/third-party/README.md)

## License

Household Budget is licensed under the [MIT License](LICENSE). Third-party components and artwork retain their own licenses; see [third-party notices](docs/third-party/README.md).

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
