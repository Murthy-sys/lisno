# Admin approval and payment recording task plan

Date: 2026-12-14
Status: Implemented on 2026-12-14 in approved Mode A; verification results and limitations recorded in the task plan
Specification: [Admin approval and payment recording](../specs/2026-12-14-admin-approve-record-payment-design.md), approved on 2026-12-14.

## Scope and execution boundary

Implement the approved non-PMC Admin approval/payment workspace and transaction-linked vendor acknowledgement scope. Preserve Finance authorization, issued lineage, legacy settlement and PMC behavior. No dependencies or migrations are expected. No live business mutations, payments, emails, commits or deployment are authorized.

Implementation starts only after task-plan approval and execution-mode selection. Keep one parent task in progress. In Mode A use non-overlapping backend/frontend slices, then independent integrity review and final verification. In Mode B execute the same tasks inline.

## 1. Baseline and shared command contract

Owner: primary. Depends on execution-mode selection. Acceptance: AC1–5.

- Capture current dirty-path set, tracked diffs and original contents of relevant untracked files. Prior implementations are already dirty and must be preserved; do not attribute all worktree differences to this task.
- Trace request decisions, payment account commands, transaction runner/idempotency, evidence upload, authorization and vendor acknowledgement. Reconcile current code with the approved specification.
- Define the combined command schema and result: request/revision IDs, expected request/account versions, current source digest, transaction ID, fixed amount and milestone allocation, method/reference, paid date, receipt IDs, decision reason and idempotency key.
- Define eligibility and blocker projection for fresh exact-amount requests, already approved requests and gross/net differences. Retain explicit approve-only/authorized settlement handling where the combined exact-amount path is unsuitable.
- Settle transaction composition: reuse session-aware decision/payment internals within one outer transaction and command idempotency boundary. Do not call public transaction-owning services sequentially or nest independent transactions.
- Define additive vendor Main Line scope fields using immutable issued stable IDs and labels. Multi-line scope is a set of applicable lines, not fabricated payment allocations. Missing historical lineage must be explicit.
- Confirm operation-specific Admin authorization, receipt ownership and query invalidation contracts before frontend/backend parallel work. Primary owns shared contracts/re-exports and resolves cross-slice changes.

## 2. Backend atomic approval and payment

Owner: backend slice. Depends on task 1. Acceptance: AC2, AC3, AC5.

Affected areas: milestone request domain/contracts/service and focused helper if justified; procurement payment transaction orchestration; Admin request route, OpenAPI and route-operation inventory; focused tests. Avoid unrelated financial formula/model rewrites.

- Add the Admin-scoped combined command with authoritative validation. Require both decision and payment authority; preserve existing account/request/source CAS and vendor bank dependency fences.
- Validate pending request eligibility, reviewed snapshot, exact unpaid requested amount, authorized available cash, opening reconciliation, certification, reservations, transaction reference and required payment evidence.
- Commit immutable approval, linked payment, account/request updates, command result and audit events in one Mongo transaction. Use integer paise and the existing ledger/history projection; create no second PO or expense.
- Ensure injected failures after approval creation or during payment persistence roll back both records and associated financial updates. Replays return the same recorded outcome. Conflicting retries fail explicitly.
- Keep approved-unpaid requests on existing record-payment semantics without a second decision. Preserve legacy ceilings, partial settlement, retention, deductions, reversal/replacement and zero-cash handling.
- Add replica-set tests for success, tampered amount, absent/foreign receipt, missing authorization, stale bank/source/version, duplicate references, conflicting roles/projects, rollback and races against separate approval/payment commands.

## 3. Backend vendor payment scope and acknowledgement

Owner: same backend slice to avoid overlapping financial service/test writes. Depends on task 1; integrated verification depends on task 2. Acceptance: AC4, AC5.

Affected areas: vendor-payment-checks contracts/service/OpenAPI/tests and existing issued-line lineage helper where appropriate.

- Project the payment's issued Main Line scope using its historical order revision and stable line identities; preserve project/vendor/order/milestone linkage.
- Preserve receipt access restrictions, original authorization linkage and acknowledgement/reversal fencing. Admin cannot acknowledge for the vendor.
- Confirm payments created by the combined command appear once in the existing vendor payment checks and transition to acknowledged after the assigned vendor action.
- Test two unequal projects, distinct vendors, same-label/different-ID lines, multi-line orders, incomplete historical lineage, duplicate acknowledgements and reversal/acknowledgement races.
- Do not alter PMC payload semantics or routing while adding Lisno payment scope.

## 4. Admin review and payment workspace

Owner: frontend slice. Depends on task 1's contract; integration depends on task 2. Acceptance: AC1–3, AC5.

Affected areas: `SuperAdminMilestonePaymentRequests.tsx`, milestone request API, lifecycle payment detail/forms, evidence controls and scoped styles/tests. Extract a focused combined form rather than grow the queue component excessively.

- Expose permitted Finance setup in the selected request before approval. Reuse existing explicit reconciliation and authorization controls without silently confirming zero opening balances or inventing invoice data.
- Put actionable blocker text beside the action, including snapshot loading/error, stale request, missing permission, Finance readiness and unavailable exact cash amount. Keep return/reject usable when payment readiness is missing.
- Add fixed requested amount, payment method, transaction reference, actual payment date/time, receipt upload and decision reason. Maintain stable transaction ID/idempotency keys across retry and upload failures.
- Use one combined command for pending eligible requests; show Record payment for approved unpaid requests. Preserve the existing authorized settlement path for legitimate gross/net differences and historical partial payments, with both amounts clearly labelled.
- Preserve entered fields during refetch; require explicit review after source changes. Prevent duplicate submission while busy. Handle errors without falsely showing payment success.
- Show successful transaction details and awaiting-vendor-acknowledgement status. Refresh all affected request/payment/finance queries using actor-scoped keys.
- Include semantic labels, keyboard focus, responsive field layout, accessible upload/status errors and visible reasons for every disabled action. Keep changes scoped to existing styling conventions.

## 5. Vendor payment view and status refresh

Owner: same frontend slice. Depends on task 1 and integrates task 3. Acceptance: AC4, AC5.

Affected areas: `frontend/src/features/vendor/VendorPaymentChecks.tsx`, related API types/query keys and tests.

- Show project, issued Main Line scope, PO, milestone, amount, method/reference and receipt for Lisno payments.
- Preserve transaction-level acknowledgement and existing vendor identity enforcement; show all applicable lines for multi-line orders without suggesting separate per-line amounts.
- Refresh vendor status after acknowledgement and ensure Admin/Procurement request/payment views refetch current acknowledgement state through existing polling/query refresh behavior.
- Add rendered tests for Main Line context, acknowledgement success/replay/error, unavailable/reversed transactions and PMC compatibility.

## Parallel ownership

After task 1 settles the contract, Mode A can run tasks 2–3 in one backend writer and tasks 4–5 in one frontend writer concurrently. Primary owns shared files and documentation. Writers must not revert existing changes and must announce contract changes before consumers diverge. Do not run final verification while writers are modifying the shared worktree.

## 6. Integrated integrity review

Owner: primary; `integrity_reviewer` in Mode A. Depends on all writers finishing. Acceptance: AC1–5.

- Trace one request through readiness, upload, atomic approval/payment, vendor visibility and acknowledgement.
- Review transaction atomicity, replay, CAS, audit actor identity, authorization intersection, beneficiary changes, receipt privacy, financial reconciliation and reservation behavior.
- Verify Main Line joins use issued IDs rather than mutable labels, and that mixed-line/PMC routing is unchanged.
- Check failure states do not create orphan approvals, duplicate cash, fake acknowledgements or silent amount changes. Resolve confirmed findings and re-review corrections before final verification.

## 7. Verification and handoff

Owner: primary; `verification_runner` in Mode A. Depends on task 6. Acceptance: AC6 and evidence for AC1–5.

- Backend focused: milestone request domain/replica-set suites, procurement payment domain/replica-set suites, vendor payment check/acknowledgement suites and relevant route-operation/OpenAPI tests. Include relevant PMC regression coverage; compare failures against preserved baseline instead of altering unrelated tests.
- Frontend focused: Admin milestone approvals/combined form, lifecycle payment panels, Finance controls, preparation panel compatibility, vendor payment checks and PMC panels.
- Run backend/frontend `npm run typecheck` and `npm run build`, then `git diff --check` and `git status --short`. No lint script currently exists.
- Synthetic browser checks at desktop and narrow widths: readiness reason visible, setup available before approval, fixed amount, receipt validation/retry, combined submit, approved-unpaid flow and vendor acknowledgement context. Use fake identities/receipts and no real financial writes.
- Record exact commands/results, baseline failures, unrun checks and temporary artifacts in this plan. Clean synthetic harness/screenshots; do not commit build outputs.
- Report the implemented user path, financial limitations, principal files, no dependencies/migration if unchanged, and no live approvals/payments/deployment performed.

## Acceptance mapping

| Approved criterion | Tasks | Required evidence |
| --- | --- | --- |
| AC1 visible blockers and preapproval Finance setup | 1, 4, 6–7 | Rendered state tests and browser interaction |
| AC2 exact amount and receipt-backed combined operation | 1–2, 4, 6–7 | Schema/domain/replica-set and form tests |
| AC3 atomicity, retry, concurrency and approved compatibility | 1–2, 4, 6–7 | Failure injection, races and replay assertions |
| AC4 project/Main Line vendor acknowledgement | 1, 3, 5–7 | Asymmetric identity/lineage tests and vendor rendering |
| AC5 Finance invariants and PMC preservation | 1–7 | Financial regressions, authorization tests and PMC comparison |
| AC6 proportionate complete verification | 6–7 | Independent review, exact checks and browser evidence |


## Settled implementation contract

- Admin command: `POST /admin/projects/:projectId/milestone-payment-requests/:requestId/approve-and-record`. Body: request `expectedVersion`, `sourceDigest`, `idempotencyKey`, `requestRevisionId`, `expectedPaymentVersion`, `transactionId`, exact `amountPaise`, ISO `paidAt`, existing payment `method`, `reference`, required `evidenceIds`, decision `reason`, optional `note`. Server derives order and milestone allocations. Result: `{ request, transactionId }`, without bank data.
- Combined path is limited to fresh pending scheduled-gross requests whose exact amount is fully payable. Existing approve-only and approved record paths preserve other authorized settlement cases.
- Vendor check adds optional `mainLineScope` entries with issued `orderLineId`, nullable stable `mainLineId`/`mainLineName`, and `itemName`. PMC shape remains compatible.
- Backend writer owns backend command, financial tests and vendor projection; frontend writer owns Admin/payment/vendor UI and rendered/browser checks. Primary owns shared contracts and documentation.
- Baseline retained at `/tmp/lisno-admin-payment-initial-status.txt`, `/tmp/lisno-admin-payment-initial.diff`, and `/tmp/lisno-admin-payment-untracked-initial/`.


## Implementation and verification evidence

Backend implementation and independent source review finished. One `lcRunCommand` transaction composes session-aware request approval and canonical payment recording; receipt/project/transaction ownership, bank/source fencing and separate request/account versions remain authoritative. Historical Main Line scope follows the payment's issued revision and filters out PMC lines. No models, dependencies or migrations were added.

Backend verification from `backend/`:
- `npm run typecheck` and `npm run build`: passed.
- `npm test -- tests/procurement-milestone-payment-requests.test.ts tests/procurement-milestone-payment-requests.replica-set.test.ts tests/procurement-payments.test.ts tests/procurement-payments.replica-set.test.ts tests/vendor-payment-checks.test.ts tests/vendor-payment-checks.replica-set.test.ts tests/route-operation-registry.test.ts --maxWorkers=1 --hookTimeout=120000 --testTimeout=30000`: 74 passed, 4 known registry failures; 21 request tests skipped due to Mongo startup hook timeout.
- Recovery `npm test -- tests/procurement-milestone-payment-requests.replica-set.test.ts --maxWorkers=1 --hookTimeout=120000 --testTimeout=30000`: 21/21 passed. Combined evidence: 52/52 financial/domain tests passed; registry 43/47. Known registry failures concern nine unrelated manifest rows and permission count 286 versus 284.
- Failure injection confirms both approval/payment rollback, including a late audit failure. Mongoose masks that intentionally injected error with an existing `__v` unwind error; the test verifies the failpoint ran and no financial writes committed.
- Logs: `/tmp/admin-payment-backend-{integrated-tests,final-request-tests,typecheck,build}.log`.

Integrated integrity review found no remaining confirmed blocker after correcting mixed-order scope filtering, persistent transaction detail after close/reopen or lost response, source-derived acknowledgement status, and same-row reselection leaving snapshot readiness false. Final integrated verification finished; results and browser coverage limitation follow below.

Frontend focused verification: `npm test -- src/features/procurement/AdminApproveRecordPayment.test.tsx src/features/procurement/MilestonePaymentRequests.test.tsx src/features/procurement/PurchaseRequestPreparationPanel.test.tsx src/features/vendor/VendorPaymentChecks.test.tsx`: 52 tests passed across four files. These cover the combined form, existing preparation/settlement compatibility, stale review, receipt validation, vendor Main Line display, acknowledgement and reopened history.

Frontend principal files: `AdminApproveRecordPayment.tsx` and tests, `SuperAdminMilestonePaymentRequests.tsx`, milestone request API/styles, lifecycle `PaymentsPanel.tsx`, vendor payment checks view/API/styles and regression tests. Existing shared milestone contract re-export remains unchanged.

Synthetic Chromium browser QA: desktop 1440px and mobile 390px layout inspected, no document overflow; preapproval Finance setup controls and receipt upload checked. Successful combined submission was **not completed in the browser** because the temporary mock matched uppercase POST while the client sends lowercase. Successful combined submission is covered by rendered and transactional backend tests. The temporary harness, screenshots, browser and server were removed. This is a browser-test coverage limit, not a production failure diagnosis.

No live financial requests, approvals, payments, receipts, vendor acknowledgements, external messages, migration/backfill, dependencies, commits or deployment were performed. The browser used synthetic data only. Full repository/mobile/OCR suites were not run. Backend PMC full suite was not rerun; scoped existing order-routing tests and frontend PMC regression are included. No lint script exists.

## Final verification

- `cd frontend && npm test -- src/features/procurement/AdminApproveRecordPayment.test.tsx src/features/procurement/MilestonePaymentRequests.test.tsx src/features/procurement/PurchaseRequestPreparationPanel.test.tsx src/features/vendor/VendorPaymentChecks.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx src/features/procurement/SuperAdminPurchaseOrdersPage.test.tsx src/features/finance/ProcurementPaymentControls.test.tsx src/features/pmc-payments/PmcPaymentsPanel.test.tsx`: 101/101 passed across eight suites, rerun after final copy/CSS changes.
- Backend and frontend `npm run typecheck && npm run build`: passed. Existing frontend chunk-size warning above 500 kB remains.
- `git diff --check` and `git status --short`: passed; preserved worktree status recorded at `/tmp/admin-payment-verification-final-status.txt`.
- Independent verifier confirmed backend evidence and identical four baseline registry failures against `/tmp/lisno-milestone-route-registry-baseline.log`; no new combined-command route mismatch.
- Final logs: `/tmp/admin-payment-verification-{frontend-tests,backend-build,frontend-build}.log`. Builds create ignored `backend/dist` and `frontend/dist` outputs.
- Independent integrated integrity review found no remaining confirmed blocker. All implementation writers stopped before final checks; no live business actions were used.
