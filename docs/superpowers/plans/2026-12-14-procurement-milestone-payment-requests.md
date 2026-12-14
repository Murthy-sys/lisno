# Non-PMC Procurement milestone payment requests: implementation plan

Date: 2026-12-14
Status: Implemented locally in Mode A; integrated verification complete with confirmed pre-existing failures documented below. Not deployed.

Approved specification: [Procurement milestone payment requests](../specs/2026-12-14-procurement-milestone-payment-requests-design.md). User approved the non-PMC-only revision and task plan, then selected Mode A.

## Outcome and boundaries

For eligible non-PMC work: Procurement raises one request per saved milestone → Super Admin decides in Purchase orders → Finance or authorized Super Admin records settlement → matching vendor acknowledges each receipt. Keep one original purchase order and the canonical payment ledger.

PMC is excluded from the new initiation, queue, approval and payment gate. Preserve its existing screens, APIs, reservations, approvals and receipt behavior. No deployment, commit, seed, backfill, real approval/payment, email or production mutation is included.

## Evidence and implementation decisions

- `services/pmc-client-payments/source.ts` resolves issued routing from approved estimate lines; `classificationAvailable`, `hasPmc`, `mixed`, revision IDs and digest already exist. Eligibility must use authoritative saved scope. Do not infer non-PMC from a missing UI label or zero client allocation. Conservatively exclude mixed orders and project scope containing PMC from this enhancement; preserve their current path. Confirm the project-wide classification source before writing the eligibility helper. Unknown classification cannot enter the new request flow.
- Add a dedicated Procurement milestone request aggregate and immutable revision/decision records. This avoids changing the origin and personal recipient rules of `VendorPaymentRequest`. Reuse canonical evidence, payments and vendor acknowledgements; do not add another ledger.
- `procurement-payments/transactions.ts` already records immutable transactions, allocation balances, evidence and replacements. Add an optional Procurement request/revision link, mutually exclusive with a vendor-request link, and enforce the new gate within the existing transaction/fence.
- `vendor-payment-requests/settlement.ts` currently reserves vendor requests. Centralize only the shared reservation calculation needed to account for both origins in eligible non-PMC scope. Preserve PMC and vendor-origin decision permissions.
- `SuperAdminPurchaseOrdersPage.tsx` handles original PO decisions. Add a separate milestone-request section; never send tender awards through the individual PO approval endpoint, which rejects tender-managed orders.

### Financial and compatibility contract

- Snapshot saved milestone basis points, gross obligation, order/revision/digest, vendor/project IDs, planned date and requester. Store money in integer paise. Keep gross approval ceiling and current authorized cash payable explicitly separate.
- Reserve requests in a consistent cash unit: use the currently authorized net outstanding for the cash ceiling, bounded by the saved gross scope. Missing authorization permits preparation but not submission/reservation/payment. Revalidate authorization and source under the shared fence before submission, decision and settlement. An increased payable needs a revised request and new approval; a reduced payable never permits spending the old larger ceiling.
- Available cash is canonical authorized outstanding less other active unpaid reservations, without subtracting the same linked payment twice. Returned/rejected requests release reservations; approved and submitted requests reserve their unpaid cash ceiling. Cross-origin conflicts produce an explicit blocker, never duplicate a reservation for the same obligation.
- Apply the gate to new ordinary payments on eligible issued non-PMC orders, including previously issued orders with unpaid balances. Existing cash/opening reconciliations reduce the amount requestable; no retrospective approvals or data backfill. Audit found that already-approved vendor requests have no release operation. The user clarified during implementation that approved requests should remain payable: preserve settlement of requests approved before an explicit server-owned activation boundary, with original Finance permissions and reservation accounting. New requests and later approvals cannot acquire this exception. Pending conflicting vendor requests use their existing rejection operation; never transfer reservations or fabricate decisions.
- Historic read/receipt/reversal remains available. A replacement without the new link is allowed only as a bounded correction of an actual historical reversed transaction, preserving original order, milestone, amount ceiling and lineage. It cannot add fresh cash beyond that correction. New linked replacements retain their approved request/revision. Retention and post-signoff conditions remain additional gates.
- No client-supplied legacy/bypass flag. No persisted migration is planned. Do not deploy partially integrated code; rollback after real requests exist would need a separate data-aware operational plan.

## Dependency-ordered tasks

Only one parent task is in progress at a time. Each task records checks and remaining issues here during execution.

### 1. Baseline, eligibility and shared contract

Owner: primary agent. Dependencies: approved plan and execution choice. Acceptance criteria: AC1, AC3, AC7, AC8.

- Capture dirty-path set and relevant existing diffs to temporary files before writers begin. Review prior finance/approval changes and preserve them.
- Trace project classification, issued source, authorization, request reservations, canonical payment entry routes, vendor acknowledgement and query keys. Confirm every payment entry point subject to the new gate.
- Freeze request DTOs, lifecycle transitions, revision/version and idempotency semantics, eligibility response, cash/gross labels, permission operations, endpoint inventory and error codes before parallel implementation.
- Add regression fixtures for two unequal non-PMC projects, separate Procurement/Finance/vendor identities and multiple Super Admins, plus PMC, mixed and unknown classifications.
- Resolve existing vendor-request release handling using established operations. If current code cannot support the approved compatibility rules without changing PMC or product scope, document the concrete conflict before changing the contract.

### 2. Request persistence, lifecycle and authorized APIs

Owner: backend slice. Depends on task 1. Acceptance criteria: AC1–3, AC6–8.

Areas: new backend request model/domain/contracts/service/routes/OpenAPI files; `domain/route-operations.ts`, route registration and authorization inventory; focused request tests.

- Implement draft, submit, immutable revision, approve, reject and return transitions with actual actor IDs, reasoned changes, scoped reads, audit and optimistic concurrency.
- One active request per issued revision/milestone; database uniqueness plus shared order fence and idempotency protect retries and races. Preserve past decisions after revisions.
- Server validates non-PMC eligibility, issued/current source, saved schedule, authoritative amounts and reservation availability. Separate Procurement submit from Super Admin decision authority; Finance has no new approval authority.
- Provide paginated/scoped queue and detail projections with explicit readiness, empty/error states and current financial facts. Include receipt summaries from canonical transaction/acknowledgement data.

### 3. Canonical settlement integration and compatibility

Owner: backend slice, sequential with task 2 wherever files overlap. Depends on task 2. Acceptance criteria: AC3–8.

Areas: `domain/procurement-payments.ts`, payment contracts/model, `services/procurement-payments/transactions.ts`, projection/history, vendor-request settlement integration and relevant route validation.

- Enforce approved request/revision linkage for new eligible non-PMC cash recording through every existing entry route. Permit Finance and authorized Super Admin; reject Procurement recording in this flow.
- Coordinate both request origins under the same transaction fence; preserve existing source digest semantics and PMC branches. Validate exactly the linked milestone, source, current authorization, outstanding ceiling, evidence and reference.
- Support partial settlement, reversal, bounded legacy corrections and linked replacements without altering receipt history. Recompute request payment/acknowledgement summaries from effective transactions.
- Keep retention and completed-project restrictions intact. No duplicated expenses, PO commitments, acknowledgements or automatic next-milestone approval.

### 4. Procurement, Purchase orders and Finance interfaces

Owner: frontend slice. Depends on frozen task 1 contracts; can develop against agreed fixtures alongside tasks 2–3. Acceptance criteria: AC1–5, AC7–8.

Areas: Procurement issued-order/milestone entry, new request API/components, `SuperAdminPurchaseOrdersPage.tsx`, `Finance/ProcurementPaymentControls.tsx` under its actual lowercase feature directory, lifecycle `PaymentsPanel.tsx` and relevant payment forms/types/tests.

- Procurement selects a saved eligible milestone, sees percent/gross/net/paid/reserved/remaining and planned date, prepares/submits a request, and sees review/settlement/receipt states.
- Purchase orders includes a distinct milestone queue/detail with approve/reject/return, mandatory reasons where applicable, source freshness and safe duplicate submission handling.
- Finance and Super Admin see approved requests with partial/full payment options and canonical evidence/reference inputs. Read-only actors see accurate blockers; pending requests never offer payment.
- Keep request deep links scoped to exact project/order/request. Invalidate queue, detail, project payment summaries and receipt queries after relevant mutations; stale conflicts refresh without discarding a reasoned editable draft silently.
- Reuse existing vendor receipt actions. Show paid versus acknowledged accurately for multiple receipts and reversals. Add no new PMC controls or changed PMC copy/routing.
- Verify keyboard access, labels, focus, narrow-screen layout, loading, empty, failed and stale states. No new design library or dependencies expected.

### 5. Integration and integrity review

Owner: primary agent; Mode A uses `integrity_reviewer` after writers finish, Mode B reviews inline. Depends on tasks 2–4. Acceptance criteria: all.

- Inspect complete diff and end-to-end contract alignment, all direct record routes, permission matrix, immutable revisions, transaction boundaries, cross-origin reservations and gross/net reconciliation.
- Confirm classification excludes PMC/mixed scope and does not mutate existing PMC behavior. Review legacy replacement limits and stale authorization handling as explicit bypass risks.
- Check shared files against baseline; reconcile findings and update focused tests before final verification.

### 6. Final verification and handoff

Owner: primary agent; Mode A uses `verification_runner` after review fixes, Mode B verifies inline. Depends on task 5. Acceptance criteria: AC1–9.

- Run new request unit/route and replica-set suites. Cover all transitions, repeated requests/decisions/recording/acknowledgement, races, stale revision, unauthorized actor, unissued order and wrong project/vendor.
- Run existing backend suites: `procurement-payments.test.ts`, `procurement-payments.replica-set.test.ts`, `vendor-payment-requests.test.ts`, `vendor-payment-requests.replica-set.test.ts`, `vendor-payment-checks.test.ts`, `vendor-payment-checks.replica-set.test.ts`, `pmc-client-payments.replica-set.test.ts`, `pmc-execution-payment-gate.test.ts` and affected PO/authorization suites.
- Run affected frontend request, Purchase orders, Finance controls, payment panel and vendor receipt rendered tests. Browser-test the complete synthetic non-PMC journey at desktop and mobile widths; separately exercise unchanged PMC UI/payment eligibility.
- Run `npm run typecheck` and `npm run build` in backend and frontend. Broaden tests for any shared-contract changes; audit native consumers and run relevant native checks only if impacted. There is no repository lint script.
- Run `git diff --check` and `git status --short`. Report exact commands, results, baseline failures, unrun checks and generated temporary paths. Clean only task-owned temporary artifacts. Do not claim deployed or fully verified when checks remain blocked.

## Parallel ownership and execution

- No subagents before execution-mode choice. Mode B completes all tasks inline.
- In Mode A, task 1 remains primary-owned; after contract freeze, backend tasks 2–3 and frontend task 4 can progress independently on non-overlapping paths. Backend owns backend implementation/tests; frontend owns frontend implementation/tests. Primary owns durable documents, shared contract decisions and integration.
- Do not assign dirty paths until their existing edits are understood. Tell each writer others share the worktree and not to revert unrelated edits. Contract changes must return to the primary before consumers diverge.
- Review and final verification run sequentially after all writers finish, not against a transient shared worktree.

## Acceptance evidence map

| Specification criterion | Planned evidence |
| --- | --- |
| AC1 saved percentage, source and amount | 20% of ₹3,71,700 = ₹74,340 gross; authorized net and unequal-project fixtures; Procurement rendered test |
| AC2 Purchase orders review | Scoped queue/detail API and Super Admin decision interaction tests |
| AC3 payment gate | Direct API matrix for pending/rejected/returned/stale/unissued/missing-link and valid approval |
| AC4 bounded settlement | Replica-set partial/concurrent/cross-origin cash and authorization tests; Finance UI |
| AC5 vendor receipts | Matching-vendor acknowledgement and multi-receipt status tests; no cash duplication |
| AC6 immutable/retry/reversal behavior | Unique active request, CAS/idempotency, concurrent decisions, reversal/replacement regression tests |
| AC7 PMC and history preservation | PMC/mixed/unknown exclusion; unchanged PMC suites; prior cash and legacy correction tests |
| AC8 isolation and reconciliation | Unequal projects and asymmetric identities; actual actor audits and allocation reconciliation |
| AC9 verification | Integrated focused suites, type/build checks, browser evidence and hygiene report |

## Implementation and verification record

All six tasks completed. Backend, frontend and regression-test writers owned separate paths. Independent integrity review identified and resolved stale request forms, switching-request form carryover, replacement revision recovery, request audit lineage and fully settled amendment handling. Final verification ran after writers stopped.

Principal implementation decisions:

- Dedicated request, revision, submission, decision and activation models; one original PO and canonical cash ledger.
- Approved estimate snapshots and issued scope determine non-PMC eligibility. PMC/mixed projects retain their existing flow; unknown classification blocks new payments explicitly.
- Project activation snapshots existing approved vendor request IDs transactionally. Those approvals remain payable through their original Finance path; new non-PMC vendor requests cannot bypass Procurement/Super Admin.
- Request amendments preserve lifetime paid cash and immutable decisions, require a new approval, and pause old payment authority. Fully settled requests cannot be changed into an unpayable draft. Replacements preserve the original payment link and review the same request's current approved revision.
- Existing payment source digests remain compatible. Selected-milestone readiness does not wait for future milestones to be certified. All settlement still checks current net authorization, remaining cash, reservations, retention and project conditions.
- No dependencies or lockfiles changed. No PMC-specific source files or native payment workspace changed.

Principal affected areas: `backend/src/services/procurement-milestone-payment-requests.service.ts`, its eligibility/reservation/settlement modules, request contract/domain/model/routes/OpenAPI, existing canonical payment and vendor-request services; frontend `MilestonePaymentRequests.tsx`, `SuperAdminMilestonePaymentRequests.tsx`, `MilestonePaymentReplacementReview.tsx`, `SuperAdminPurchaseOrdersPage.tsx`, lifecycle payment panels/forms and the shared request contract re-export. Related registration and regression-test files were updated.

### Exact integrated checks

Backend, exit 0: 9 suites / **64 tests passed**:

```sh
npm test -- tests/procurement-milestone-payment-requests.test.ts tests/procurement-milestone-payment-requests.replica-set.test.ts tests/procurement-payments.test.ts tests/procurement-payments.replica-set.test.ts tests/vendor-payment-requests.test.ts tests/vendor-payment-requests.replica-set.test.ts tests/vendor-payment-checks.test.ts tests/vendor-payment-checks.replica-set.test.ts tests/pmc-execution-payment-gate.test.ts --maxWorkers=2 --hookTimeout=120000
```

Frontend, exit 0: 6 suites / **84 tests passed**, including rendered interactions and accessibility:

```sh
npm test -- src/features/procurement/MilestonePaymentRequests.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx src/features/procurement/SuperAdminPurchaseOrdersPage.test.tsx src/features/finance/ProcurementPaymentControls.test.tsx src/features/vendor/VendorPaymentRequestInbox.test.tsx src/features/vendor/VendorPaymentChecks.test.tsx
```

Backend and frontend each passed `npm run typecheck` and `npm run build`. `git diff --check` passed, and final status was recorded. The frontend build retains its existing chunk-size warning above 500 kB.

Baseline comparison, exit 1: **63 passed / 15 failed**, with exact failing test names matching the starting-worktree baseline and no additional failures:

```sh
npm test -- tests/pmc-client-payments.replica-set.test.ts tests/route-operation-registry.test.ts --maxWorkers=1 --hookTimeout=120000
```

- Eleven existing PMC tests fail at vendor access/readiness checks. A temporary reconstruction using HEAD plus the initial tracked diff and pre-existing files reproduced 11 failures / 20 passes before these changes.
- Four existing registry tests fail on normative/workflow/manifest inventory and permission-count expectations. The same baseline reconstruction reproduced 4 failures / 43 passes. New request operations are included in their expected rows.
- Therefore the entire repository is not claimed green. Full repository suites, mobile and OCR were not run; no native consumer changed. There is no lint script.

Browser verification used the real components with a temporary synthetic transport: Procurement draft → submit → Super Admin approval → Finance payment with evidence/reference → matching vendor acknowledgement → Procurement shows Vendor acknowledged. The record payload included the exact request ID. At 390px and 1440px, document width matched viewport width. The PMC variant omitted the new request panel and retained the existing payment control. Final browser console had zero errors/warnings. Temporary harness/auth fixture adjustments were isolated to QA files, then removed.

Logs retained under `/tmp/lisno-milestone-final-{backend-tests,frontend-tests,backend-typecheck,backend-build,frontend-typecheck,frontend-build,baseline-comparison}.log`; baseline logs are `/tmp/lisno-milestone-pmc-baseline.log` and `/tmp/lisno-milestone-route-registry-baseline.log`. Initial worktree evidence is `/tmp/lisno-procurement-milestone-initial-status.txt` and `/tmp/lisno-procurement-milestone-initial.diff`; final status is `/tmp/lisno-milestone-final-clean-status.txt`.

Ignored `backend/dist` and `frontend/dist` build output remains. Task-owned browser harness, screenshots and temporary baseline copy were removed; browser and QA server stopped. No deployment, commit, migration/backfill, real request/approval/payment, vendor communication or production mutation was performed.
