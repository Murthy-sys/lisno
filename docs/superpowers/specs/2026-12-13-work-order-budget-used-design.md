we hav # Work orders and Budget Used

## Goal and scope

Make finalized non-PMC vendor assignments reduce remaining usable budget consistently in Finance Project Budgets, Finance project Overview and Super Admin Financial overview. Limit changes to expense and commitment reporting, related refreshes and tests. Preserve approvals, payment processing, assignment workflows, ledger writes, permissions, filters, margins and unrelated dashboard content.

## Evidence

The screenshots show an unavailable portfolio total, a project with ₹6,88,000 usable and zero used, and a ₹0 selected-period expense chart. They do not establish an assigned amount or identify which project failed reconciliation.

- backend/src/domain/project-finance-commitments.ts checks approved order revisions and linked costs. Unresolved sources can suppress portfolio usage. The order query in project-finance.service.ts does not include VendorWorkAssignment.
- VendorWorkAssignment identifies a revision and line. Its statuses include ready, in_progress, client_approved and superseded. The purchase order basket monitor reads non-superseded assignments for the approved revision.
- recordedPortfolioSummary in project-finance.service.ts removes commitmentBudget. The dashboard expense series measures recorded costs. An unpaid assignment alone produces no chart activity.

## Interpretation and accounting rules

Assume assignment completion means an issued work order has a saved current vendor assignment, including one awaiting vendor access. Count from assignment through client approval. Waiting for client approval would leave already committed funds available during execution. Confirm this interpretation at spec approval. No other open decisions.

1. Read authorized projects in batches. Match project, vendor, order, approved issued revision and line by stable IDs. Use verified immutable net amounts in integer paise. Count each assigned line once, excluding drafts, cancelled orders, superseded assignments and client-funded PMC work. For partial assignments use only proven assigned amounts. Preserve independent existing commitments. Replace any overlapping order commitment for the same scope. Never multiply an order total by its assignment count.
2. Budget used equals recorded project costs including ledger overheads once, plus outstanding commitments. For each assigned scope outstanding equals the positive balance of assigned net value less verified linked net coverage. Preserve existing payment, tax, reversal and duplicate rules. An advance moves covered value into recorded spending. Unpaid work creates no payment or ledger entry. Preserve approved GST-exclusive budget and reserve. Remaining usable equals usable budget less used, including negative balances.
3. Diagnose mismatches in actual issued order shapes and dashboard project selection with sanitized fixtures. When a source cannot be verified, identify the affected project and safe reason within authorized views. Show verified subtotal and excluded count for mixed portfolios, with matching remaining subtotal for the same projects. Never imply complete coverage, substitute zero for unknowns or subtract partial usage from the entire portfolio. Show unavailable when none reconcile. Preserve independently verified recorded costs.

## API and presentation

Populate the existing Budget Used card, table column and project summary row with the same verified used amount. Deduct that amount once from the project's original usable allocation and display the reduced balance in Remaining usable budget. Keep the original Usable budget visible as the baseline for percentages. Do not add a duplicate usage card. Aggregate the same project values for Finance and Super Admin.

Use one backend calculation for detail, filtered list rows, full matching totals and all authorized Super Admin projects. Carry usage, outstanding, remaining and coverage explicitly through typed responses and API documentation. Keep existing recorded expense fields compatible. Show cumulative Budget used and Remaining usable budget alongside the separate selected-period recorded expense chart. Keep percentages, summaries and accessible values consistent. Refresh affected reads after assignment, cancellation and payment changes. Preserve existing access checks and avoid exposing vendor details in aggregate responses.

## Acceptance and risk checks

- With ₹6,88,000 usable and a hypothetical ₹1,00,000 assigned, show ₹1,00,000 used and ₹5,88,000 remaining. A tax-free ₹20,000 advance yields ₹20,000 recorded and ₹80,000 outstanding with unchanged usage. Verify full payment, reversal, GST, overheads and overspend.
- Test multiple lines, partial assignments, duplicated evidence, revised and cancelled orders, PMC exclusion, completed work and genuine zero use. Verify distinct project and vendor identities cannot cross-match.
- Reconcile two unequal projects across all three rendered views, filters, pagination and period changes. Add a third malformed project and verify explicit partial coverage. Test missing data, authorization and refresh behavior. Run focused backend integration and frontend interaction tests, typechecks and builds.
- Main risks are duplicate commitments and hidden historical gaps. Use read-only projections with reconciliation reasons. Roll back by reverting the reporting changes. No migration, backfill or production mutation.
