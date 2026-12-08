# PMC Client-only approval task plan

Approved specification: [PMC Client-only approvals](../specs/2026-12-07-pmc-client-only-approvals-design.md).

Status: specification and task plan approved; Mode A selected. Implementation and focused integrated verification complete. Independent integrity review found no confirmed blocking defect. Client-only award and payment approvals, role screens, permissions, notifications and OpenAPI are implemented. Award and payment backend slices and frontend work run in separate ownership boundaries; primary owns permissions, notifications and OpenAPI. Existing PMC direct-payment changes were captured under `/private/tmp/lisno-pmc-client-approval-baseline` and are preserved. Mixed awards use the approved separate-proposal blocker because the existing proposal freezes one order-wide approval route.

## 1. Confirm routing and freeze contracts
Owner: primary engineer. Dependencies: plan approval and execution choice.
- Capture current dirty-path set and relevant diffs; preserve the previously implemented PMC direct-payment work and all unrelated edits.
- Trace approved source line classification through tender, award proposal, issued revision and payment requests. Confirm mixed-scope proposal support before coding; use the specification's separate-proposal blocker if safe allocation-level approvals are unavailable.
- Define explicit backend approval routing, Client award review DTO, version/digest-bound decisions and payment-request decision state. Distinguish award approval, individual payment approval, receipt submission and vendor acknowledgement.
- Identify existing proposal/request persistence and notification mechanisms to extend; avoid a separate generic workflow engine.
Acceptance: spec routing, stable identity, compatibility and mixed-scope criteria. Contract is agreed between implementers before concurrent edits.

## 2. Route PMC awards to the Client
Owner: backend award implementer. Depends on task 1.
Areas: `backend/src/domain/procurement-basket-tender.ts`, award proposal/approval persistence, `services/procurement-basket-award.service.ts`, `services/procurement-basket-approvers.service.ts`, `services/project-purchase-order-basket-issue.service.ts`, tender routes and focused award tests.
- Derive PMC routing from approved source. Freeze routing with the proposal and return it in preview/detail.
- Remove internal milestone reviewers, assignment requirements, amount-based internal approval and internal budget override for pure PMC awards. Retain non-PMC rules.
- Expose scoped Client review and approve/reject commands; show complete commercial terms. Validate actual current Client, revision/digest and active proposal inside transaction; retries cannot duplicate decisions.
- Submit PMC proposals to Client; exclude them from internal approval queues. Client approval permits the existing issuance operation subject to induction and other unchanged release prerequisites. Rejection or revised terms prevents use of old approval.
- Pending old-route proposals require a fresh revision; preserve immutable decisions and issued artifacts.
Acceptance: Client-only preview/submit/issue, scoped authorization, rejection, fresh revision and non-PMC preservation. Test thresholds, stale requests, wrong project/client and mixed-source boundaries.

## 3. Replace PMC internal payment certification with Client decisions
Owner: backend payment implementer. Depends on task 1; task 2 contract for issued routing.
Areas: `backend/src/contracts/pmc-client-payments.ts`, `models/PmcPaymentRequest.ts`, payment decision persistence if needed, `services/pmc-client-payments.service.ts`, `services/pmc-client-payments/`, payment routes and focused payment tests.
- Add explicit immutable Client approve/reject evidence for a payment request; expose pending/approved/rejected states and allowed actions.
- Require the current Client's approval before new receipt submission. Do not treat frozen schedule approval, missing legacy decision or uploaded evidence as payment approval.
- Remove internal certification requirements only for PMC allocations at request, receipt and acknowledgement stages. Preserve source checks, limits, paise calculations, reservation/concurrency protections and non-PMC certification.
- Rejected requests cannot accept receipts; allow a fresh request/revision without retaining invalid reservations or deleting history. Existing pending requests require a Client decision; previously submitted/acknowledged evidence stays intact and is not silently reset.
- Keep vendor acknowledgement and acknowledged-advance execution gating unchanged.
Acceptance: payment approval/receipt/acknowledgement lifecycle, legacy pending requests, duplicate decisions, stale source, rejection/resubmission, partial payments and non-PMC regression.

## 4. Integrate permissions, notifications and public contracts
Owner: primary engineer. Depends on task 1; integrate tasks 2–3 before final verification.
Areas: backend authorization, route-operation registry, app wiring, OpenAPI, notification service/repositories/contracts; frontend authorization contract and notification routing.
- Register narrowly scoped Client review/decision operations; staff cannot approve as Client.
- Reuse transactional in-app notification delivery for award/payment approval requests and decisions. Scope reads and links to the correct Client/project and deduplicate retries.
- Remove internal approval tasks only for PMC scope; retain Procurement tracking and non-PMC queues.
- Synchronize DTOs, validation, operation inventory, cache keys and policy version if necessary.
Acceptance: current Client-only permission matrix, correct notifications, no internal PMC approval task, no cross-project disclosure. No real email or external communication.

## 5. Update Procurement and Client interfaces
Owner: frontend implementer. Depends on task 1 frozen contracts; can build while backend tasks proceed.
Areas: `ProcurementBasketComparison.tsx`, `procurementBasketApi.ts`, Client project composition and a bounded Client award-review component if needed, `features/pmc-payments/`, associated tests/styles.
- For PMC show Client as sole schedule approver and “Send to Client for approval”. Remove PM/Design/Proc/Fin selectors and assignment/internal-approval text for this route.
- Show Client the selected vendor, source scope, quantities, unit rates, GST, total and schedule, with approve/reject actions and decision status.
- Add explicit Client approval actions to each PMC payment request before its existing receipt form. Keep payment uploaded and vendor acknowledged states distinct.
- Handle legacy revision-required states, stale version, permission loss, loading/empty/error and retry states. Invalidate affected award, payment, readiness and notification queries after mutations.
- Keep compact Lisno styling, keyboard access and responsive layout; no unrelated redesign.
Acceptance: accurate reviewer/action visibility and usable Client review for both award and payments, with unchanged non-PMC UI.

## 6. Integrity review, verification and handoff
Owner: primary; independent `integrity_reviewer` and then `verification_runner` in Mode A. Depends on completed writers and integration.
- Review backend source routing and mutation authorization, immutable history, mixed scope, stale/duplicate decisions, payment caps and rollback behavior. Resolve confirmed findings before final tests.
- Run focused backend award, issuance, PMC payment, notification and authorization tests, including replica-set transactions. Exercise two unequal projects and separate Clients/vendors to detect leakage and incorrect allocations.
- Run frontend award comparison, Client review, PMC panel, notification and authorization tests. Verify rendered Client approval/rejection and Procurement status at desktop and mobile widths, with keyboard-accessible controls.
- Run `npm run typecheck` and `npm run build` separately in backend and frontend; run `git diff --check` and review status. Expand focused regression coverage for any changed Finance/execution paths.
- Record exact commands/results, prior unrelated failures, unrun broader suites and temporary artifacts. Do not claim full-suite or live workflow validation unless performed.
Acceptance: every specification acceptance criterion covered by evidence. No dependency changes unless required; no live data edits, migration/backfill, service restart, commit, deployment or real payment.

## Parallel execution and ownership boundaries
Mode A: task 1 is sequential and primary-owned. Tasks 2 and 3 may run concurrently only with disjoint source/test paths and settled contracts; frontend task 5 can run alongside them. Primary owns shared authorization, notifications, app/OpenAPI and final integration. No two agents write a shared contract or route file; assign it explicitly or serialize. All writers must be told not to revert others' changes. Integrity review follows all writers, then final verification follows fixes.
Mode B: primary executes the same sequence inline, with equivalent review and checks.

## Compatibility and rollback
No automatic history rewrite. Preserve issued orders and historical approvals/receipts. Legacy pending awards use a new proposal revision; pending payment requests require explicit Client decisions. Unknown source/identity blocks action with a clear explanation. Do not roll back by merely hiding Client controls or re-enabling Finance for already paid PMC scope; persisted payment/approval evidence must remain authoritative.


## Final verification evidence (2026-12-07)
Independent integrity review covered approved-source routing, actual/current Client authorization, immutable proposal/payment decisions, issuance, receipt gates, notification isolation and cache boundaries. No confirmed blocker found.

Independent verification runner executed the following commands successfully from the respective workspace:

Backend (12 files / 283 tests):
```sh
npm test -- tests/procurement-basket-tender.replica-set.test.ts tests/procurement-basket-domain.test.ts tests/procurement-basket-approvers.replica-set.test.ts tests/project-purchase-order-basket-issue.replica-set.test.ts tests/pmc-client-payments.replica-set.test.ts tests/pmc-payment-allocation.test.ts tests/pmc-execution-payment-gate.test.ts tests/pmc-payment-notifications.test.ts tests/pmc-payment-notifications.replica-set.test.ts tests/authorization-policy.test.ts tests/frontend-authorization-contract.test.ts tests/route-operation-registry.test.ts --maxWorkers=2
```
Backend non-PMC/finance/execution regression (5 files / 141 tests):
```sh
npm test -- tests/procurement-payments.replica-set.test.ts tests/project-finance-commitments.test.ts tests/project-finance-commitments.replica-set.test.ts tests/vendor-execution.replica-set.test.ts tests/vendor-execution-delivery.replica-set.test.ts --maxWorkers=2
npm run typecheck
npm run build
```
Frontend (8 files / 97 tests):
```sh
npm test -- src/features/client/ClientPmcAwards.test.tsx src/features/pmc-payments/PmcPaymentsPanel.test.tsx src/features/procurement/ProcurementBasketComparison.test.tsx src/features/procurement/ProcurementBasketApprovalQueue.test.tsx src/features/client/ClientProject.test.tsx src/features/notifications/notificationApi.test.ts src/features/notifications/NotificationProvider.test.tsx src/api/authorization-contract.test.ts --maxWorkers=2
```
Frontend regression (4 files / 59 tests):
```sh
npm test -- src/features/vendor/VendorWorkPage.test.tsx src/features/procurement/ProcurementWorkspace.test.tsx src/features/procurement/lifecycle/LifecycleWorkspace.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx --maxWorkers=2
npm run typecheck
npm run build
```
Total: **424 backend and 156 frontend tests passed**; both typechecks/builds passed. `git diff --check` passed; `git status --short` reviewed with unrelated work preserved.

Frontend implementer performed rendered fixture checks at desktop 1280px (Client award approval) and mobile 390px (Client payment approval with Tab/Enter). No page overflow; tables are keyboard scrollable. Temporary fixtures/server/browser removed. Screenshots remain outside repository under `/private/tmp/lisno-pmc-client-approval-desktop.png`, `/private/tmp/lisno-pmc-client-approval-mobile.png`, `/private/tmp/lisno-pmc-payment-approved-mobile.png`.

Limitations: Vite reports chunks over 500 kB (main JS 4,147.84 kB minified); build succeeds. Full repository/OCR suites and live-project end-to-end workflow were not run. No lint script exists. Client award list caps at 100, with pending requests first. Legacy pending internal-route PMC awards require a new proposal revision. No migration/backfill, restart, external delivery, commit or deployment performed; no dependencies added. Ignored artifacts: `backend/dist/`, `frontend/dist/`, normal TypeScript build cache. Restart the local backend to load changed services/contracts before testing the live application.
