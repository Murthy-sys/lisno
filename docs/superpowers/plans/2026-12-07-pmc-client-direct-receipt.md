# PMC client direct receipt: task plan

Status: Specification and plan approved; Mode A selected. Tasks 1–5 complete; integrated verification passed.

Approved specification: [PMC client payment form for issued orders](../specs/2026-12-07-pmc-client-direct-receipt-design.md).

## 1. Establish baseline and submission contract
Owner: primary agent. Depends on execution-mode selection.
- Capture current dirty paths and target file copies/diffs; preserve unrelated and previous work.
- Trace issued-order approval, milestone balance/reservations, request decisions, receipt persistence, vendor identity and pending payment-check projection.
- Settle additive eligible-milestone read fields and authenticated order receipt endpoint before writers start. Include immutable order revision, source digest, milestone ID, expected request version where reused, transaction fields, file and idempotency key. Vendor ID comes only from the issued source.
- Define deterministic reuse of a compatible approved request. Explicit pending/rejected decisions remain authoritative; no automatic approval bypass. New context creation is permitted only for eligible client-approved issued scope, with its approval basis recorded.
- Resolve how concurrent direct submissions and Procurement requests share the existing source lock and milestone reservation rules. Do not invent a second ledger or allocate money in the browser.
Acceptance: specification requirements 1–7 have a concrete contract; existing routing, amount formulas and history remain unchanged.

## 2. Implement backend direct receipt path
Owner: backend implementer; backend paths only. Depends on task 1.
Affected areas:
- `backend/src/contracts/pmc-client-payments.ts`
- `backend/src/domain/pmc-client-payments.ts`
- `backend/src/services/pmc-client-payments.service.ts` and its existing helpers
- `backend/src/routes/pmc-client-payments.ts`
- Canonical route-operation/authorization registry and PMC OpenAPI inventory
- Existing PMC receipt notification and vendor-payment-check services only if needed to integrate the new path
- Corresponding focused tests

Work:
- Expose eligible approved milestones, remaining balances and explicit blockers to the linked client without writes during reads.
- Add authenticated multipart direct receipt submission using existing upload validation/storage conventions.
- Revalidate client/project/order/source/milestone, approval basis and remaining payable under transaction/source lock.
- Reuse compatible request or create minimal context and receipt atomically; preserve existing decision records, concurrent reservation limits, duplicate transaction/file checks and audit history.
- Ensure retry idempotency across context creation, receipt and notification. Clean up newly uploaded objects when persistence fails or retry uses existing evidence.
- Feed the existing vendor payment-check pending action and in-app notification for the exact assigned vendor. Preserve acknowledgement semantics and vendor-only access.
Acceptance: issued order with no requests accepts a valid receipt; the correct vendor sees one pending acknowledgement; unauthorized, duplicate, stale and excessive submissions fail without partial writes.

## 3. Add the client form within the matching order panel
Owner: frontend implementer; frontend paths only. Depends on settled task 1 contract; integrates task 2 before completion.
Affected areas:
- `frontend/src/features/client/ClientPaymentPanels.tsx` and tests
- `frontend/src/features/pmc-payments/pmcPaymentApi.ts`, `pmcPaymentTypes.ts`, and reusable payment editor as needed
- Existing scoped payment styles only if necessary

Work:
- Replace the no-request dead end for eligible issued orders with the requested payment form, using existing fields/styles.
- Display assigned vendor, approved milestone selection, server-provided remaining amount, date, mode, reference and receipt upload. No editable payee or browser-derived payable values.
- Reuse existing request submission controls where applicable and prevent duplicate forms for the same payment context.
- Keep different order forms and uploads independent, including same-vendor orders. Retain drafts on failure and expansion/refetch; preserve unsaved-navigation handling.
- Refresh affected order requests, eligible balances and receipt history after submission. Show awaiting vendor acknowledgement, then confirmed status after acknowledgement refresh.
- Show explicit approval/source blockers, loading, empty and permission-loss states.
Acceptance: client can record a payment for an eligible issued PMC order without a prior Procurement request; Non-PMC remains unchanged.

## 4. Review integrated financial and identity behavior
Owner: primary agent; integrity reviewer in Mode A. Depends on tasks 2–3; writers stopped.
- Compare final changes against baseline; inspect all role checks and exact project/order/vendor/milestone linkage.
- Verify no doubled payable, request reservation or receipt; pending and confirmed receipts both reduce submission availability correctly.
- Check existing pending/rejected request behavior, current revision validation, concurrent Procurement/direct entry, retry and upload cleanup.
- Verify submission creates the existing assigned-vendor pending task and notification, not a Finance task or an acknowledged payment.
- Resolve confirmed findings within scope before final verification.
Acceptance: all financial, permission and immutable-history invariants in the specification hold.

## 5. Verify and hand off
Owner: primary agent; verification runner in Mode A. Depends on task 4 and stable sources.
- Backend focused replica tests: no-request direct submission, existing approved-request reuse, pending/rejected blockers, partial payments, concurrent/replayed submissions, stale revisions, duplicate transaction/upload, failure cleanup, and cross-project/vendor isolation.
- Use two unequal orders/projects and different client/vendor identities; test same vendor on separate orders and one shared order represented once.
- Confirm exactly one pending vendor payment-check row and in-app notification; vendor acknowledgement updates matching client history only.
- Run related PMC payment, notification, vendor-payment-check, allocation, signoff-breakdown and route/OpenAPI regressions.
- Frontend rendered tests: no-request form, milestone selection, recipient label, independent uploads, failed retry, correct payload, refresh, permission loss and unchanged Non-PMC collection.
- Run backend/frontend `npm run typecheck` and `npm run build`; `git diff --check` and final `git status --short`.
- Perform isolated desktop/mobile and keyboard checks without live financial actions. Report exact executed commands, results and any verification limits.
Acceptance: every specification acceptance criterion has test or rendered evidence; unresolved failures are reported, not called complete.

## Execution and ownership
Task 1 is sequential. After contract settlement, tasks 2 and 3 can run in parallel only in Mode A with backend/frontend ownership separated. Primary owns documents, shared interpretation and integration. In Mode B all work is inline. Keep one parent task in progress. Review and final verification follow finished writers. No agents before execution-mode selection.

## Limits and rollback
No dependency installation, migration/backfill, live receipt/approval, service restart, deployment, commit/push or external communication. Tests may use isolated replica-set databases and ignored temporary browser/build artifacts. Preserve all pre-existing dirty work. Code-only rollback must never delete historical receipts or approvals.

## Settled contract and baseline
Baseline: `/private/tmp/lisno-direct-receipt-baseline` stores dirty status, tracked diff and full backend/frontend source/test copies.

Client list adds optional complete, order-filtered `directOpportunities`: orderId, orderRevisionId, orderNumber, vendorId, vendorName, sourceDigest, milestoneId, milestoneName, itemNames, amountPaise, availableToSubmitPaise, requestId (nullable), expectedVersion (nullable), canSubmit and blockers. Existing request pages and mutation contracts stay compatible.

`POST /client/projects/:projectId/pmc-payments/orders/:orderId/receipts` accepts multipart orderRevisionId, sourceDigest, milestoneId, optional paired requestId/expectedVersion, amountPaise, paidOn, method, reference, idempotencyKey and receipt file; returns PmcPaymentRequest. New direct receipt identity is based on project/order/client/key so replay remains stable after the eligible context changes. Reuse requires the exact supplied approved request and version, never a silent context switch. New context reserves only unrequested milestone capacity, with an immutable decision by the submitting client explaining the direct payment confirmation. Creation and receipt persist atomically.

Frontend direct editor is shown for null requestId opportunities; existing request forms continue to handle allocated contexts. Eligible/blocked milestones come from complete server metadata, not a paginated browser inference. On success refresh requests/balances and show pending vendor acknowledgement.

Direct eligibility also verifies the exact issued proposal's client approval/digest and a usable vendor identity consistent with vendor acknowledgement access. Existing internal/legacy approval contexts remain on their existing request workflow. The vendor pending task is the existing payment-check projection from a receipt; no new task model or ledger is needed. Existing submitted notification is reused inside the transaction.

Backend and frontend writers own their respective trees only; primary owns these documents and integration. Read-only identity audit confirmed explicit client award proof is needed beyond issued status and vendor binding ambiguity must be a visible blocker.

## Implementation progress
- Direct receipt endpoint and client eligible-milestone read metadata implemented, using existing receipt/decision models and vendor payment-check/notification flow.
- Client order panel now reuses the existing payment editor for direct milestone entry. Dirty uploads/fields persist through milestone switching and changed request context; latest blockers and amounts remain authoritative.
- Focused backend/frontend checks passed before final added regression cases; final integrated review and verification pending.

## Integrity review
No confirmed blockers. Reviewed exact client award approval and vendor identity, source/version validation, project/order transaction fences, pending/rejected requests, prior-source history, paise reservations, retries/upload cleanup, vendor notification and pending-check linkage, and frontend stale draft preservation/duplicate form prevention. Tests inspected by reviewer; final runner independently executes them.

## Final verification evidence
- Backend: `npm test -- tests/pmc-client-payments.replica-set.test.ts tests/pmc-client-panels-openapi.test.ts tests/pmc-payment-allocation.test.ts tests/pmc-payment-notifications.replica-set.test.ts tests/pmc-payment-notifications.test.ts tests/vendor-payment-checks.replica-set.test.ts tests/pmc-execution-payment-gate.test.ts tests/route-operation-registry.test.ts tests/signoff-payment-breakdown.test.ts --maxWorkers=2`: 9 files, 105 tests passed. Isolated Mongo listener needed sandbox escalation; no live database used.
- Frontend: `npm test -- src/features/client/ClientPaymentPanels.test.tsx src/features/client/ClientProject.test.tsx src/features/client/ClientPmcAwards.test.tsx src/features/pmc-payments/PmcPaymentsPanel.test.tsx src/features/vendor/VendorPaymentChecks.test.tsx src/features/workflow/SignoffPaymentPanel.test.tsx --maxWorkers=1`: 6 files, 61 tests passed.
- Both workspaces: `npm run typecheck && npm run build` passed. Frontend retains large-chunk warning (main JS approximately 4.19 MB).
- Final `git diff --check` passed. Dirty status preserved; temporary frontend QA fixture removed.
- Isolated browser fixture: 1440×1100 and 390×1000 no horizontal overflow; no-request form, correct recipient, upload button, keyboard collapse/reopen, milestone draft preservation and mocked successful submission to pending acknowledgement passed. Parent inspected mobile screenshot. Fixtures/browser/server cleaned. Temporary screenshots: `/private/tmp/direct-receipt-desktop.png`, `/private/tmp/direct-receipt-mobile.png`, `/private/tmp/direct-receipt-submitted-mobile.png`.
- No full workspace suites or live authenticated financial submissions were run. The browser fixture used mocked API; backend integration independently exercised actual service transactions, notification and vendor acknowledgement. No dependencies, migrations, live data changes, service restart, deployment, commit or external delivery.
- Ignored build outputs remain in backend/dist and frontend/dist plus TypeScript caches. Verification logs/status are temporary `/private/tmp/direct-verify-*` artifacts.

## Principal implementation files
Backend: contracts/domain/routes/OpenAPI for PMC payments, route-operation registry and `pmc-client-payments.service.ts`, with replica/OpenAPI/registry regressions. Frontend: `ClientPaymentPanels.tsx` and its tests, `PmcPaymentsPanel.tsx`, `pmcPaymentApi.ts`, `pmcPaymentTypes.ts`. No persistence schema changes.
