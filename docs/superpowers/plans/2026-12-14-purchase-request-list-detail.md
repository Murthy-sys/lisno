# Purchase request list and detail task plan

Date: 2026-12-14
Status: Implemented and verified on 2026-12-14 in approved Mode A
Approved specification: [Purchase request list and detail workspace](../specs/2026-12-14-purchase-request-list-detail-design.md), approved on 2026-12-14.

## Scope and execution boundary

Replace the Admin purchase-request button queue and inline details with a compact vendor-directory-inspired list and independently loaded detail panel. Add accurate server-side search/status filtering and pagination. Preserve all existing financial commands, approvals, receipt handling, permissions and PMC behavior.

No new dependencies, migrations, live business changes, commits or deployment are expected or authorized. Implementation begins after task-plan approval and execution-mode selection. Keep one parent task in progress.

## 1. Baseline and contract

Owner: primary. Depends on execution-mode selection. Acceptance: AC1–5.

- Capture dirty paths, tracked diffs and original relevant untracked files. Preserve the prior purchase-request and atomic payment implementations already in the worktree.
- Trace current list projection, scoped detail endpoint, query invalidation, drawer focus behavior and nested form lifecycle. Identify every form that can be edited inside the detail panel: combined payment, decision reason, Finance setup and existing payment/replacement forms.
- Settle an additive list query contract: bounded literal `search`, canonical request `status` (omitted for all), `limit` and `offset`. Preserve current defaults for other consumers; Admin UI offers 10/25/50.
- Keep the existing newest-created-first/ID tie-break ordering and actual canonical status. Define filtered total after eligibility/access/search/status checks, before pagination.
- Settle selected detail state as stable project/request IDs, independent of list results. Reuse existing scoped detail DTO and its current revision/version; no bank data in list results.
- Define additive dirty/busy reporting from nested forms, including upload state and explicit cancel/save resets. Preserve stable transaction/idempotency IDs during polling and validation errors.
- Reuse ContextPanel confirmation and Drawer focus handling. Request switching must go through the same guarded close/discard path, never directly replace an active form. Primary owns shared contract decisions and documentation.

## 2. Backend list filtering and pagination

Owner: backend slice. Depends on task 1. Acceptance: AC3, AC5.

Affected areas: milestone request list domain schema/service, related OpenAPI descriptions/contracts if needed, focused list/replica-set tests. No mutation or financial calculation changes.

- Add bounded search/status validation; reject unsupported statuses and invalid limits/offsets consistently with existing validation.
- Match project name, issued vendor name and PO number with case-insensitive literal semantics. Preserve existing identity joins; never join records by names.
- Apply access and order eligibility before counting. Search all candidates, not only the requested page. Filter payment status using the canonical request projection so paid/acknowledged filters are accurate.
- Reuse projected DTOs for matching/page output rather than duplicate expensive work. Cache request-local project names/eligibility where safe; retain the unfiltered path's existing bounded projections when no derived-status filter is requested. Avoid unbounded client downloads and new denormalized financial state.
- Return accurate matching count, stable order and requested page. Retain default behavior for Procurement and Finance consumers that do not supply filters.
- Test matches beyond page one, combined filters, empty pages, page-size changes, punctuation/regex-like search, same-name/different-ID projects, canonical paid/acknowledged statuses and unauthorized identities. Confirm broad lists remain bank-free.

## 3. Lisno-themed request list

Owner: frontend slice. Depends on task 1's contract; integrates task 2. Acceptance: AC1, AC3.

Affected areas: `SuperAdminMilestonePaymentRequests.tsx`, focused list component if warranted, milestone API/query keys, scoped CSS and tests.

- Replace long queue buttons with semantic rows/columns for project/PO, vendor, milestone/share, requested amount, planned date, status and an accessible Open details action.
- Follow vendor-directory typography, cream/olive palette, density and restrained borders. Keep styles scoped; do not import vendor-specific layout assumptions or introduce decorative cards/icons.
- Add debounced search, immediate Enter, status filter, reset and page-size controls. Include all filters and actor identity in query keys; reset offset on filter/page-size changes and cancel pending debounce on reset/unmount.
- Preserve list position/context while detail is open. Handle loading, retry, empty results, authorization loss, pagination boundaries and filter changes without displaying stale results as current.
- Render compact labelled rows on narrow widths without document overflow. Do not fabricate totals or filter only visible rows.

## 4. Independent detail panel and form preservation

Owner: same frontend slice, because queue/detail/forms share state. Depends on task 1; integrates task 3. Acceptance: AC2, AC4, AC5.

Affected areas: selected request detail component, ContextPanel usage, existing snapshot/decision/payment components and lifecycle forms via optional state callbacks. Avoid global Drawer/ContextPanel changes unless a demonstrated requirement cannot be handled locally.

- Open a scoped 60vw right-side panel, full width at narrow viewports. Give it project/vendor/PO/milestone identity, prominent amount/status, a scrollable body and visible close action.
- Fetch selected request detail independently by stable project/request IDs. Validate identity and current revision; do not infer selected data from the current list page or substitute another request from the same order.
- Move existing snapshot, Finance setup, decision, combined approval/payment, existing settlement and persistent history into the panel. Reuse canonical API commands and all readiness/source checks.
- Preserve selected detail when a status mutation removes it from the active filter. Invalidate list counts/detail/payment queries after mutations and update acknowledgement state from the backend.
- Propagate form dirty/busy/upload state to the panel. Close/Escape/backdrop/request switch must confirm unsaved changes; busy submission or upload cannot be discarded. Reset dirty state only after explicit save/cancel or confirmed discard.
- Prevent polling/version changes from silently resetting reason/payment fields or transaction IDs. Retain the same-row selection fix; require fresh review when the actual source/revision changes.
- On close, restore focus to the originating action or list heading if unavailable, without resetting filters/page/scroll. Handle missing/forbidden detail with safe error/retry/close and disable stale actions.
- Maintain persistent transaction history, receipt controls and current vendor acknowledgement status after reopening. No new client/PM/Designer requirements or PMC changes.

## 5. Focused integration tests

Owners: each writer for its own paths; primary reconciles coverage. Depends on tasks 2–4. Acceptance: AC1–5.

- Backend list tests verify global search/status/count/page ordering and access isolation with unequal projects/vendors and more than one page.
- Frontend tests verify table/list semantics, debounced search/Enter/reset, page-size/pagination and correct detail identity.
- Detail tests cover keyboard opening/focus return, dirty close/cancel/discard, upload/busy close blocking, guarded switching, polling with edited fields, stale/forbidden detail and a status change removing list membership.
- Re-run approval/payment preparation, combined command form, existing approved settlement, history and vendor acknowledgement regressions. Verify nested form callbacks do not alter standalone forms.
- Preserve existing PMC regression coverage and financial mutation contracts. Use synthetic fixtures only.

## Parallel ownership

In Mode A, tasks 2 and 3–4 may run in parallel after task 1 settles the contract: one backend writer owns backend schema/service/tests; one frontend writer owns queue/panel/forms/styles/tests. Primary owns shared re-exports/contracts and docs. Writers must preserve the initial dirty work and coordinate any contract change before consumers diverge.

In Mode B, run these slices inline. Final integrated review and verification follow all writers; avoid interpreting tests during overlapping writes as final evidence.

## 6. Integrated integrity and UX review

Owner: primary; use `integrity_reviewer` in Mode A. Depends on all writers finishing. Acceptance: AC1–5.

- Trace selected identity across list/filter/page/detail/mutation and ensure no page membership dependency remains.
- Review server counts/order/status correctness, permission boundaries, bank privacy and query costs. Ensure status filters use canonical payment status.
- Review dirty/busy lifecycle across every nested form and panel close/switch path, including successful payment followed by list removal, lost response, stale snapshot and receipt upload.
- Inspect scoped styling and responsive behavior against the vendor directory reference. Confirm financial workflows and PMC remain unchanged.
- Resolve findings and re-review corrections before final verification.

## 7. Final verification and handoff

Owner: primary; use `verification_runner` in Mode A. Depends on task 6. Acceptance: AC6.

- Run focused backend milestone request domain/replica-set suites and relevant route/OpenAPI tests when their contracts changed. Broaden finance regression only where shared behavior changed; compare known baseline failures rather than altering unrelated tests.
- Run frontend queue/panel, combined payment, preparation, lifecycle payment, Super Admin purchase-order, vendor acknowledgement and PMC regression suites as affected.
- Run backend/frontend `npm run typecheck` and `npm run build`, `git diff --check` and `git status --short`. No lint script currently exists.
- Synthetic browser QA at desktop 1440px, tablet 1024px and mobile 390px: scan several requests; search/filter/page; open correct detail; inspect 60%/full-width panel; test focus and unsaved close; confirm no page overflow and locally scrollable tables. Verify existing payment actions remain reachable using mocked data, without live approvals/payments.
- Record exact commands/results, known failures, unrun checks and temporary artifacts. Remove task-owned synthetic harness/screenshots; preserve unrelated work and ignored build outputs appropriately.
- Update spec/plan status, report affected files and the new list-to-detail user flow. State that no dependencies, migration, deployment or real financial actions were performed if unchanged.

## Acceptance mapping

| Criterion | Tasks | Evidence |
| --- | --- | --- |
| AC1 compact themed list | 1, 3, 5–7 | Rendered rows and responsive visual checks |
| AC2 independently loaded panel | 1, 4–7 | Identity, keyboard and focus tests; panel widths |
| AC3 correct global filters/pages | 1–3, 5–7 | Beyond-first-page backend results and UI query tests |
| AC4 financial/PMC preservation | 4–7 | Existing workflow regression suites |
| AC5 dirty/busy/stale/access handling | 1–2, 4–7 | Nested form lifecycle, status disappearance and permission tests |
| AC6 verification | 6–7 | Review findings, exact checks and browser evidence |


## Settled contract and baseline

List query preserves limit/offset/projectId/orderId and adds optional trimmed literal `search` (max 200 characters) and canonical `status`: draft, pending, changes_requested, rejected, approved, partially_paid, paid_awaiting_acknowledgement, acknowledged, no_payment_required. Omit status for all. Search matches current project display name and current request revision vendorName/orderNumber; filters precede count/pagination. Response shape and financial commands remain unchanged.

Baseline: `/tmp/lisno-request-list-initial-status.txt`, `/tmp/lisno-request-list-initial.diff`, `/tmp/lisno-request-list-untracked-initial/`. Backend writer owns backend filtering/tests; frontend writer owns list/detail/forms/styles/tests; primary owns shared contracts/docs and integration.


## Implementation evidence

Backend implementation adds bounded literal search and canonical status filtering to existing list operations, preserving the unfiltered page-bounded projection. No financial mutation contract, permission or persistence change. Files: milestone request domain/service, OpenAPI request module and inventory, existing domain/replica-set tests.

From `backend/`:
- `npm run typecheck`: passed after final changes.
- `npm test -- tests/procurement-milestone-payment-requests.test.ts tests/procurement-milestone-payment-requests.replica-set.test.ts --maxWorkers=1 --hookTimeout=120000 --testTimeout=30000`: 26/26 passed.
- Final OpenAPI assertion rerun, `npm test -- tests/procurement-milestone-payment-requests.test.ts --maxWorkers=1`: 4/4 passed.
- Coverage includes 54 tied-date requests over two batches, unequal projects, beyond-first-page literal search, combined filters/counts, access isolation, bank-free lists and paid-to-acknowledged filtering. Initial sandbox-port failures and a transient route assertion 401 did not recur on final runs.
- Logs: `/tmp/request-list-backend-{typecheck,tests,boundary-tests}.log`.

Independent integrated source review found no remaining confirmed blocker after fixing cached detail visibility on permission loss, form preservation across polling/status changes and successful-payment dirty-state reset. Final frontend verification and browser evidence are recorded below.


Frontend implementation extracts `PurchaseRequestReviewPanel.tsx` from the Admin queue and adds scoped `purchaseRequestList.css`, independent detail loading and optional `paymentFormState.ts` callbacks for nested forms. List controls preserve actor-scoped queries, filters/page state, and stable request selection. Existing financial commands are unchanged.

Synthetic Chromium checks passed at 1440, 1024 and 390 viewport widths. Detail panel widths measured 864, 614.39 and 390 pixels respectively; no document/list overflow. Search for a PO beyond the first page returned the matching request. Dirty close → Keep editing retained values; Discard restored focus. Mobile review corrected an inherited first-column width and uses compact two-column labelled rows. Only a temporary favicon 404 was observed. Task-owned harness/screenshots/browser are cleaned before final builds.

Final integrated frontend tests: 107/107 across nine suites after updating an older queue-button selector to the new Open details control. Exact final command and build results follow in the verification record.


## Final verification record

- `cd frontend && npm test -- src/features/procurement/PurchaseRequestList.test.tsx src/features/procurement/AdminApproveRecordPayment.test.tsx src/features/procurement/MilestonePaymentRequests.test.tsx src/features/procurement/PurchaseRequestPreparationPanel.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx src/features/procurement/SuperAdminPurchaseOrdersPage.test.tsx src/features/finance/ProcurementPaymentControls.test.tsx src/features/vendor/VendorPaymentChecks.test.tsx src/features/pmc-payments/PmcPaymentsPanel.test.tsx`: 107/107 passed across nine suites.
- `cd backend && npm run typecheck && npm run build`: passed.
- `cd frontend && npm run typecheck && npm run build`: passed; existing chunk-size warning above 500 kB remains.
- `git diff --check` and `git status --short`: passed. Worktree status retained at `/tmp/request-list-verification-final-status.txt`.
- Independent verification inspected backend 26/26 and final 4/4 test evidence. An obsolete frontend button selector was corrected for the new Open details control; final full focused rerun passed.
- Independent integrity review found no remaining confirmed blocker. Browser checks are described above; task-owned synthetic harness, screenshots, browser and server were removed.
- Full repository suites, backend PMC suite, mobile/OCR checks were not run; frontend PMC regression is included. No lint script exists. No financial mutation contracts changed.
- No dependencies, migrations/backfills, live requests/payments, external communication, commits or deployment were performed.
- Logs: `/tmp/request-list-verification-frontend-tests-final.log`, `/tmp/request-list-verification-backend-build.log`, `/tmp/request-list-verification-frontend-build.log`. Ignored build outputs: `backend/dist`, `frontend/dist`.
