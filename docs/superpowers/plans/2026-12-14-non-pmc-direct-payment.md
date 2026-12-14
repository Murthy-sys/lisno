# Direct non-PMC purchase-request payment implementation plan

Date: 2026-12-14
Status: Implemented; focused verification passed; broader baseline failures documented
Approved specification: [Direct non-PMC payment](../specs/2026-12-14-non-pmc-direct-payment-design.md)

## Intended result

Procurement submits → Super Admin OR authorized Finance approves/records payment → Vendor acknowledges. Remove duplicate certification and standalone authorization stages for this flow. Preserve issued award approvals, financial correctness and PMC behavior.

## Settled implementation approach

### Source and compatibility

- Use explicit frozen non-PMC eligibility, not project-wide classification. Expose a payment policy such as `request_approval` versus the existing certification policy, with an explicit `certificationRequired` flag. Missing classification remains a real source error.
- For eligible non-PMC orders, do not call the reviewer/certification resolver to determine payment readiness or source identity. Bind source to issued order/proposal, milestone amounts, current invoice assessment and commercial lineage. Represent certification as not required, never as fabricated certification.
- In projection and settlement, check certification IDs/tokens only when certification is required. Valid legacy non-PMC authorization remains valid if commercial/assessment lineage and monetary checks still match, even if its historical certification is missing, pending or stale. Preserve historical certificates, generations and payment records without rewriting them.
- Preserve existing PMC/mixed behavior and token semantics. Retire the newly introduced request certification UI and Admin mutation routes; keep underlying history and the ordinary certification workflow for flows where it still applies. Update route/OpenAPI fixtures consistently.

### One payment interaction, one transaction

- Reuse the canonical transaction, allocation, invoice, opening-history, date, evidence and ledger functions. Introduce a request-payment coordinator rather than duplicating monetary logic.
- Approval is explicit financial authorization. A missing authorization is not a separate button or an unconditional disabled-state blocker. On Approve only or Approve and record payment, create/reuse the appropriate authorization in the same transaction after validating submitted financial information.
- The ordinary advance case uses the issued advance amount and already-known financial state. Derive allocations from the approved request/schedule. Do not ask users to retype known milestone values. For invoice-based payments, reuse a current valid assessment/allocation or collect genuinely missing invoice/withholding/allocation information inline; never fabricate invoice data or silently assume zero withholding.
- For legacy unknown opening history, collect an explicit confirmation and amounts inline. Known history is reused. For a missing confirmed due date, use the reviewed request's planned date as the initial confirmation; never reset an existing original deadline. Changes to an established deadline retain the existing explicit reason/history rules.
- Validate the reviewed request revision, issued source, bank snapshot and starting payment-account version before applying any commands. After each internal command increments account state, refresh the in-transaction source/version for the next command; do not reuse a stale client version internally.
- Order: access/source checks → any explicitly supplied financial setup → authorization → request approval where needed → payment record. Any failure rolls back the whole operation. The receipt remains a private uploaded file available for retry, but no partial approval, authorization or payment is committed.
- Already-approved unpaid requests use Record payment and do not create a second approval. Keep approved cash ceilings, deductions, reservations, retention and prior payments authoritative. Discrepancies require review rather than silently paying the scheduled gross.

### API and role boundaries

- Extend Finance project-scoped request actions using `finance.procurement_payments.manage` and existing current Finance assignment/access checks. Super Admin continues through `procurement.lifecycle.admin_manage`. Never send Finance through Admin-only routes or expose the global Admin queue to Finance.
- Reuse Admin decision/approve-and-record paths and add corresponding Finance paths:
  - `POST /finance/projects/:projectId/milestone-payment-requests/:requestId/decision`
  - `POST /finance/projects/:projectId/milestone-payment-requests/:requestId/approve-and-record`
- Add request-scoped `POST /{admin|finance}/projects/:projectId/milestone-payment-requests/:requestId/record-payment` for an already-approved request requiring the same inline financial preparation. Existing canonical recording remains valid for already-ready requests.
- Extend action input with an optional, strictly validated financial-review object for genuinely missing setup. Existing prepared/authorized clients remain compatible when it is absent. Its exact discriminated shape will be frozen in the task-1 contract before implementation writers start.
- Detail DTO exposes authoritative action availability, known values and specifically required financial inputs. Distinguish missing user input from a hard access/source/overpayment blocker. Negative actions do not require financial preparation.
- Bind idempotency to actual actor, project, request, action and payload; serialize Admin/Finance races on request/account versions. Retain real actor audit and one payment per command.

## Dependency-ordered tasks

Keep one parent task in progress. Mode A may parallelize only the independent backend/frontend slices after task 1; Mode B performs all work inline.

### 1. Baseline and exact contract

Owner: primary. No behavior edits until this task completes.

- Capture current dirty paths, tracked diffs and copies of affected untracked files. Preserve all earlier work.
- Trace every source/readiness/settlement consumer, including retention, reservations, alerts, legacy approved requests and vendor acknowledgement. Identify required changes from removing certificate dependency.
- Freeze DTO/input shapes for inline financial preparation and action availability, operation registry entries, audience types and approval/record transaction sequence. Define handling of advance versus assessed invoice, previous opening payments and known original deadlines.
- Record the exact Finance UI entry point and project query scope. No extra product question is needed; behavior is defined by the approved specification.
- Confirm baseline failures from earlier verification separately from new failures.

Acceptance: AC1–7 contracts are complete; no writer invents fallback balances, extra approvals or a global Finance scope.

### 2. Backend direct-payment policy and commands

Owner: backend implementer, exclusive `backend/`; primary owns `shared/` contracts if changed. Depends on task 1.

Affected areas: payment source/projection/transactions, authorization model only if necessary, milestone-request domain/contracts/service/routes/OpenAPI, request preparation, permission registry, retirement of request certification routes and focused tests.

- Implement explicit non-PMC policy and remove certification blockers/assignment resolution from that policy.
- Preserve real financial source checks and compatibility with existing authorization records. Do not invent certificates or require a backfill.
- Implement shared coordinator for approve-only, approve-and-record and already-approved recording. Reuse canonical setup/authorization/payment functions within one transaction.
- Grant Finance action authority only through scoped Finance operations and service guards; synchronize `canDecide`, `canRecord` and inline-required-input DTOs.
- Retire the new duplicate request-certification action endpoints while preserving historical data and unchanged ordinary PMC/certification services.
- Tests: absent and stale certificates; missing reviewers; Admin and assigned Finance success; foreign/inactive/Procurement denial; two unequal projects; Admin/Finance races; retry and rollback after each internal stage; no overpayment; existing authorization compatibility; approved-unpaid requests; invoice deductions; unknown opening amounts; original-date preservation; real isolated vendor acknowledgement; PMC/mixed exclusion.

Acceptance: AC1–7 and backend portion of AC8–9.

### 3. Shared request list/detail payment experience

Owner: frontend implementer, exclusive `frontend/`. Depends on frozen task-1 contract; may run alongside task 2.

Affected areas: request list/detail, `AdminApproveRecordPayment` generalized for audience, request API client/types, Finance payment entry point, lifecycle payment views and focused tests.

- Remove `PurchaseRequestCertification` from this flow and delete obsolete request-specific client/components/tests as appropriate. Retain unrelated PM certification UI.
- Reuse the same list/detail payment form for Super Admin and Finance. Finance sees project-authorized requests through its existing Finance project context.
- Replace separate certification/authorization panels with one payment form: readonly requested amount, mode, transaction number, date, receipt and reason. Display conditional financial fields only when backend identifies them as required. Reuse known values.
- Present Approve and record payment, Approve only, Return, Reject and already-approved Record payment according to state and authority. Do not require both Admin and Finance approval.
- Keep Lisno styling and existing 60% desktop/full-width mobile panel. Preserve receipt, transaction ID, entered values and dirty-close guards across source refresh or failure.
- Remove obsolete instructions telling users to obtain certification or separate Admin approval before Finance can act. Invalidate actor/project-scoped request, order, Finance and vendor queries after mutations.
- Rendered tests for both roles, no certification/standalone authorization controls, minimal advance payment, conditional invoice/opening inputs, negative actions, hard financial discrepancies, scope/access changes, retry, dirty drafts, keyboard/focus and mobile layout.

Acceptance: AC1–4 and frontend portion of AC6–9.

### 4. Integrate and review

Owner: primary; Mode A uses `integrity_reviewer` after writers finish. Depends on tasks 2–3.

- Audit every remaining non-PMC certification gate, authorization comparison and payment source token. Verify the simpler UI does not leave backend-only blockers.
- Inspect actual-actor authority, Finance project isolation, transaction rollback, versions/retry, bank evidence, payable limits and immutable history.
- Verify existing pending/approved requests need no recreation or fake approvals, and only genuine missing financial information requires user entry.
- Confirm PMC/mixed routes and personal-role permissions did not broaden. Resolve findings before final verification.

Acceptance: AC1–8.

### 5. Final verification and handoff

Owner: primary; Mode A uses `verification_runner` after review fixes. Depends on task 4; tests run on stable integrated sources.

Backend focused suites:

```sh
cd backend && npm test -- tests/procurement-milestone-payment-requests.test.ts tests/procurement-milestone-payment-requests.replica-set.test.ts tests/procurement-payments.test.ts tests/procurement-payments.replica-set.test.ts tests/vendor-payment-checks.replica-set.test.ts tests/pmc-client-payments.replica-set.test.ts tests/route-operation-registry.test.ts
```

Add/replace request-authority route tests for the revised API; run relevant OpenAPI and legacy ordinary certification suites. Use a Mongo replica set. Run PMC alone if parallel startup exceeds its hook timeout; do not weaken transaction semantics.

Frontend focused suites include request list/detail, revised combined payment form, milestone requests, lifecycle payments, Finance entry point and any new conditional-financial-input tests. Remove obsolete certification-component tests only with the retired component; retain tests proving certification is absent for non-PMC.

Run `npm run typecheck` and `npm run build` in both workspaces; `git diff --check` and `git status --short`. Use synthetic browser data for Admin and Finance payment actions at desktop/mobile sizes, including enabled primary action, retained receipt on retry, success awaiting acknowledgement and no extra certification step. Do not record a real payment.

Trace results to all acceptance criteria. Record exact commands, failures and baseline attribution in this plan. Earlier broad verification had pre-existing route inventory/OpenAPI and vendor access fixture failures; do not hide them or label a partially green suite fully passing. Full-suite expansion depends on changes/risk. No lint script exists.

Report changed behavior/files, validation, unrun checks and limitations. No dependencies are expected. Do not stage, commit, deploy, migrate, seed, backfill, send messages or mutate live project/payment data. Clean up owned temporary browser artifacts; preserve unrelated files.

## Rollback and compatibility

No live migration is planned. Preserve all historical approval/certification/payment records. New financial records must use compatible canonical representations where feasible. If additive fields are necessary, old missing fields retain their defined legacy meaning. Reverting code must not erase recorded payments or treat paid requests as unpaid; document any version compatibility restriction before implementation is finalized.

## Approval boundary

Task plan only. After approval, request execution mode A or B. No implementation starts before that selection.


## Frozen contract and ownership (implementation task 1)

Baseline saved to `/tmp/lisno-direct-payment-initial-status.txt`, `/tmp/lisno-direct-payment-initial.diff`, `/tmp/lisno-direct-payment-untracked/`. Read-only backend/frontend audits complete.

`MilestoneRequestDetail.paymentReview`:
- policy: request_approval; expectedPaymentVersion; sourceDigest; requestedAmountPaise; hardBlockers (code/message).
- requirements: opening boolean; authorization reuse/advance/invoice; invoiceAssessment boolean; invoiceAllocations boolean.
- openingMilestones: milestoneId/name/maximumPaise/knownPaidPaise nullable.
- assessment: existing InvoiceAssessmentDto or null.
- authorizationAllocations: milestoneId/name/grossPaise nullable/withholdingPaise nullable.
- actions: approve/approveAndRecord/record booleans. These describe authority/hard-state eligibility; conditional financial inputs remain separate.

Approve-only, combined and record-only accept expectedPaymentVersion/requestRevisionId and optional financialReview:
- opening: confirmed:true, reconciliationId, evidenceIds, balances[{milestoneId,amountPaise}]. Historical evidence uses purpose payment and this stable reconciliationId, never the transaction receipt's entity.
- advanceWithholdingPaise: explicit amount including explicit zero, only when advance authorization is missing. Gross is derived from the issued advance.
- invoiceAssessment: existing InvoiceAssessmentInput excluding idempotencyKey; derive the nested key from the outer command. Retain expectedVersion and actual evidence/reference fields.
- invoiceAllocations: [{milestoneId,grossPaise,withholdingPaise}], only when missing/unambiguously unavailable. Server computes net and validates exact reconciliation to the assessed invoice.

Reject/Return do not need financialReview. Already-ready legacy callers may omit optional preparation; retain their validated source/version behavior. For direct-policy actions use the current review digest, preserving the stored historical digest. Legacy compatibility checks use immutable request commercial fields and Submission.authorizationId/financial lineage rather than certificate-derived digest equality; absent historical proof must not be fabricated.

Approval-only returns the updated request. Combined and record-only return {request,transactionId}. Retain exact requested cash validation for combined payments. Existing reviewed net-difference settlement remains explicit; do not silently change scheduled gross or introduce arbitrary partial requests.

Finance uses the project-scoped request list in ProcurementPaymentControls; Admin retains the global list. Shared list/panel/form accepts audience and project scope; Finance must never fall back to the global Admin endpoint. Hide duplicate setup actions for direct-policy orders in PaymentOrderDetail and remove obsolete certification actions in the ordinary PM vendor projection/commands for these orders too. Preserve history and PMC behavior.

Backend writer owns backend/ including contracts, transaction refactor and tests; frontend writer owns frontend/. shared/ re-export needs no change currently; primary owns docs, shared integration if required and final reconciliation. Independent writers may now proceed.


Contract refinement: PaymentOrder exposes paymentPolicy request_approval/certification and certificationRequired. paymentReview additionally exposes recordAmountPaise nullable for an already-approved request's exact remaining reviewed cash obligation. It is not an arbitrary partial amount: if reservations or other constraints leave less available cash, block and explain rather than shrinking the payment. UI shows the requested gross and any explicit deductions/prior payments alongside the fixed amount to record. Combined approval/payment still requires the exact requested amount.

Legacy compatibility refinement: when an otherwise identity/amount-compatible historical request lacks stored authorization proof, expose requirements.legacySource and require explicit financialReview.legacySourceConfirmed. Persist an immutable current financial-review record tied to the request revision, source, authorization and actual actor in the same transaction. Never rewrite old approval/submission history or infer consent. Revalidate source and cash limits at execution, including record-only requests.

## Browser verification (synthetic data)

Completed local browser interaction checks on the shared real components with intercepted synthetic API responses, not live project data:
- Admin missing advance authorization: explicit zero withholding, fixed ₹74,340, payment reference/date/reason/receipt. A simulated 503 retained receipt/reference; retry reused the same idempotency key and reached paid awaiting vendor acknowledgement.
- Finance: project-scoped request and payment routes only; one combined payment POST, no Admin route or certification action.
- Already-approved unpaid Admin request: one record-payment POST, no repeated approval; entered form remained mounted and reached awaiting vendor acknowledgement.
- Drawer width 864px at 1440px desktop (60%); 390px at 390px mobile; no document horizontal overflow. Mobile screenshot visually inspected.
- Temporary harness output/playwright/direct-payment and screenshots are QA artifacts to remove at final cleanup. One intermediate browser assertion matched a hidden filter option instead of the success heading; corrected to role=heading and verified the actual successful state. HMR interrupted earlier attempts while writers were active; final interaction checks ran against frozen frontend sources.

## Integration and integrity review

Tasks 1–5 complete. Independent integrity review found no remaining defects after two corrections: fixed server-derived amount for approved unpaid requests needing inline setup, and current bank/preparation binding for legacy review. The latter adds currentSnapshot/currentPreparationDigest to paymentReview and legacyPreparationDigest to financialReview, with explicit confirmation reset when current details change. Historical records remain unchanged.

The transaction rollback tests exposed Mongoose embedded-schema version metadata during aborted financial preparation. Four strict embedded schemas now explicitly disable versionKey; account business-version/CAS fields and top-level persistence are unchanged.

Acceptance trace: AC1–3 direct policy/actor/project tests and route tests; AC4 conditional financial form/rendered tests; AC5 replica race/rollback/idempotency and exact monetary tests; AC6 legacy source/bank re-review, record-only and acknowledgement tests; AC7 policy exclusion plus existing PMC regression lane; AC8 rendered interactions and synthetic browser width/retry checks; AC9 final verifier results below.

## Final verification commands and evidence

- Backend payment slice: `cd backend && npm test -- tests/procurement-milestone-payment-requests.test.ts tests/admin-payment-authority-routes.test.ts tests/procurement-milestone-payment-requests.replica-set.test.ts tests/procurement-payments.test.ts tests/procurement-payments.replica-set.test.ts tests/vendor-payment-checks.replica-set.test.ts`. Final integrated rerun: 64/64 passed in 6 suites. Initial broader failures were obsolete non-PMC certification assertions and legacy fixtures lacking original Submission/authorization evidence. Corrected only these fixtures/assertions, preserving financial, receipt and date checks; the two affected suites then passed 21/21. No production relaxation was made.
- Backend boundaries: `cd backend && npm test -- tests/route-operation-registry.test.ts tests/project-manager-openapi.test.ts tests/project-manager-vendors-quality.test.ts tests/project-manager-vendors-quality.replica-set.test.ts`: 65 passed, 6 pre-existing failures. Four route inventory/count expectations differ for unrelated inspection operations; PM OpenAPI contains the two existing inspection paths; PM vendor copy expects Managed by Finance instead of Payment routing needs reconciliation.
- PMC: `cd backend && npm test -- tests/pmc-client-payments.replica-set.test.ts`: 20 passed, 11 pre-existing failures. Failure names and ApiError/AssertionError lines match `/tmp/lisno-admin-authority-pmc-baseline.log` from the reconstructed pre-task baseline exactly. No new PMC failure identified.
- Frontend: `cd frontend && npm test -- src/features/procurement/AdminApproveRecordPayment.test.tsx src/features/procurement/PurchaseRequestList.test.tsx src/features/procurement/PurchaseRequestPreparationPanel.test.tsx src/features/procurement/MilestonePaymentRequests.test.tsx src/features/finance/ProcurementPaymentControls.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx src/features/project-manager/PMOperationsPanel.test.tsx`: 84/84 passed. Two initial old-form assertions were updated while retaining request-switch reset and Return safety checks.
- `npm run typecheck` and `npm run build` in both backend and frontend: passed. Frontend retains its existing large-chunk warning; no dependency or lockfile change.
- `git diff --check`: passed. Final status captured at `/tmp/lisno-direct-payment-final-status.txt`; initial dirty work preserved.

Logs: `/tmp/lisno-direct-payment-final-*.log`. Build outputs remain ignored under backend/dist and frontend/dist. Synthetic QA harness, screenshot and owned browser session files were removed; browser/Vite processes stopped. No live project/payment mutation, migration/backfill, seed, commit, push, deployment or external communication occurred. Full repository/mobile/OCR suites were not run; relevant regression suites and browser checks were used. No lint script exists.

Final totals: backend relevant suites 149 passed and 17 confirmed pre-existing failures; frontend 84/84 passed. The final payment slice passed 64/64. Both workspace typechecks/builds and final diff hygiene passed. No unresolved new implementation defect was identified; broader baseline failures remain as documented above.
