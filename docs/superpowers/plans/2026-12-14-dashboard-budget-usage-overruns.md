# Super Admin budget usage and project overruns

[Approved specification](../specs/2026-12-14-dashboard-budget-usage-overruns-design.md)

## 1. Confirm reporting sources and contract

Primary owner records dirty paths and target diffs. Trace project-finance.service.ts, project-finance-commitments.ts, project-vendor-expenses.ts and super-admin-dashboard.ts from approved project scope to the dashboard. Confirm timestamps and stable identities for assignment issuance, replacement, cancellation, ledger costs, payment coverage and reversals. Document which dates can be reconstructed. Capture the existing dashboard and focused test baseline.

Define additive dashboard types in backend contracts, OpenAPI and superAdminDashboardApi.ts for daily UTC balances, dated coverage, unavailable reasons, current excess totals and bounded project results. Use existing Super Admin authorization and detail links. Keep money in integer paise. Preserve existing period comparisons, recorded expense fields and Finance behavior. Settle contracts before splitting work.

## 2. Calculate current overruns

Backend calculation owner extends the dashboard read model using existing verified Finance snapshots. Compute positive excess independently against usable budget and approved net for each project, with separate flags for recorded costs alone. Include overhead once. Aggregate each threshold across all eligible projects before pagination. Keep distinct excess measures separate. Sort affected projects by descending usable excess and stable ID. Return verified and excluded counts and distinguish zero from unavailable.

Acceptance criteria 1 and 2 require tests for exact thresholds, zero usable budget, incurred versus committed excess, unequal projects, surplus, missing data and restricted access. Verify ₹90,000 used against ₹80,000 usable yields ₹10,000 excess. An additional independent ₹15,000 yields ₹25,000 usable excess and ₹5,000 above ₹1,00,000 approved.

## 3. Reconstruct the two chart series

History owner builds a read-only projection and focused tests in separate dashboard history files. Batch source reads within authorized scope. Establish opening balances before each 7, 30 or 90 day window. Apply verified events by effective UTC date through the observation time. Reuse existing eligibility, payment relief and deduplication rules. Calculate cumulative usage and actual vendor payments separately. Represent unsupported balances as gaps with coverage and reasons. Never infer earlier values from today's total.

Acceptance criteria 1, 3 and 4 require a covered ₹20,000 advance to raise only payments, plus cases for carry-in, duplicate evidence, amendments, cancellations, reversals, direct-client PMC, missing dates and UTC boundaries. Reconcile closing usage with current verified totals on identical coverage.

## 4. Integrate the Super Admin dashboard

Primary owner connects steps 2 and 3 through the dashboard repository, preserving independent source failure handling and existing warnings. Test authorized and denied responses, bounded rows, full totals and partial coverage using Mongo replica-set fixtures.

Frontend owner updates DashboardOverview.tsx and dashboard chart components, datasets, scoped styles and tests. Render two labeled lines on one rupee axis, accessible daily values, date range, opening and closing balances and explicit gaps. Retain recorded expense totals and comparisons. Add current overrun counts and total usable excess below the graph with an expandable project breakdown, both thresholds, recorded costs, overheads, commitment versus incurred flags and authorized navigation. Verify keyboard operation, narrow and wide layouts, loading, empty, unavailable and partial states. No changes to Finance screens or unrelated modules.

## 5. Integrate and verify

After step 1 the two calculation owners and frontend owner may work independently on separate files against the agreed contract. Primary owner retains shared files and integration. Complete backend wiring after both calculations. In inline mode perform the slices sequentially. After all edits, review financial lineage, authorization and scope, then run verification on the integrated tree.

Run focused commitment, vendor expense and dashboard replica-set tests and frontend dashboard, Finance and accessibility regressions. Run npm run typecheck, npm test and npm run build in both workspaces. Compare failures with baseline. Verify rendered chart values, range changes and project drill-down at desktop and mobile widths. Check git diff --check and git status --short. Report exact results, unavailable history and any unverified behavior.

No payment, ledger, approval, procurement or margin writes. No migration, backfill or deployment. Rollback removes only the new reporting projections and dashboard presentation.
