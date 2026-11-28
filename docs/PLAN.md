# Project scope

## Application boundaries

One independently hosted household with separate username/password accounts. Manual zero-based planning, income and expense activity, exact integer minor units, stable identities and explicit monthly closeout. No bank connectivity, public signup, telemetry service or hosted multi-tenancy.

## Implemented capabilities

Responsive Budget, Transactions, History and role-aware Settings/Profile navigation; inline plan adjustments; Favorites; contextual item details; Single payment confirmation with editable date/amount and optional remainder allocation; Savings and Future Expenses; account labels without bank connectivity; currency/timezone preferences; category organization; shared saves with conflict/retry handling; JSON exports and retained recovery points; read-only historical snapshots.

Authentication uses Better Auth with admin-managed members, protected first-install setup, mandatory member password replacement and private terminal recovery. See AUTH.md and SHARED-BUDGET.md for the technical contract.

## Design and correctness

Use a compact green header, accessible touch controls, keyboard focus, light/dark themes and responsive phone/desktop details. Preserve the bundled Material Symbols artwork and attribution. UI updates require rendered review.

Carryover is not new monthly income. Favorites never duplicate allocations. Closed months preserve historical labels, classifications and amounts. Reclassification preserves stable identities and history. Code rollback must retain readers for all saved document fields; never rewind account or budget records merely to run older code.

## Release readiness

See OPEN-SOURCE.md for publication gates and RELEASING.md for versioning. Installation and provider-level disaster recovery in a separate account still require rehearsal. Keep all test data synthetic and all installation receipts outside the repository.


## Simplified allocation

History uses the same allocation heading/toggle and pie/legend as Budget, initially collapsed on every width. No duplicate heading, explanatory footer, savings-rate footer or extra planned totals. Show each non-income major bucket separately, including Future Expenses; preserve monthly amounts, classification snapshots, recorded History totals and Open budget.

## Investing bucket

Investing is a separate major bucket with its own monthly allocation slice, independent of Savings. Add items or move existing items explicitly through Budget organization; no automatic reclassification or amount changes. Existing monthly/carryover item behavior applies; no portfolio valuation, returns or bank connectivity. Existing bucket colors remain stable. No database migration is required. After Investing is saved, retain a compatible frontend and Worker reader on rollback; older strict readers reject this bucket.


## Month-scoped item deletion

Edit Item has a bottom Delete item action with confirmation. Delete is allowed only in the open month, with no transactions (including net-zero expense/refund pairs or incoming payment remainders), no unresolved carried-in money and no later activity/carryover corrections. It removes that item’s current/future plans and notes and records `deletedFromMonth`; stable identity, prior transactions, prior amounts and closed-month snapshots remain. Deleted items are excluded from Favorites, organization, pickers, allocation, closeout and later plan copying. Adding the same name later creates a new identity. Save failures keep the existing retry/recovery behavior. No database migration is needed. After deletion data is saved, retain compatible frontend/Worker readers or fix forward; older strict readers reject the new field. Never rewind budget/auth data to roll code back.


## Yearly history

History offers Monthly / Yearly views. Monthly cards have year markers. Each year combines included months’ recorded income and net outgoings (refunds reduce outgoings), and their planned allocation by major bucket. Imported snapshots use their budget month, not the original activity date; closed classifications remain frozen. Include each month once, label the month count and partial years, and never count carried balances as new annual income or allocation. Annual Unallocated/Over budget is the net combined plan difference. This is a read-only projection with no data/schema change or migration.


## Sticky desktop allocation and phone scrolling summary

Keep the full desktop allocation card expanded and sticky in the right column during scrolling and search; never minimize it. Keep item details independently scrollable below it. On phones, preserve the slim read-only strip after the card scrolls away or while search is open. Whole-month allocation values update during plan edits. History disclosure behavior is unchanged.


## Static month header and budget search

The Budget header shows a non-interactive month label, the Material Symbols calendar_add_on action on the left and search action on the right. Calendar creation targets the existing next consecutive month and retains closeout/review and previous-template/blank-plan guards. Use History to open saved and imported months; the Budget footer returns to the open (or latest closed) native month.

Search is absent when closed. On desktop the existing search button expands rightward into a field on the same month row, reusing one search icon and adding no header height. On phones it slides into its own row below the stationary Planned/Spent/Remaining controls. It focuses within the activating gesture, and filters existing Budget rows in place by case-insensitive words across item name, group and major category. Hide empty groups/categories and omit Favorites entirely for nonempty searches, so each match appears only in its actual bucket; keep whole-month allocation and section/account totals unchanged. Clear restores all rows and retains input focus; Escape or the search toggle clears and closes. Reset on destination/month change, preserve the query when returning from item details, support imported read-only budgets, and respect reduced motion. Suppress the search input’s focus outline/shadow while retaining keyboard focus visibility on header buttons. Keep the field compact with balanced green spacing around it. On phones while search is open, replace the full allocation card with the same slim read-only strip used during scrolling; retain full-month values and restore ordinary card/scroll behavior after closing search. Clear restores Favorites once the query is empty. No suggestions dropdown, data/API/schema changes or migrations.


## Stable desktop Budget columns

Center the month and amount switch across the page, independently of the Budget columns. Keep desktop search expanding rightward from its existing icon, with a responsive field width to remain inside the viewport. Keep both desktop column widths unchanged during search, scrolling and item-detail open/close. The full allocation card stays expanded and sticky in the right sidebar on desktop; the compact strip remains phone-only. Desktop search expands to the right of its existing icon. Preserve full-month totals, independently scrollable desktop item details and existing mobile behavior. No data, API, authentication or schema changes.


## Money-oriented item progress

Green means money present: spending uses remaining / starting allowance, including carried-in money for carryover spending; savings goals use available / full target; income uses received / plan. Apply the same metric to Budget, Favorites, details and imported history, independently of Planned/Spent/Remaining amount labels. Spending details say remaining of allowance. Unspent spending starts100%, exhausted/negative spending is0%, and visual fill is clamped without altering balances. Targetless funds stay empty; over-plan income stays green. No stored data, classifications, schema or activity changes.


## Desktop detail simplification

Desktop inline item details omit the separate month/year toolbar and floating add button. Put Close in the sticky item identity header; retain the current month in the main Budget header and use the shared footer + for a transaction preselected to the open item, returning after save/cancel. Highlight the selected item’s Budget and Favorites rows with a restrained theme-aware tint, left marker, heavier name and accessible current-item state; update selection on replace/reload/history and remove it on Close. Preserve column widths, full sticky allocation, independent detail scrolling and all existing phone markup, layout and navigation. No data, schema, auth or migration changes.


## Signed money colors

Show negative amounts in red in History, item activity, imported activity and Transactions; preserve positive/zero amounts in the normal theme color (white in dark mode, dark text in light mode). History outgoing totals display the negative cash-flow sign in monthly, yearly and imported summaries; a net refund surplus is positive/neutral. Keep signed amounts, labels, calculations and underlying records intact. Overdrawn detail-header balances use a visible red tint instead of near-white. No data/schema/migration changes.


## Closeout deficit choices

Use a compact decision-first closeout with collapsed calculation details. Unspent ordinary monthly plans are distinct from unallocated income; show their source items. Each negative carryover balance requires an explicit savings-fund coverage or negative-rollover choice. Coverage records conserved reserve transfers in the closure, not transactions or income, checks cumulative source availability and leaves the original starting-plan template intact. Latest-close reopening removes transfers and restores the starting plan. No D1 migration is needed. Once new deficitChoices/reserveTransfers closure fields are saved, retain a compatible frontend and Worker or fix forward; older strict readers reject them. Do not rewind household/authentication data to roll code back.


## Unspent contributions during closeout

Show Unspent first and Overspent below in the existing transaction-style dialog. List positive unused ordinary allocations separately from unallocated income; ordinary monthly overspending already reduces the available unspent pool and must not be deducted twice. Let the user enter an exact amount of available unspent money for each carried deficit, combining partial contributions with explicit savings coverage or negative rollover for the remainder. Save the unused remainder to a savings item, displaying its existing account assignment. These are budget allocations, not bank transfers. Existing positive carryover remains reserved.

Record optional `unspentAllocations` in the closure and recompute plans and residual transfers server-side. Reject stale destinations, invalid amounts, over-coverage and oversubscription across items. Preserve recorded transactions and the pre-close plan template; reload/retry must not duplicate contributions, and latest-close reopening removes them. No D1 migration; saved contributions require compatible frontend and Worker readers, or a fix forward. Never close a real month for QA.


## Inline plan balancing

Use compact Set / − / + controls and a signed green/red remaining-allocation quick fill. Calculate against all selected-month planned income and allocations, not received income or carried reserves; reverse the sign for income items. Preview before Enter/blur save and retain Escape cancel. Disable balanced, negative-plan or oversized adjustments; never silently clamp or change recorded transactions.


## Versioned independent installations

Version 1.0.0 establishes one application source and manual installation updates pinned to published tags and exact commits. See UPDATES.md. Source CI never deploys a household; installation workflows preserve existing resources and refuse pending migrations. No in-app updater or email add-on is included in this release.
