# Purchase request preparation panel task plan

Date: 2026-12-14
Status: Implemented and verified on 2026-12-14 in approved Mode A; known baseline registry failures documented in the task plan
Approved specification: [Purchase request preparation panel](../specs/2026-12-14-purchase-request-preparation-panel-design.md), approved by the user on 2026-12-14.

## Scope and execution boundaries

Implement the non-PMC preparation drawer, exact scheduled gross request amount, vendor/bank snapshots and submission before Finance authorization. Preserve separate payable cash controls, historical cash-ceiling requests, issued order identity and PMC behavior. No dependencies are expected. No real requests, approvals, payments, migration/backfill, deployment or external delivery are authorized.

Execution mode A was selected after specification and task-plan approval. Backend and frontend ownership were separated; integrity review preceded final integrated verification.

## 1. Baseline and financial/data contract

Owner: primary agent. Dependency: execution-mode selection.

- Capture dirty paths, tracked diffs and full original contents of relevant untracked files before edits. Preserve earlier implementations and unrelated work.
- Trace request creation/revision/submission/decision, authorization, reservations, payment/replacement and acknowledgement. Identify every consumer of amount, remaining and payable status, including Finance detail and legacy requests.
- Trace authoritative issued order/project/item/term fields and vendor profile/bank sources. Confirm which Lisno buyer details actually exist; missing company metadata must not be invented or fetched from the vendor.
- Define an additive request representation discriminator: missing discriminator means the recorded legacy cash-ceiling semantics; new preparation uses exact scheduled gross semantics. Define explicit scheduled gross, authorized payable cash, paid/reserved/remaining values and status calculations. Do not overload one amount field with two undocumented meanings.
- Settle handling of withholding, retention, partly paid/zero/settled milestones and pending requests before net authorization. Deferred authorization must not create a circular readiness or reservation blocker. Cash remains constrained by canonical authorized availability and existing financial allocations.
- Define separate preparation/submission versus approval/payment blockers. New submission evidence can truthfully omit authorization; approval/payment must resolve current authorization. Preserve older submission evidence.
- Define preparation and authorized detail DTOs, vendor/order snapshot schema, source digest checks and bank-change revision rules. Broad list DTOs must omit bank data. Primary owns shared contracts and cross-slice integration.
- Document rollout compatibility: older application code must not interpret a new scheduled-gross record as a cash ceiling. Use a compatible reader or an explicit unsupported-kind guard; no silent fallback. No downgrade or live migration is performed.

Acceptance: specification AC2–7 have settled field mappings, state transitions and financial equations before parallel implementation. If investigation requires a material departure from the approved specification, update that specification at its approval boundary.

## 2. Backend preparation projection and immutable snapshots

Owner: backend implementation slice. Depends on task 1.

Affected areas: milestone request contracts/domain/model/service, a focused preparation/snapshot helper if justified, request routes/OpenAPI and authorization inventory only where a new operation is required. Reuse an existing scoped operation when its authorization contract fits.

- Return assigned vendor/contact/GST/bank details, actual buyer metadata, project/order identifiers, issued item lines/totals/terms, full frozen schedule and selected milestone through an authorized detail projection.
- Resolve all joins by stable IDs and issued revision lineage. Never use names or current editable pricing as financial sources.
- Snapshot the prepared details in an immutable request revision, with source digest/time. Validate missing required beneficiary/bank data on submission; optional metadata remains nonblocking and explicit.
- Detect source or bank changes before submission and payment use. Preserve old snapshots and require explicit refresh/review or a successor revision for changed beneficiary details. Do not log sensitive account values or add them to generic audit metadata.
- Add additive persistence support and compatibility tests for older records. Keep schema changes synchronized with runtime validation, API types and OpenAPI; no live backfill.

Acceptance: AC2, AC6 and AC7; preparation/detail permissions prevent unrelated identity or banking disclosure.

## 3. Backend exact-gross and deferred-authorization workflow

Owner: same backend slice, to avoid overlapping service/model writes. Depends on tasks 1 and 2.

Affected areas: request service/domain, submission model, reservations/settlement helpers, canonical payment projections/transactions and replacement consumers only as needed.

- Derive and enforce the exact selected milestone gross from its issued schedule. Reject tampered values, duplicate active requests and requests against settled/invalid milestones.
- Permit complete new schedule-based requests to submit before net authorization, while preserving current source, actor, date/reason and vendor/bank checks.
- Keep review/return/reject available under existing authority. Approval and payment require current Finance authorization and payment readiness; introducing authorization alone must not force Procurement to change gross or resubmit an otherwise current request.
- Calculate new request payable balances and completion from the authorized cash obligation. Preserve deductions, retention, reservations, reversals/replacements and vendor acknowledgement. Maintain immutable legacy cash ceilings and approved-unpaid settlement behavior.
- Keep transaction/CAS/idempotency boundaries across save, submission, approval and payment. A retry after partial save/submit success must reuse the existing draft/revision safely.
- Add domain and replica-set coverage with two unequal projects/orders, concurrent/replayed commands, bank/source changes, missing authorization, later authorization, reductions, partial payments and legacy coexistence.

Acceptance: AC3–7; direct backend requests cannot bypass fixed gross, Finance authorization or cash ceilings.

## 4. Frontend preparation drawer and approval detail

Owner: frontend slice. Depends on task 1's settled DTOs; integration depends on tasks 2 and 3.

Affected areas: `MilestonePaymentRequests.tsx`, API/types, scoped request CSS and focused panel components; `SuperAdminMilestonePaymentRequests.tsx` and Finance detail/replacement views where new values or snapshots must be displayed. Reuse existing `Drawer`/overlay behavior; avoid global drawer changes unless necessary and regression-tested.

- Replace inline preparation with a right-side 60vw desktop drawer, full-width narrow layout, scrollable body and sticky actions.
- Group fields according to the PDF: order/project, Lisno buyer, assigned vendor, bank details, delivery, issued items/totals, full payment schedule, terms and actual approval history. Do not generate PDF placeholders, signatures or another PO number.
- Show exact selected milestone percentage/gross read-only. Clearly distinguish authorization pending, payable net, paid, reserved and remaining cash. Keep planned date and request reason editable.
- Provide Save draft, Submit for approval and Close/Cancel. Preserve unsaved changes, focus trapping/return, Escape behavior and accessible table/field labels. Protect busy operations from duplicate submission.
- Implement save-then-submit orchestration with stable idempotency keys and retained state on failure. Refresh source/bank data only through an explicit reviewed action; never overwrite edited state silently.
- Display the frozen snapshot in authorized approval/payment detail views. Bank data must not enter broad list rows, URLs or client-side logs.
- Add rendered interaction/accessibility tests for prefill, exact amounts, missing data, no-authorization submission, approval/payment blockers, refresh conflicts, retry, cancellation and legacy display.

Acceptance: AC1–4, AC6 and AC7; responsive behavior and labels follow backend authority.

## Parallel ownership

After task 1 settles contracts, Mode A can run backend tasks 2–3 and frontend task 4 concurrently. One backend writer owns all overlapping backend financial/model files; one frontend writer owns frontend files. Primary owns shared re-exports/contracts and documentation, coordinating contract changes before consumers diverge. Writers must preserve initial dirty work and announce any required ownership expansion. Mode B runs the same slices inline sequentially.

## 5. Integrated financial, privacy and workflow review

Owner: primary; use `integrity_reviewer` in Mode A after writers finish.

- Trace exact gross through proposal/revision/submission and authorized cash through approval, payment and acknowledgement. Reconcile deductions, reservations and replacements across unequal projects.
- Verify pending-before-authorization requests cannot bypass authority or strand settlement after authorization. Confirm no second order/commitment is created.
- Review legacy discriminator defaults and downgrade safety, immutable approval history, beneficiary changes, stale versions, idempotency and actual actor audit identity.
- Check preparation/detail permissions and broad-list exclusion of bank data. Confirm PMC and mixed-order routing remain unchanged.
- Resolve findings before final verification. Re-review any material corrective changes.

## 6. Final verification and handoff

Owner: primary; use `verification_runner` in Mode A after integrity review.

- Backend focused suites: milestone request domain and replica-set tests, procurement payment domain/replica-set tests, vendor request/acknowledgement tests and relevant PMC regression tests. Add preparation/snapshot contract tests where needed. Use replica-set transactions without weakening concurrency semantics.
- Frontend focused suites: milestone requests, lifecycle payment panels, Super Admin Purchase Orders/milestone approval, Finance payment controls, PMC panel and any modified shared drawer tests.
- Run backend/frontend `npm run typecheck` and `npm run build`. Run route-operation/OpenAPI checks if endpoint contracts change. Broaden checks based on actual shared impact, not by default; compare existing failures against preserved baseline evidence.
- Synthetic browser QA at desktop and narrow widths: open 60% drawer, inspect prefilled template fields, submit without net authorization, verify approval/payment remain blocked until authorized, inspect snapshot detail, and check explicit refresh and retry. Use fake bank data and no real submissions or payments.
- Run `git diff --check` and `git status --short`. Clean temporary QA assets and report ignored build outputs. No lint script exists.
- Update these documents with exact checks/results, affected files, compatibility constraints, known failures and unrun checks. Report no deployment, live migration or financial mutation. Explain the new Prepare request → Submit → Finance authorization/approval flow.

## Acceptance coverage

| Criterion | Tasks | Evidence |
| --- | --- | --- |
| AC1 responsive accessible drawer | 4, 6 | Rendered keyboard/accessibility tests and browser widths |
| AC2 correct vendor/order/template fields | 1, 2, 4–6 | Scoped projection/snapshot tests and detail rendering |
| AC3 exact scheduled amount | 1, 3, 4, 6 | Rounding/tampering/settled tests and read-only UI |
| AC4 submission before authorization | 1, 3, 4, 6 | Full transactional state sequence and blocked approval/payment |
| AC5 net cash reconciliation | 1, 3, 5, 6 | Unequal projects, deductions, reservations and replacement tests |
| AC6 legacy compatibility | 1–6 | Mixed request-kind history/settlement and duplicate prevention |
| AC7 race, snapshot and privacy integrity | 1–6 | CAS/retry/bank-change and permission tests |
| AC8 verification | 5, 6 | Integrity findings, exact commands/results and limitations |


## Settled implementation contract

- New revisions use explicit `scheduled_gross_v1` semantics and a separate scheduled-gross field. Missing/legacy representation retains recorded cash-ceiling behavior. New API creation must not permit omitting a discriminator to create a fresh legacy cash request.
- The legacy persisted cash amount is zero on new-kind revisions as a fail-closed settlement sentinel; new readers use the explicit gross/payable fields. This does not make arbitrary application downgrades safe: older writers may not preserve new-kind semantics. After new-kind records exist, any downgrade requires retaining compatible reader/writer guards; no downgrade or deployment is performed here.
- A stable issued-commercial/vendor snapshot digest is separate from mutable certification/Finance assessment readiness. Submission can precede authorization; approval freezes a payable cash ceiling. Later increases require fresh review, while canonical current authorization continues to constrain all cash recording.
- Canonical opening balances and all milestone payments count toward payable calculations. Reservations constrain availability, not settlement status. Unknown authorization is not zero; zero cash due must not invent vendor acknowledgement. Retention is not deducted twice.
- Bank-bearing preparation/detail projections are scoped and authorized; list responses remain bank-free. Vendor dependency fencing protects snapshot validation against concurrent beneficiary updates, without making the epoch itself part of the snapshot digest.
- Frontend uses existing ContextPanel/Drawer with scoped 60vw styling. Active-order visibility must be propagated because drawer portals can otherwise escape hidden visited-order containers.


## Implementation and verification record

Implemented on 2026-12-14 in approved Mode A. No remaining confirmed blocker in the independent integrity review. Review corrections cover unknown authorization status, reservation coexistence, zero-cash approval limits and successor revisions after immutable decisions.

Principal affected areas:
- Backend milestone request contracts, domain/model, service and preparation/reservation/settlement helpers; scoped routes, OpenAPI and route-operation fixture; request financial regressions.
- Frontend `PurchaseRequestPreparationPanel.tsx`, `PurchaseRequestSnapshot.tsx`, milestone request API/list/styles, Super Admin review, lifecycle payment details/forms and focused rendered tests.
- Existing shared contract type re-export remains authoritative. No dependencies or lockfile changes were needed.

Executed checks:
- Backend: `npm run typecheck` and `npm run build` passed.
- Backend: `npm test -- tests/procurement-milestone-payment-requests.test.ts tests/procurement-milestone-payment-requests.replica-set.test.ts tests/procurement-payments.test.ts tests/procurement-payments.replica-set.test.ts tests/vendor-payment-requests.test.ts tests/vendor-payment-requests.replica-set.test.ts tests/route-operation-registry.test.ts --maxWorkers=1 --hookTimeout=120000 --testTimeout=30000`: 97 passed, 4 failed. All six financial suites passed (54/54). Four registry failures match preserved baseline: nine unrelated inspector/escalation manifest rows and permission count 286 versus 284. The six added scoped GET operations match their fixture.
- Backend final test extension: `npm test -- tests/procurement-milestone-payment-requests.replica-set.test.ts -t 'caps approved cash' --maxWorkers=1 --hookTimeout=120000 --testTimeout=30000`: 1 passed, 16 skipped. Covers increased net requiring a successor revision, fresh approval and remaining settlement.
- Frontend: `npm run typecheck` and `npm run build` passed. Existing bundle chunk warning above 500 kB remains.
- Frontend: `npm test -- src/features/procurement/MilestonePaymentRequests.test.tsx src/features/procurement/PurchaseRequestPreparationPanel.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx src/features/procurement/SuperAdminPurchaseOrdersPage.test.tsx src/features/finance/ProcurementPaymentControls.test.tsx src/features/pmc-payments/PmcPaymentsPanel.test.tsx`: 77 passed across six suites.
- Synthetic Chromium: desktop panel 864px on 1440px viewport; narrow panel 390px on 390px viewport; no document overflow. Exact ₹74,340 submission before Finance authorization, missing-bank submission block and dirty-close preservation passed. Rendered tests cover approval detail readiness and immutable revision creation. Temporary harness, screenshots and browser artifacts were removed; only temporary harness favicon 404 was observed.
- `git diff --check` passed. Initial dirty paths and original relevant untracked files were preserved under `/tmp/lisno-preparation-*` for comparison.

Limitations and hygiene:
- Full repository suites, mobile/OCR checks and backend PMC suite were not rerun for this bounded change. Frontend PMC regression is included; PMC behavior was not modified.
- No lint script exists. Registry suite is not fully green because of the confirmed baseline failures above.
- Logs reside under `/tmp/prep-backend-*.log` and `/tmp/prep-verification-*.log`; builds create ignored `backend/dist` and `frontend/dist` outputs.
- No real request, approval, payment, email, migration/backfill, commit, deployment or production mutation was performed. No downgrade is supported without retaining compatible readers/writers for the new request kind.
