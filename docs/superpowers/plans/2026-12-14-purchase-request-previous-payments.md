# Minimal purchase-request payment panel implementation plan

Date: 2026-12-14
Status: Implemented and verified (Mode A)
Approved specification: [Minimal non-PMC payment panel](../specs/2026-12-14-purchase-request-previous-payments-design.md)

## Outcome

Show requested amount, previous payments table only when records exist, current milestone percentage, and payment fields with Submit payment. Preserve the existing non-PMC payment operations and PMC behavior.

## 1. Capture baseline and settle component boundaries

Owner: primary. Before source changes, capture dirty paths and relevant tracked/untracked contents; preserve prior work. Trace the selected request, its saved percentage, order history filters, payment availability and query invalidation.

Check that genuinely unknown opening history has an accessible existing authorized reconciliation path outside this panel. Do not replace unknown balances with zero or leave hidden opening-form validation. Confirm minimal legacy payment-destination fields needed for explicit current-bank review.

Acceptance: specification AC3–5 and AC7; exact data sources and affected components identified. No new accounting policy or migration.

## 2. Simplify the payment panel and form

Owner: frontend implementer; exclusive ownership of `PurchaseRequestReviewPanel.tsx`, `AdminApproveRecordPayment.tsx`, `PurchaseRequestFinancialFields.tsx`, relevant request-panel styles and their focused tests.

- Replace full facts/snapshot/terms/preparation/schedule content with one requested amount and the current milestone percentage.
- Remove previous-payment entry controls and their hook state, validation, upload/busy handling and payload generation from this form. Keep a concise visible blocker for genuinely unknown opening history, with the existing authorized reconciliation destination identified in task 1.
- Keep server-side snapshot matching. For explicit legacy review, show only necessary payment-destination details and confirmation, bound to the current digest.
- Keep payment mode, transaction number, date/time, current receipt and required reason; show conditional financial fields only when required. Avoid repeating the same amount. Clearly label a different backend-authorized net amount.
- Use Submit payment for combined and record-only modes; preserve existing endpoints, exact amounts, actual audit action, permissions, stale-data protection, receipt retry, idempotency and unsaved-change handling.
- Keep approve-only/return/reject as a compact selector within payment fields. Show refresh/review controls only when stale or failed; concise success status, no duplicated payment summary.

Acceptance: AC1, AC3–5 and AC7. Verify both Admin/Finance and pending/already-approved states; removing content must not bypass backend safeguards.

## 3. Add compact read-only previous-payments table

Owner: history implementer; exclusive ownership of a focused history presentation component/test and its scoped stylesheet. Reuse history API/query/evidence utilities. Primary owns integration call sites if task 2 is concurrent; agree props before writers start. Avoid simultaneous edits to `PaymentsPanel.tsx`.

- Fetch on request open independently of selected-request paid amount, scoped to project/order and authorized audience.
- Render date, milestone, amount, mode, reference, receipt and available status; preserve accurate opening/reversal semantics.
- Hide the whole section when a successful query has no records. Provide compact loading/error/retry and pagination states; never convert an error into an empty list.
- Make the table responsive and keyboard-accessible. Reuse authenticated receipt access and refresh after payment/reversal without duplicate history sections.

Acceptance: AC2, AC5–7; asymmetric order/project fixtures prove isolation. Preserve existing full-history views outside this panel.

## 4. Integrate and review

Owner: primary. Tasks 2 and 3 may run in parallel only after task 1 and frozen component props. Mode A uses independent writers with the ownership boundaries above; Mode B implements sequentially inline. Keep one parent task in progress.

Review the integrated panel against the four requested content areas. Trace removed form validation and backend blockers. If a minimal backend availability-message/contract refinement is necessary, assign it separately with exclusive backend ownership, keeping financial rules unchanged. Any material accounting-policy change requires an updated specification first.

Mode A uses an integrity reviewer after writers finish; Mode B performs equivalent review inline. Resolve findings before final verification.

## 5. Verify and hand off

Owner: primary; Mode A uses verification_runner after review fixes.

Run focused frontend tests for AdminApproveRecordPayment, PurchaseRequestList, PurchaseRequestPreparationPanel, MilestonePaymentRequests, Finance ProcurementPaymentControls, lifecycle paymentPanels and the new history component. Update obsolete layout assertions while preserving substantive permission, scope, financial and retry checks.

Run `npm run typecheck` and `npm run build` in frontend. If backend contracts or readiness handling change, run backend typecheck/build and affected request/payment replica-set tests. Do not broaden into unrelated suites without a new risk or failure.

Synthetic browser checks: desktop 60% panel and full-width mobile; prior records versus none; exact requested amount/percentage; both payment modes; receipt upload, enabled submission and retry; stale/unknown-history messages; keyboard focus and no unwanted sections. Do not record a live payment.

Run `git diff --check` and capture final `git status --short`. Report exact results and any baseline failures separately. There is no lint script. Remove owned temporary browser artifacts and stop owned processes; preserve other work and existing build outputs.

Acceptance: all specification criteria, with no PMC changes, dependencies, migrations/backfills, live data mutations, commits, pushes or deployment.

## Gate

This file is the task plan only. After plan approval, obtain execution choice A or B before implementing.

## Execution record

Approved specification and task plan; user selected Mode A. Baseline saved at /tmp/lisno-minimal-panel-initial-status.txt, /tmp/lisno-minimal-panel-initial.diff and /tmp/lisno-minimal-panel-untracked/.

Ownership: minimal_form owns request panel/form/financial fields and related tests/styles; minimal_history owns new PurchaseRequestPreviousPayments component/test/style; minimal_reconcile owns PaymentsPanel.tsx and lifecycle/paymentPanels.test.tsx. Primary owns docs and synthetic QA harness. History component props are projectId/orderId/vendorId/actorId/audience. No backend/API change is planned.

Investigation found the existing standalone reconciliation control suppressed for direct-policy orders. Restore that existing control only for unknown history in authorized Admin/Finance order details, outside the minimal request panel. The scoped destination is /finance/projects/:projectId?paymentOrder=:orderId#vendor-payments. Existing backend allowedActions and current data checks remain authoritative; no automatic balances or new workflow.

## Integrated review and browser evidence

Implementation slices complete. Independent integrity reviewer found no unresolved defects in removed opening-entry state, explicit unknown-history navigation, role-scoped reconciliation, source/bank digest checks, exact payment amounts, CAS/idempotency, receipt access, history scope or PMC preservation. No backend changes.

Synthetic browser checks on real components:
- Admin pending request: fixed ₹74,340, current Advance 20%, previous-payment table; simulated 503 preserved transaction reference/receipt and retry reused the same idempotency key. Success added one saved record to the table, with no opening input/payload.
- Finance approved request: no previous-history section when empty; Submit payment called only project-scoped record-payment and displayed the new record afterward.
- Unknown-history state: no historical amount/upload/confirmation fields; concise blocker and correct scoped Finance reconciliation URL. Existing reconciliation interaction is covered by the standalone rendered tests.
- Desktop drawer 864px at 1440px (60%); mobile390px at390px, no document horizontal overflow. History table keyboard scroll worked; desktop/mobile screenshots visually inspected. Corrected a split table heading with scoped normal word wrapping.
- Full order snapshot, BOQ, terms, preparation text and duplicate payment history absent. One initial synthetic harness favicon404 was unrelated to the app; no payment runtime errors were seen beyond the deliberately simulated503.

Temporary harness/screenshots/browser-session files removed and owned browser/Vite processes stopped. No live financial action or external communication occurred.

## Final verification

From frontend, `npm test -- src/features/procurement/AdminApproveRecordPayment.test.tsx src/features/procurement/PurchaseRequestList.test.tsx src/features/procurement/PurchaseRequestPreparationPanel.test.tsx src/features/procurement/MilestonePaymentRequests.test.tsx src/features/procurement/PurchaseRequestPreviousPayments.test.tsx src/features/finance/ProcurementPaymentControls.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx src/features/project-manager/PMOperationsPanel.test.tsx`: 104/104 tests passed in 8 suites.

`npm run typecheck` and `npm run build` in frontend passed. Build retains the existing >500KB chunk warning. Logs: /tmp/lisno-minimal-panel-final-tests.log, /tmp/lisno-minimal-panel-final-typecheck.log, /tmp/lisno-minimal-panel-final-build.log. Generated dist and TypeScript cache outputs remain ignored.

Backend tracked and baseline untracked contents are unchanged; backend/PMC/OCR/mobile and whole-repository suites were not rerun for this frontend-only slice. No lint script exists. No dependencies, migrations/backfills, seeds, live payments, commits, pushes or deployment. Prior dirty work preserved.
