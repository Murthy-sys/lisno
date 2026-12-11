# Client awarded payment summary: task plan

Status: specification and task plan approved; Mode A selected. Implementation and integrated verification complete.

Source: [approved specification](../specs/2026-12-11-client-awarded-payment-summary-design.md).

## 1. Trace and settle the summary contract
Owner: primary. Capture dirty paths and per-target diffs before writers. Trace `backend/src/services/pmc-client-payments/client-scope.ts`, `pmc-client-payments.service.ts`, source/readiness helpers, approved award revisions and schedule records. Confirm approved vendor total tax basis and complete receipt attribution by stable order/revision IDs.

Define integer-paise awarded, confirmed paid, pending acknowledgement and balance values, nullable next payable date and explicit unavailable/fully-paid states. A direct-receipt request currently assigns its due date from `paidOn`; do not mistake a historical receipt date for the next schedule deadline. Use outstanding valid scheduled obligations, never infer a future date. Preserve client ownership and exclude non-PMC procurement costs.

Acceptance: specification requirements 1–4, 6, 8; document any source limitations before implementing.

## 2. Implement backend order summary and regression coverage
Owner: backend slice. Depends on task 1. Own backend PMC payment service/helpers, `backend/src/contracts/pmc-client-payments.ts`, `backend/src/openapi/pmc-client-payments.ts`, and affected backend tests. Extend existing authorized order projection with complete summary data independent of request pagination. Reuse existing source and receipt rules; do not alter stored approvals or payment mutations.

Test unequal orders/projects, settled advance with outstanding order balance, pending acknowledgement, rejected requests, revision attribution, shared-line orders, pagination, missing source and overdue/future/unscheduled/fully-paid dates. Test ownership isolation and contract inventory consistency.

Acceptance: financial and lineage criteria in approved spec. No migration or data repair.

## 3. Render compact client work-order summary
Owner: frontend slice. Depends on task 1 contract; may run in parallel with task 2 after contract is fixed. Own `frontend/src/features/pmc-payments/pmcPaymentTypes.ts`, `frontend/src/features/client/ClientPaymentPanels.tsx`, its tests and narrowly scoped existing styles if needed.

Render Approved awarded amount, Paid amount, Pending balance and Next payable date once per order. Preserve milestone receipt details and label their remaining amount Milestone balance. Keep awaiting acknowledgement distinct. Remove opaque revision ID from primary presentation, preserving internal identity and useful accessible labels. Handle loading, missing values, errors, access loss and refreshed state without manufacturing financial values. Preserve draft guards and payment actions.

Acceptance: spec requirements 1, 5–8 and responsive/interaction criteria.

## 4. Integrate and review
Owner: primary; in Mode A use independent integrity reviewer after writers finish. Reconcile contract, source lineage, refresh behavior, complete-order totals and client authorization. Review exact diff against captured baseline and resolve confirmed regressions. No simultaneous overlapping writers. In Mode B perform all work and review inline.

## 5. Verify and report
Owner: verification runner in Mode A after integration/review; primary in Mode B.

Focused checks:

```sh
cd backend
npm test -- tests/pmc-client-payments.replica-set.test.ts tests/pmc-client-panels-openapi.test.ts tests/pmc-payment-allocation.test.ts tests/pmc-execution-payment-gate.test.ts
npm run typecheck
npm run build
```

```sh
cd frontend
npm test -- src/features/client/ClientPaymentPanels.test.tsx src/features/pmc-payments/PmcPaymentsPanel.test.tsx
npm run typecheck
npm run build
```

Use isolated replica-set MongoDB where required, never application data. Add focused tests for newly extracted summary helpers if justified. Run rendered desktop/mobile interaction checks including multiple orders, settled advance, missing date, receipts and responsive labels. Read-only inspect supplied project when local authentication/tooling permits; do not submit real payment actions. Run `git diff --check` and `git status --short`. No lint script exists.

Report exact checks/results, changed files, any unrun checks, source limitations and temporary artifact paths. Do not claim database values verified from fixtures alone. No commit, deployment, migration, seed or live data mutation is included.

## Execution boundaries
Keep one parent task in progress. Only tasks 2 and 3 may proceed concurrently after task 1 contract settles, with explicit non-overlapping ownership. Mode A begins only after selection; Mode B remains inline. Rollback is limited to this change's edits, preserving prior work. Material changes to approved scope require updating the affected document at its gate.

## Execution record

- Baseline captured under `/tmp/lisno-client-summary-baseline/`; production targets initially clean. Only the two task documents were untracked.
- Contract settled: order `paymentSummary` carries nullable awardedAmountPaise, paidPaise, pendingAcknowledgementPaise, balancePaise, nextPayableDate; status available/unavailable and nextPayableStatus scheduled/not_scheduled/fully_paid/unavailable.
- Issued milestone allocation has no date field. Next date comes from approved outstanding non-client-created requests with additional payment due; direct-receipt paidOn-derived dates are excluded. Unrequested future milestones remain Not scheduled.
- Backend owns source projection, contracts/OpenAPI and regression tests. Frontend owns corresponding types, rendering and tests. Both preserve order/revision identity and existing payment mutations.

## Final results

- Backend focused command above: 43 tests across 4 suites passed, including isolated Mongo replica tests. Frontend focused command above: 29 tests across 2 suites passed. Total 72 passed, no failures.
- Backend and frontend typecheck/build commands above passed. Frontend retains large-chunk advisory (main JS 4,399.12 kB). `git diff --check` passed; expected changed paths only.
- Independent integrity review found no confirmed defects. Browser fixture checks passed 15 assertions at 1366px/390px with no page errors or overflow; mobile screenshot inspected. QA-only services stopped.
- Added backend `client-order-summary.ts`; updated client-scope projection, PMC contracts/OpenAPI and two backend tests. Updated frontend ClientPaymentPanels, its CSS/tests, and PMC types.
- Logs `/tmp/client-summary-final-*.log`; browser artifacts `/tmp/lisno-client-summary-qa/`. Ignored build outputs: workspace dist directories and TypeScript incremental artifacts.
- Full repository/OCR suites, production-scale performance and live user-project database verification were not run. No lint script exists. No migration, seed, install, deployment, commit or live payment action performed.
- All approved acceptance areas covered by focused lifecycle, lineage, pagination, unequal-order, authorization, date-state and rendered tests. Existing pending acknowledgement is distinct from confirmed payment; unscheduled future milestones show Not scheduled.
