# Order-scoped non-PMC payment approvals task plan

Date: 2026-12-14
Status: Approved on 2026-12-14; Mode A implemented locally; integrated verification complete with recorded baseline failures
Specification: [Order-scoped non-PMC payment approvals](../specs/2026-12-14-order-scoped-non-pmc-payment-approvals-design.md), approved by the user on 2026-12-14.

## Execution boundaries

Correct non-PMC order eligibility within projects containing separate PMC orders. Preserve PMC and mixed-line order behavior, immutable financial history, budget/release gates and existing authority. No live data changes, approvals, payments, migration execution, deployment or commits. Keep one parent task in progress. Execution mode follows plan approval.

## 1. Establish baseline and order-scoped contract

Owner: primary agent. Dependency: execution-mode selection.

- Capture dirty paths and relevant target diffs. Reconcile earlier milestone-request and selected-role changes before assigning ownership; preserve unrelated work.
- Trace all callers of `milestoneRequestEligibility`, payment routing resolution, activation/grandfathering, request-required flags and reservation/settlement checks.
- Define eligibility by stable project/order identity and current issued revision. Reuse the existing routing resolver and approved source lineage. Distinguish fully non-PMC, fully PMC, mixed-line and unknown orders.
- Decide project-list aggregation and order-keyed caching. Specify legacy activation compatibility before writing code: existing approved unpaid requests must settle, while new non-PMC requests cannot bypass Procurement. Preserve existing immutable activation records; any extension must be additive and transactionally idempotent, not a live backfill.
- Record any needed DTO/schema extension before parallel work. Primary owns shared contracts and documentation. If evidence requires material scope changes, update the specification at its approval boundary.

Acceptance: specification AC1–5 have traced authoritative paths and a settled compatibility contract; no project-wide inference remains in the proposed eligibility decision.

## 2. Implement authoritative backend routing and compatibility

Owner: backend slice. Depends on task 1.

Affected areas:

- `backend/src/services/procurement-milestone-payment-requests/eligibility.ts`
- `backend/src/services/procurement-milestone-payment-requests.service.ts`
- Request settlement/reservation helpers where required by the traced contract.
- `backend/src/services/procurement-payments/projection.ts`
- `backend/src/services/vendor-payment-requests.service.ts` and its projection.
- Activation persistence/contracts only if task 1 demonstrates a necessary compatible extension.

Tasks:

- Replace project-wide eligibility with order-specific decisions in list/detail/opportunities and every mutating path. Aggregate project queues across eligible orders; scope caches by project/order identity.
- Keep PMC and mixed-line orders on established routes; fail unknown classification closed with explicit blockers.
- Align request-required flags, approval/payment settlement and legacy endpoint enforcement. Preserve order/milestone reservation keys, exact paise ceilings, source digests, current revisions, CAS and actor audit identity.
- Preserve approved unpaid legacy request settlement and prevent new non-PMC requests from using legacy bypasses. Test concurrent/replayed activation before accepting the implementation.
- Add replica-set and domain regressions with unequal projects and multiple orders. Include non-PMC request creation through approval, payment and acknowledgement alongside a separate unchanged PMC order.

Acceptance: AC1–5, including API-level enforcement independent of UI visibility.

## 3. Align Procurement and Finance views

Owner: frontend slice. Depends on task 1's contract; final integration depends on task 2.

Affected areas: `MilestonePaymentRequests.tsx`, `SuperAdminMilestonePaymentRequests.tsx`, lifecycle `PaymentsPanel.tsx`, related API/types if required, and their rendered tests. Inspect PMC panel integration but preserve its Client labels and actions for PMC records.

- Show non-PMC order preparation/actions in a project that also contains PMC work. Render order-specific blockers rather than a project-wide exclusion.
- Retain Procurement submission, Super Admin approval and Finance/Super Admin payment actions under existing permissions. Make the selected order/vendor and payment route clear.
- Verify mixed project lists never mislabel PMC requests as Finance or non-PMC requests as Client-paid.
- Preserve loading, empty, error and stale states, accessible action names and affected query invalidation after mutations.
- Add rendered tests for switching between differently routed orders, project-level request lists and refresh after request submission/approval.

Acceptance: AC1–4 and AC6. Backend values remain authoritative; UI must not invent readiness or payable amounts.

## Parallel ownership

After task 1 settles contracts, tasks 2 and 3 can run independently in Mode A: backend owns `backend/`; frontend owns `frontend/`; primary owns `shared/` and documentation. Writers must preserve initial dirty changes and notify the primary agent before crossing ownership boundaries. In Mode B, perform the same tasks sequentially inline. No agent may change PMC business rules to make tests pass.

## 4. Integrate and review financial integrity

Owner: primary; use `integrity_reviewer` in Mode A. Depends on completed writers.

- Review every eligibility caller, project/order cache key, activation boundary and direct payment endpoint for route leakage or bypass.
- Verify distinct identities/projects, current issued revision checks, immutable approval/payment history, approved legacy settlement, concurrent activation, payment reservations and replacement payments.
- Confirm PMC receipts and acknowledgement history are untouched and mixed-line orders retain existing behavior.
- Resolve findings before final verification; no real project submissions or payments are used to test.

## 5. Final verification and handoff

Owner: primary; use `verification_runner` in Mode A after integrity review.

- Backend focused tests: `procurement-milestone-payment-requests.test.ts`, `procurement-milestone-payment-requests.replica-set.test.ts`, `vendor-payment-requests.test.ts`, `vendor-payment-requests.replica-set.test.ts`, relevant procurement payment and vendor acknowledgement suites, and `pmc-client-payments.replica-set.test.ts`. Run with repository-supported replica-set configuration; widen timeouts/workers only for environment needs, without weakening transactions.
- Frontend focused tests: `MilestonePaymentRequests.test.tsx`, lifecycle `paymentPanels.test.tsx`, `PmcPaymentsPanel.test.tsx`, and Super Admin/Finance suites touched by integration.
- Run backend/frontend `npm run typecheck` and `npm run build`. Broaden tests when changes or unresolved failures warrant it. Compare known unrelated failures against a preserved baseline rather than assuming they are unrelated.
- Perform synthetic browser interaction checks at desktop and narrow widths: select the non-PMC order, prepare/submit its milestone request, inspect Finance-side approval/payment controls, and switch to the unchanged PMC view. Use fixtures/mock transport, not real business mutations.
- Run `git diff --check` and `git status --short`. No lint script exists. Remove temporary QA harnesses/screenshots and report ignored build artifacts.
- Report exact commands/results, baseline failures, unrun checks, dependencies/schema changes if any, and no live migration/deployment. Explain where the user can prepare the Painting order's request while POP false ceiling remains on its saved PMC route.

## Acceptance mapping

| Criterion | Tasks | Required evidence |
| --- | --- | --- |
| AC1 separate non-PMC order eligibility | 1–3, 5 | Mixed-project API sequence and rendered preparation action |
| AC2 preserved PMC history/flow | 2, 4, 5 | PMC receipt/acknowledgement and routing regressions |
| AC3 pure/mixed/unknown classifications | 1, 2, 5 | Classification matrix and explicit blockers |
| AC4 consistent route and authority | 2–5 | List/detail/mutation/settlement and asymmetric identity tests |
| AC5 legacy settlement and bypass prevention | 1, 2, 4, 5 | Transactional activation/replay/reservation regressions |
| AC6 verification | 3–5 | Rendered tests, synthetic browser checks, builds and recorded limitations |


## Settled implementation contract

Eligibility uses `(projectId, orderId)` and the issued order's frozen approved source. Project lists aggregate exact-order eligibility; caches use both identities. No DTO or schema extension is needed. The existing immutable project activation record remains authoritative: order-specific enforcement bypasses it for PMC/mixed-line orders, while eligible non-PMC orders preserve the same approved legacy request membership. No grandfathered IDs are silently added after activation. Missing explicit approved-source pricing mode is rejected for new non-PMC requests without changing the historical PMC resolver.


## Implementation evidence

- Six backend service files implement exact-order eligibility, list aggregation and caching, request/decision guards, payment flags, settlement and legacy endpoint enforcement. No schema, shared DTO, activation or reservation representation change was necessary.
- Frontend request guidance explicitly identifies Finance routing and the vendor/order being prepared; mixed-project rendered tests exercise switching orders, draft preservation, submission refresh and unchanged PMC Client approval.
- Integrity review found no confirmed product defect. Existing project activation membership remains immutable; post-cutoff legacy approvals are not silently grandfathered.
- Read-only validation against the supplied local project confirmed `PO-20261214-E34457C7` eligible with no classification blockers and `PO-20261207-92646F9E` excluded with `PMC_FLOW_UNCHANGED`. Queries ran with automatic schema/index creation disabled and the read transaction was aborted. No project records were changed.
- Synthetic browser QA exercised preparation, draft save, submission, Super Admin approval and payment-form visibility, alongside the unchanged PMC Client payer/approval view. Desktop 1440 px and mobile 390 px had no document overflow; final console had zero errors/warnings. Temporary harness, screenshots, browser and server were removed.
- Initial dirty paths/diff: `/tmp/lisno-order-routing-initial-status.txt`, `/tmp/lisno-order-routing-initial.diff`. Previously untracked source baselines were reconstructed from pre-edit contents at `/tmp/order-routing-untracked-original/` and `/tmp/order-routing-MilestonePaymentRequests.initial.tsx`; these are review evidence, not repository deliverables.
- Legacy vendor regression fixtures now explicitly seed historical approved requests for settlement/history tests rather than creating new non-PMC requests through the removed bypass. New vendor-origin attempts are rejected; existing mixed-line routing tests remain.


## Final verification

Commands:

```sh
# backend/
npm test -- tests/procurement-milestone-payment-requests.test.ts tests/procurement-milestone-payment-requests.replica-set.test.ts tests/procurement-payments.test.ts tests/procurement-payments.replica-set.test.ts tests/vendor-payment-requests.test.ts tests/vendor-payment-requests.replica-set.test.ts tests/vendor-payment-checks.test.ts tests/vendor-payment-checks.replica-set.test.ts tests/pmc-client-payments.replica-set.test.ts --maxWorkers=1 --hookTimeout=120000 --testTimeout=30000
npm run typecheck
npm run build

# frontend/
npm test -- src/features/procurement/MilestonePaymentRequests.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx src/features/pmc-payments/PmcPaymentsPanel.test.tsx src/features/procurement/SuperAdminPurchaseOrdersPage.test.tsx src/features/finance/ProcurementPaymentControls.test.tsx
npm run typecheck
npm run build

# repository/
git diff --check
git status --short
```

The final serial backend run completed with 80 passed and 11 PMC failures; isolated initial-source baseline evidence is `/tmp/order-routing-pmc-baseline.log`. Frontend finished with 67 passed across five suites. Both typechecks passed. The earlier concurrent backend attempt encountered local Mongo/setup timeouts; the serial rerun completed without those environment failures. Logs are `/tmp/lisno-order-routing-final-*.log`.

Verification limitations: full repository, native mobile/device, OCR and full live PMC end-to-end runs were not performed. The legacy changed-net-attribution pending approval test now also encounters the Procurement-required policy; its approved legacy settlement assertion still covers the financial restriction. No live approvals, requests, payments, schema migration or deployment was performed.

Both production builds and final `git diff --check` passed. The 11 backend failure names exactly match the isolated initial-source baseline; no new failing names remain. Ignored outputs: `backend/dist`, `frontend/dist`, compiler caches. Frontend retains its existing chunk-size warning above 500 kB. Final status is recorded at `/tmp/lisno-order-routing-final-status.txt`. No dependencies were added.
