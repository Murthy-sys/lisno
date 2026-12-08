# PMC client-to-vendor payment implementation plan

Approved specification: [PMC client-to-vendor payments](../specs/2026-12-07-pmc-client-vendor-payments-design.md).

## Execution status
Mode A selected. Source tracing, payment service, role screens, Finance routing, and notification integration are implemented. Integrated integrity review and focused verification are complete. Review corrections cover stale milestone certification, changed-source payment history, and prospective reporting after advance acknowledgement. No live migration, data mutation, deployment, or restart is included.

Implementation preserves the existing induction fence at final order issuance and assignments remain visible before payment. New mixed orders snapshot exact integer-paise milestone allocations; legacy mixed orders without that evidence block new payment actions. Personal payment permissions are separated from project chat, with authorization policy `2026-12-07.pmc-payments.v1`.

## Delivery sequence and ownership
Keep one parent task in progress. Implement the approved sequence: Procurement invitation -> vendor bid -> completed induction -> final award -> existing advance schedule -> client receipt -> vendor acknowledgement -> execution eligibility. Subsequent payments use the existing remaining milestones.

### 1. Confirm source and lock the shared contract
Owner: primary implementer. No implementation agents before execution-mode selection.
- Capture initial dirty paths and target diffs; preserve unrelated work.
- Trace `sourceLineItemKey` from approved estimate through tender, award revision, issued order and execution assignment. Locate immutable PMC classification and exact vendor milestone allocations.
- Inspect `procurement-basket-award.service.ts`, vendor induction reads/commands, order issuance, and `vendor-execution.service.ts`/projection/access. Current award DTO exposes an induction blocker at `ready_to_issue`; identify the final award transition and ensure induction can be completed before it without a circular dependency. Reuse bid selection and award preparation needed for induction rather than requiring final award first.
- Trace all payment readiness, Finance task/alert, signoff and client/vendor consumers before changing routing. Existing generic Procurement payment endpoints are internal-role only.
- Confirm legacy payments, source amendments, mixed PMC/non-PMC orders and zero-advance schedules against actual data shapes. Do not use mutable Configuration or line names for joins.
- Freeze public request/receipt DTOs and execution readiness fields for backend/frontend writers. Primary owns shared contract decisions and route registration files.
Acceptance: specification 5–9; stable, immutable routing source and no induction/payment/execution circular dependency.

### 2. Implement scoped PMC requests and receipts
Owner: backend payment implementer. Depends on task 1.
Affected areas: new bounded `backend/src/contracts/pmc-client-payments.ts`, domain validation, `services/pmc-client-payments/`, service/routes and request/receipt models; existing payment source/projection/history where integration is necessary; storage/upload infrastructure. Use existing direct-Mongoose transactional style for this subsystem, without forcing a repository rewrite.

Contract target:
- `PmcPaymentRequest`: project/client/vendor, approved source and order revision IDs, source-line allocations, milestone ID, amount/due date, version, source digest, request status and actor/time.
- `PmcPaymentReceipt`: request ID, immutable payment amount/date/method/reference, opaque evidence reference, submitting client, acknowledgement vendor actor/time, idempotency key and version.
- Public summaries expose requested, pending acknowledgement, confirmed paid and remaining amounts in paise, allowed actions and explicit source blockers. Do not expose internal storage paths.
- Routes grouped under role-specific prefixes: Procurement project PMC-payment request list/create; Client project PMC-payment list/detail/receipt submission; Vendor PMC-payment list/detail/receipt acknowledgement. Authenticated receipt file reads scoped to the request and actor. Use `pmc-payments` as the resource name; register exact route signatures in the canonical operation registry and OpenAPI before integration.

Work:
- Resolve and fence issued scope, client identity, selected vendor and milestone on every mutation. Store immutable routing/allocation evidence with each request.
- Preserve existing advance percentages, schedule calculations and later certification rules. Replace Finance authorization only for the PMC vendor allocation.
- Transactionally cap requests and pending/acknowledged receipts against obligations, including competing requests. Preserve partial payments and reject duplicates/concurrent overpayment.
- Make acknowledgement idempotent, immutable and vendor-specific. Upload alone never counts as confirmed paid.
- Reuse authenticated file validation/storage and compensating cleanup on failed commit. Record audit events with actual actors.
- Add operation-specific authorization; no Finance/Super Admin impersonation of client submission or vendor acknowledgement.
- Leave prior Finance records intact. For ambiguous historical allocations, return an explicit blocker instead of resetting balances or treating missing history as zero.
Acceptance: specification 1–5, 7, 9. Verify request/receipt read and mutation identity, uploads, concurrency and amounts in focused replica-set tests.

### 3. Integrate induction, execution, tasks and accounting
Owner: backend integration implementer, or same backend writer sequentially. Depends on task 2 contract and persisted payment projection.
Affected areas: `procurement-basket-award.service.ts`, induction services, `vendor-execution.service.ts` and projection/access, `procurement-payments/`, lifecycle readiness/scheduler/notifications, existing notification events/tasks, project-finance and relevant Finance queue projections.
- Require induction completion at PMC final award; preserve existing commercial approval checks and non-PMC behavior.
- Keep vendor payment/receipt access available before execution, while blocking PMC start/progress/report mutations until required advance is fully acknowledged.
- Read eligibility from the shared payment projection; do not duplicate totals in execution. Explicit zero advance is valid; missing setup is blocked. Future remaining milestones do not delay initial execution.
- Release eligible work once without duplicate assignments/events on retry. Preserve unrelated site/design release prerequisites.
- Route request notifications/tasks to the client, submitted receipts to the awarded vendor, and acknowledgements to client and Procurement, using existing infrastructure and deduplication. Do not add mandatory emails.
- Remove PMC vendor allocations from Finance authorization/disbursement actions and Finance payment tasks at the backend, including stale direct API calls. Keep non-PMC allocations functional in mixed orders.
- Feed acknowledged direct payments into appropriate PMC readiness/signoff tracking without Finance authorization blockers. Preserve later milestone prerequisites.
- Keep direct vendor amounts outside Lisno cash receipts/disbursements and revenue/expense ledger totals. Preserve approved estimates and Lisno PMC fees. Test project detail and portfolio totals using two unequal projects.
Acceptance: specification 1, 4–9. Cover direct API bypass attempts, induction order, release retry, mixed allocations, amendments, legacy history and financial reconciliation.

### 4. Implement compact Procurement, Client and Vendor UI
Owner: frontend implementer. May start against frozen task 1 DTOs while backend work progresses; integration depends on tasks 2–3.
Affected areas: Procurement `lifecycle/PaymentsPanel.tsx`, payment forms/API/types and relevant award/induction controls; `client/ClientProject.tsx` payment composition; `vendor/VendorWorkPage.tsx`, `vendorWorkApi.ts` and appropriate vendor list/detail entry point; bounded shared PMC payment components as justified; existing notifications.
- Preserve existing advance/remaining sections, amounts and milestone labels. For PMC show the client as payer and the appointed vendor as recipient.
- Procurement can send the applicable payment request and track pending/acknowledged receipts.
- Client sees exact project, item, vendor, request/milestone, amount and due date, then uploads the transaction photo with payment details using established upload styling.
- Vendor can open the exact receipt and acknowledge receipt of payment. Show pending acknowledgement separately from confirmed paid.
- Show why PMC execution is awaiting advance/acknowledgement and enable actions only from backend readiness. Do not add a separate manual release approval.
- Invalidate all affected payment, work/readiness and notification queries after mutations. Reuse approved amounts from server data; no frontend financial fallback.
- Preserve loading, empty/error/retry, stale source/version, permission loss, double-submit protection, keyboard/focus and mobile behavior. Keep receipt links authenticated and safe.
Acceptance: specification 1–4, 8–10. Test two projects/vendors, receipt submission, acknowledgement refresh, blocked/ready execution and non-PMC regression.

### 5. Independent integrity review
Owner: primary; `integrity_reviewer` in Mode A. Depends on all writers finishing.
- Trace source/recipient/amount lineage across request, receipt, acknowledgement and execution.
- Audit role isolation and file access, CAS/idempotency, concurrent reservations, pending versus confirmed totals, and legacy source handling.
- Check no Finance payment tasks or mutation bypass survives for PMC vendor scope; preserve mixed non-PMC work.
- Check existing approval history, configured schedule and Lisno fee/cash totals are unchanged.
- Resolve confirmed findings before final verification. No live migration/backfill.
Acceptance: specification 1–10.

### 6. Integrated verification and handoff
Owner: `verification_runner` in Mode A; primary in Mode B. Depends on task 5 and all fixes.
- Run focused new PMC payment domain/service/route tests plus affected existing tender/award, induction, procurement payments, execution, finance and notification tests.
- Use replica-set integration for transactional request/upload/acknowledgement and execution gates. Cover concurrent submissions, duplicate retry, wrong client/vendor, stale revision, cleanup failure, partial/zero advance, later milestones, mixed orders and historical payments.
- Run frontend focused Procurement/Client/Vendor payment and work tests; rendered desktop/mobile flow with safe fixtures, receipt viewing, keyboard interactions and error/permission states. Distinguish fixture checks from live persistence.
- Run backend and frontend `npm run typecheck` and `npm run build`; expand regression suites according to changed shared contracts. No lint claim because repository has no lint script.
- Run `git diff --check` and reconcile status against the baseline. Document exact checks, failures/unrun checks and temporary artifacts.
- Report completed behavior and remaining limitations without claiming unverified live flows. Do not restart the stack, deploy, commit or mutate user data.
Acceptance: specification 10 plus evidence for criteria 1–9.

## Parallel boundaries
Mode A: after task 1 freezes contracts, frontend work can run alongside backend. Backend payment and integration writers may run in parallel only after assigning non-overlapping files and a settled shared projection; otherwise perform them sequentially. Primary owns app wiring, route registry/OpenAPI and shared contract integration unless explicitly delegated to one owner. Tests during concurrent edits are provisional; final review and verification run on the integrated tree.
Mode B: execute the same tasks inline sequentially.

## Compatibility and rollback
Use additive request/receipt storage; do not convert or delete historical Finance transactions. Missing stable attribution blocks affected new actions explicitly. No write migration or backfill is included. Rollback must preserve evidence and prevent a legacy Finance route from double-paying acknowledged PMC obligations; disabling new client UI alone is not a sufficient financial rollback. Validate this behavior before handoff. Any materially different requirement discovered during task 1 must be reflected in the specification before implementation, rather than silently expanding scope.

## Final verification evidence

Independent integrity review found no remaining confirmed blocker after corrections. Final integrated verification passed on 7 December 2026:

- Backend: 18 files, 342 tests passed. Exact command from `backend/`:

```sh
npm test -- tests/pmc-client-payments.replica-set.test.ts tests/pmc-execution-payment-gate.test.ts tests/pmc-payment-allocation.test.ts tests/pmc-payment-notifications.replica-set.test.ts tests/pmc-payment-notifications.test.ts tests/project-finance-commitments.test.ts tests/project-finance-commitments.replica-set.test.ts tests/procurement-payments.replica-set.test.ts tests/vendor-execution.replica-set.test.ts tests/vendor-execution-delivery.replica-set.test.ts tests/project-purchase-order-basket-issue.replica-set.test.ts tests/notifications.test.ts tests/notifications-mongo.replica-set.test.ts tests/notifications-routes.test.ts tests/notifications-stream.test.ts tests/authorization-policy.test.ts tests/frontend-authorization-contract.test.ts tests/route-operation-registry.test.ts --maxWorkers=2
```

- Frontend: 9 files, 111 tests passed. Exact command from `frontend/`:

```sh
npm test -- src/features/pmc-payments/PmcPaymentsPanel.test.tsx src/features/client/ClientProject.test.tsx src/features/vendor/VendorWorkPage.test.tsx src/features/procurement/lifecycle/LifecycleWorkspace.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx src/features/procurement/ProcurementWorkspace.test.tsx src/features/notifications/NotificationProvider.test.tsx src/features/notifications/notificationApi.test.ts src/api/authorization-contract.test.ts --maxWorkers=2
```

- `npm run typecheck && npm run build` passed separately in both backend and frontend. Vite reported large chunks (main JS 4,135.23 kB minified); no bundle baseline comparison was performed.
- `git diff --check` passed; status reviewed against initial task baseline.
- Rendered fixture interactions at 1280px and 390px covered Procurement request, Client receipt upload and Vendor acknowledgement. No page overflow; schedule table supports horizontal scrolling. Screenshots are temporary artifacts under `/tmp/lisno-pmc-ui-qa/`. This was fixture UI verification, not live customer payment execution.
- No dependencies or lockfiles changed. Ignored build outputs are `backend/dist/` and `frontend/dist/`.

Limits: full repository suites and OCR tests were not run. A previously observed broader ExecutionWorkspace fixture test failed (24/25 passed), with outdated expected approval text and missing mock responses; it was not changed or rerun in final verification. No full-suite pass is claimed. There is no repository lint script. No live data mutation, migration/backfill, external communication, service restart, deployment, staging or commit was performed. Restart the local backend to load the new routes and authorization policy when ready.
