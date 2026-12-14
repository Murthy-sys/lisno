# Work-order budget usage implementation plan

[Approved specification](../specs/2026-12-13-work-order-budget-used-design.md)

Scope is limited to spending calculations, their presentation and refresh. Preserve existing vendor payment work, workflows, permissions, approval records, GST and margin rules. No data writes, migrations or deployment.

## 1. Establish evidence and contracts

Primary owner captures current status and per-target diffs before edits. Trace issued revision lines, VendorWorkAssignment, payment coverage, portfolio eligibility and dashboard exclusions. Reproduce zero usage and reconciliation failures with sanitized fixtures. Agree on additive typed fields for used, outstanding, remaining, coverage counts and safe reasons, preserving recorded expense fields. Confirm how missing and partial totals are represented before parallel work.

## 2. Calculate project usage

Backend domain owner owns project-finance-commitments.ts and its unit tests. Match current non-PMC assignments to issued approved lines by project, vendor, order, revision and line. Count finalized assignments including awaiting access. Deduplicate overlapping approvals and preserve independent commitments. Exclude drafts, cancellations and superseded assignments. Use integer paise and existing verified net payment coverage. Add recorded costs including ledger overheads once to unpaid commitments. Subtract usage once from original usable budget. Preserve negative balances.

Test ₹6,88,000 usable and ₹1,00,000 assigned yielding ₹5,88,000 remaining. After a tax-free ₹20,000 advance expect ₹20,000 recorded, ₹80,000 outstanding and unchanged usage. Cover full payment, reversal, GST, overheads, overspend, partial lines, duplicate evidence, completed work, PMC exclusion and identity mismatches.

## 3. Connect the reports

Backend reporting owner owns project-finance.service.ts, super-admin-dashboard.ts repository and integration tests. Batch authorized assignment and revision reads. Apply step 2 to detail, rows, filtered totals before pagination and cumulative dashboard totals. Keep the selected-period series independent. Verify two unequal projects reconcile, then add an unresolved third project. Show verified used and remaining subtotals over identical coverage with exclusion count. Test zero, no verified projects, missing history and authorization. Primary owner maintains shared API types and OpenAPI documentation.

## 4. Populate existing displays

Finance UI owner owns ProjectBudgetOverview, SuperAdminProjectBudgets, projectCommitmentBudget and related tests. Reuse Budget Used fields and show reduced Remaining usable budget, original allocation and consistent percentages. Dashboard UI owner owns DashboardOverview and its tests. Show cumulative usage and remaining alongside the period expense chart. Both use backend values and distinguish partial, unavailable and verified zero. Primary owner checks existing query invalidation after assignment, cancellation and payment changes and adjusts only affected finance reads if necessary.

## Dependencies and verification

After step 1, domain tests, reporting fixtures and both UI slices can proceed independently against the agreed contract. Reporting integration depends on step 2. Primary owner integrates all slices before final review. In inline mode execute sequentially.

Run focused backend commitment, finance Mongo replica-set, payment and dashboard tests and frontend budget, overview, dashboard and refresh tests. Verify rendered accessible values across all three views, including project filters, pagination, date changes and refresh. Check for duplicate deductions and unauthorized data. Run typecheck, tests and build in backend and frontend, compare failures with baseline, then run git diff --check and git status --short. Report exact results and remaining gaps. Rollback requires only reverting scoped reporting changes.
