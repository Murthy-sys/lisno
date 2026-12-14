# Super Admin financial overview and project overruns

## Goal and evidence

Show how much budget is committed over time, what has been paid to vendors, and which projects have exceeded their budgets. Limit changes to Super Admin Financial overview and its supporting read models.

DashboardOverview.tsx renders recordedExpenseDataset separately from the current usage summary. The screenshot shows ₹5,75,178 outstanding and no recorded expenses during the period. A payments-only graph can legitimately stay flat. In project-finance-commitments.ts a negative availableBudgetPaise indicates an overrun, but the aggregate overBudgetProjectCount becomes null if any project is unresolved. The recorded-cost count in project-finance.service.ts answers a different question. A positive portfolio balance can conceal individual overruns.

## Definitions and assumptions for approval

Interpret “overhead projects” as projects exceeding budget. Keep posted overhead expenses as a separate breakdown included once in recorded costs. Use the existing usable budget after the reserve as the first threshold. Also flag projects exceeding the full approved GST-exclusive amount so the user can distinguish use of reserved margin from exceeding the entire project budget. Show when recorded costs alone have exceeded either threshold.

For each verified project use the existing backend calculation in integer paise. Budget used equals recorded costs including overheads plus outstanding eligible commitments. Exclude direct client PMC assignments and deduplicate covered payments. Remaining equals usable budget less used. Overrun equals max(used minus usable budget, 0). Full-budget excess equals max(used minus approved net budget, 0). Sum positive overruns per project. Never offset one project's excess with another's surplus or add the two overlapping excess measures together.

## Dashboard behavior and API

- Replace the expense-only graph here with Budget usage over time. Plot cumulative Budget used and Actual vendor payments on a shared rupee axis. Retain existing recorded expense totals and period comparisons separately. Show opening balances, clear legend, exact accessible daily values and the UTC date range. Actual payments include verified non-PMC advances and subsequent payments net of reversals. Exclude unpaid commitments from that series.
- Use existing 7, 30 and 90 day windows. Reconstruct each day from dated, verified issued assignments, revisions, cancellations, ledger postings, payments and reversals. Carry in earlier activity. Use the same scope and effective dates as Finance. Never spread today's balance over earlier dates. Mark unknown history as gaps with an explanation and retain verified current totals. Label partial coverage and distinguish cumulative closing values from period changes.
- Under the chart show current Projects over budget, total excess over usable budget and the count exceeding full approved budget. Provide an expandable list sorted by largest overrun, then stable project ID. Include project identity, approved net, usable, used, recorded costs, overheads, overrun and full-budget excess. Label commitment-driven and already incurred overruns clearly. Offer authorized project detail navigation. Preserve readable mobile layout and keyboard access.
- Add typed read-only dashboard fields for series, coverage, overrun summary and bounded project results. Use backend aggregation over the entire authorized set before pagination. Preserve existing contracts, authorization, filters and data-quality warnings. Join by stable IDs. Include verified count and excluded count. Display unavailable if no project can be verified. A verified zero is valid. Keep source failures isolated.
- No changes to payment posting, procurement, approvals, ledger, margin, Finance screens or unrelated dashboard modules. No write migration or backfill. Rollback removes the additive projections and dashboard presentation.

## Acceptance and risks

1. With ₹1,00,000 approved, ₹80,000 usable, ₹85,000 assigned and ₹5,000 posted overhead, show ₹90,000 used and ₹10,000 over usable. A covered ₹20,000 tax-free advance raises vendor payments without raising usage. With another ₹15,000 independent cost show ₹25,000 over usable and ₹5,000 above full budget.
2. Add an unequal project with surplus and a third unresolved project. The first project's excess remains visible, with verified coverage of two out of three. Check exact thresholds, zero usable budget, missing history, duplicate assignments, cancellations, reversals, PMC exclusions and denied access.
3. Reconcile the latest chart value with the verified summary for identical coverage. Verify carry-in, UTC boundaries, partial data, empty states, accessible values, responsive rendering and drill-down using focused backend and frontend tests, typechecks and builds.
4. Main risks are false historical values, double counting, and hidden overruns. Verify source timestamps before constructing series and expose gaps explicitly. No open decision beyond confirmation of the threshold interpretation and dashboard scope above.
