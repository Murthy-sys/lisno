# Super Admin payment authority implementation plan

Date: 2026-12-14
Status: Implemented; verification completed with pre-existing broader-suite failures

Approved specification: [Super Admin payment authority](../specs/2026-12-14-super-admin-payment-authority-design.md)

## Outcome and boundaries

Allow an active, authorized Super Admin to explicitly complete selected internal milestone reviews, Finance setup, purchase-request approval and payment recording for non-PMC orders in the existing purchase-request panel. Preserve financial validation and vendor acknowledgement. Reject/Return already work and must stay independent of financial readiness. No automatic PM/Designer slots, PMC changes, live payments, backfills, deployments or dependencies.

## Contract decisions

1. Separate issued milestone identity, ordinary reviewer assignment availability and Admin override authority. Missing/inactive assignments become slot-specific readiness information for non-PMC rather than preventing the source from being read. Ordinary staff still need their valid assigned identity. Validate Admin activity and the applicable operation inside the transaction; never select the first Admin as an assignee.
2. Preserve the existing token algorithm when ordinary assignments resolve unchanged, so valid legacy certification and authorization remain valid. For newly created non-PMC sources with unresolved assignments, use a versioned source representation containing issued IDs, amount, selected slots and explicit assignment availability. Omit nonexistent person IDs; represent Admin authority separately. Token generation must be actor-independent. Authoritative routing determines eligibility; PMC and mixed routing retain their existing certification behavior.
3. Retain the existing unique certification record per issued order revision/milestone. Add optional append-only reconciliation generations inside that record, each with its own source token, reviewer bindings/availability, decisions, reason, actor and timestamp. Legacy top-level immutable fields and decisions remain history. A shared effective-generation helper resolves current certification for DTOs and payments. Missing generations mean legacy behavior. Do not mutate original sourceToken/reviewerIds or delete/recreate certificates.
4. Reconciliation is an explicit Admin command with expected record version and old/current source tokens. It is allowed only for reviewer-binding changes on the same issued commercial source (order/proposal revision, amount and selected slots); scope changes use the existing issued-source workflow. A new generation starts without carried approvals. Prior certification, authorizations and payments remain historical; changed tokens require existing financial reauthorization/review. Rejected certifications cannot be silently reopened through this mechanism. No deployment-time data rewrite is needed.
5. Certification commands select one outstanding slot explicitly and record actual actor, Admin override authority, reason and source generation. Ordinary existing commands remain compatible and infer only their own unambiguous slot. Record creation, reconciliation and slot decisions use transactional version checks, authority fences and idempotency. A read or financial form interaction never certifies anything.
6. Expose scoped certification readiness and permitted actions through authenticated request detail or a dedicated Admin-scoped detail endpoint. Commands and DTOs use stable project/order/milestone/certification IDs and current source tokens. Route registry, Zod, OpenAPI, shared/API types and cache invalidation must agree. Do not expose vendor banking data through certification lists.
7. Reuse canonical opening-history reconciliation, advance/invoice authorization and payment commands. Do not infer zero opening balances or manufacture invoices, deductions or available cash. Explicit certification/Finance controls precede positive decisions in the same panel. Preserve entered payment fields and uploaded receipt across setup refreshes; require renewed review if meaningful source/bank/balance data changes.

## Ordered tasks and ownership

Only one parent task is in progress at a time. In Mode A, bounded children may run in parallel only where indicated; in Mode B, perform the same work sequentially inline.

### 1. Capture baseline and freeze contracts

Owner: primary agent. Dependencies: approved plan and selected execution mode.

- Capture dirty paths, relevant tracked diffs and copies of affected untracked files under `/tmp/lisno-admin-authority-*` before writers start. The repository currently contains extensive prior work, including request/detail/payment features; preserve it.
- Trace all certification readers, payment authorization token dependencies, project access helpers, route operation registrations and PMC routing checks. Confirm the effective-generation helper is used by every current-state reader, not only the Admin panel.
- Specify exact additive DTO fields, endpoint paths, request schemas, generation shape and slot-action identifiers in this plan before delegation. These are implementation details within the approved behavior; materially changed behavior returns to the specification gate.
- Establish focused current test results and relevant baseline failures. No real project mutations.

Acceptance: specification AC1–5; no incompatible token or authority fallback remains for writers to invent.

### 2. Backend authority, compatibility and commands

Owner: backend implementer; exclusive `backend/` ownership for this slice. Primary owns any `shared/` contract additions. Dependency: task 1.

Affected areas: `services/project-manager/vendors.ts`, `domain/project-manager/vendors.ts`, `models/ProjectPaymentCertification.ts`, payment source projection, milestone-request detail service/contracts, certification routes, operation registry and OpenAPI. Inspect existing access helpers before changing them; avoid globally widening PM access.

- Implement non-PMC source resolution and operation-scoped Admin overrides with precise slot readiness.
- Implement additive reconciliation generations/effective-state helper and explicit create/reconcile/slot commands without modifying historical fields or the unique key.
- Keep ordinary assignment checks and PMC behavior intact. Fence concurrent reviewer, source and Admin-activity changes.
- Reconcile readiness and authorized actions with existing purchase approval and atomic approve-and-record services. Preserve net limits, bank review, receipt scope, reservations, idempotency and vendor acknowledgement.
- Add focused unit and replica-set tests: no Finance account, missing/duplicate/inactive ordinary assignments, two Admins, inactive Admin, ordinary-role denial, foreign project/record IDs, unselected slots, legacy valid tokens, stale assignment reconciliation, rejected records, retry/concurrent slot decisions, authorization invalidation and unchanged PMC behavior.

Acceptance: AC1–5 and backend portions of AC6–7.

### 3. Purchase-request panel actions

Owner: frontend implementer; exclusive `frontend/` ownership. Dependency: task 1 frozen DTO/API contract. May run alongside task 2 using contract-faithful fixtures; final integration waits for backend completion.

Affected areas: `PurchaseRequestReviewPanel.tsx`, milestone request API types/client, `AdminApproveRecordPayment.tsx`, lifecycle payment setup components and focused tests. Extract a small certification readiness component if needed; keep list/panel architecture and existing Lisno styling.

- Display selected slots, decision history, assignment problems and permitted explicit Admin actions. Offer request-certification/reconciliation controls only when backend permits them.
- Keep certification and Finance setup accessible in the existing panel. Refresh request detail/list, order balances and certification views after successful commands.
- Preserve transaction inputs, receipt references, selected decision and unsaved guards through setup changes. Prevent duplicate concurrent actions and distinguish stale source from missing setup.
- Enable positive buttons from current backend readiness plus required input validity. Keep Reject/Return independent and retain source/bank review requirements.
- Rendered tests cover each positive/negative decision, missing Finance user, setup-to-ready transition, failed/conflicting mutations, preserved dirty fields/receipt, access revocation, keyboard/focus and narrow-screen controls.

Acceptance: AC1, AC3–4, AC6 and frontend portions of AC7.

### 4. Integrate and review integrity

Owner: primary; Mode A independent `integrity_reviewer` after writers finish. Dependency: tasks 2–3.

- Inspect the integrated diff against baseline and all current certification readers.
- Audit actual-actor history, active Admin authorization, generation selection, old token compatibility, transaction/CAS fences, financial reconciliation, query invalidation and PMC isolation.
- Verify valid legacy approved-unpaid requests remain payable; stale sources cannot reuse old authorizations; no duplicate payment or fabricated acknowledgement.
- Resolve findings before final verification. Do not run final tests against concurrent edits.

Acceptance: AC1–6.

### 5. Integrated verification and handoff

Owner: primary; Mode A `verification_runner` after review fixes. Dependency: task 4.

Focused backend commands (extend named files only if implementation adds relevant suites):

```sh
cd backend && npm test -- tests/project-manager-vendors-quality.test.ts tests/project-manager-vendors-quality.replica-set.test.ts tests/procurement-payments.test.ts tests/procurement-payments.replica-set.test.ts tests/procurement-milestone-payment-requests.test.ts tests/procurement-milestone-payment-requests.replica-set.test.ts
```

Run affected operation-registry/OpenAPI coverage, vendor payment acknowledgement and PMC routing regressions identified in task 1. Transaction tests must use a replica set. Use two asymmetric projects and multiple identities so cross-project access and amount mismatches cannot pass accidentally.

Frontend focused commands:

```sh
cd frontend && npm test -- src/features/procurement/AdminApproveRecordPayment.test.tsx src/features/procurement/PurchaseRequestList.test.tsx src/features/procurement/MilestonePaymentRequests.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx
```

Include new certification panel tests. Run backend and frontend `npm run typecheck` and `npm run build`. Broaden tests where shared certification consumers require it; report exact unrun coverage and baseline failures. No repository lint script exists.

Use synthetic browser data to exercise request detail at desktop and mobile widths: Admin completes selected certifications, confirms opening history, authorizes cash, approves/records the exact requested payment and sees vendor acknowledgement pending. Verify vendor acknowledgement using isolated test data, not the user's order. Check focus, keyboard controls, retained inputs, horizontal overflow and console/network errors.

Finish with `git diff --check` and `git status --short`; report temporary artifact paths, exact checks/results, limitations and no live/external actions. Remove unnecessary generated artifacts. Do not commit or deploy.

Acceptance: AC1–7.

## Compatibility and rollback

Additive optional fields require no backfill or index replacement. Existing records without generations retain legacy semantics. Once new generations exist, rolling back to an old reader would hide their effective state, so code rollback must disable new writes and use a compatibility-aware reader; never remove history to force rollback. Any evidence that a migration is required stops that portion for a separate migration proposal and authorization.

## Approval boundary

This document is the task plan only. After its approval, request execution mode A or B. No implementation begins before that selection.


## Frozen implementation contract (Mode A, 2026-12-14)

Task 1 complete. Baseline: `/tmp/lisno-admin-authority-initial-status.txt`, `/tmp/lisno-admin-authority-initial.diff`, `/tmp/lisno-admin-authority-untracked/`. Focused baseline: 8 tests passed in project-manager-vendors-quality and procurement-milestone-payment-requests unit suites; initial sandbox port denial resolved by rerunning with local test-server permission.

- Add GET/POST `/admin/projects/:projectId/milestone-payment-requests/:requestId/certification`, protected by `procurement.lifecycle.admin_manage` with operation-specific Admin override. Derive order/milestone from request. Personal PM routes remain unchanged.
- Certification DTO: request/project/order/orderRevision/milestone IDs; nullable certificationId; version (0 absent), generation (0 legacy); nullable sourceToken and currentSourceToken; sourceAvailable; status (`not_requested`, `requested`, `partially_certified`, `certified`, `rejected`, `source_changed`, `unavailable`); slots containing slot/label/nullable assigneeId/nullable assignmentIssue/nullable decision/canCertify; canCreate/canReconcile; code/message blockers; generation history. Decision includes actorId/outcome/reason/at/authority (`assigned_reviewer` or `super_admin_override`). History includes generation/sourceToken/status/reason/actorId/at.
- Certification POST: action create/reconcile/certify, idempotencyKey, expectedVersion, sourceToken, currentSourceToken, reason; explicit slot only for certify. Return the same DTO. Reject unavailable/null source mutation attempts.
- Add GET/POST `/admin/projects/:projectId/milestone-payment-requests/:requestId/invoice-assessment` with the same Admin operation and request-derived order eligibility. Reuse existing InvoiceAssessmentInput/Read/Dto shapes and canonical assessment transaction logic. Keep existing Finance personal routes unchanged. Admin replay is actor/scope-bound.
- Use `milestoneRequestEligibility` for explicit frozen non-PMC classification; routing without PMC alone is insufficient for incomplete historical classification. Mixed orders stay in their existing workflow.
- Backend writer owns `backend/`; frontend writer owns `frontend/`; primary owns docs and shared contracts if needed. Backend and frontend can now proceed against this contract. No shared contract additions are currently necessary.


## Integration and review record

Tasks 1–5 complete. Verification limitations are recorded below.

- Added request-scoped Admin certification and invoice routes; ordinary PM/Finance routes remain personal operations.
- Existing valid generation-zero tokens are preserved. Reconciliation appends a new generation and its payment-facing token includes generation identity, preventing an A-to-B-to-A assignment change from reviving an earlier Finance authorization.
- Admin invoice reads add optional canEdit/readOnlyReason. The integrity reviewer found completed projects advertised an unusable Save action; backend and UI now expose read-only state and focused regressions cover it. Re-review found no remaining issue.
- Browser synthetic interaction completed create-review, Procurement/Finance Admin certification, explicit opening confirmation, advance authorization, receipt upload and approval/payment success. Entered reference/reason survived refresh. Full shell styling verified right-anchored 864 px panel at 1440 px and full-width 390 px mobile panel, with no page overflow. Report: `/tmp/lisno-admin-authority-browser-report.md`.
- Temporary browser harness and screenshots under `output/playwright/admin-authority/` were removed after inspection; dedicated browser and Vite server stopped. No real payment, project mutation, vendor communication, dependency installation, migration, commit or deployment occurred.
- Known baseline failures: PM vendor fixture expects Managed by Finance but existing routing reports reconciliation required (reproduced using original service); registry has four existing failures involving unrelated inspection inventory and permission count. Final verification will report these separately from new regressions.


## Final verification evidence

Integrated source is stable. Integrity review and bounded re-review have no outstanding findings.

- Backend and frontend `npm run typecheck`: passed.
- Backend and frontend `npm run build`: passed; existing frontend chunk-size warning remains.
- Frontend focused eight suites: 69 passed.
- Backend integrated eleven suites: 125 passed, 6 failed, PMC 31 initially skipped after startup timeout. Isolated PMC retry: 20 passed, 11 failed; baseline attribution recorded below when confirmed.
- `git diff --check`: passed. Status snapshot: `/tmp/lisno-admin-authority-final-status.txt`.

Exact backend command:

```sh
cd backend && npm test -- tests/admin-payment-authority-routes.test.ts tests/procurement-milestone-payment-requests.test.ts tests/procurement-milestone-payment-requests.replica-set.test.ts tests/project-manager-vendors-quality.test.ts tests/project-manager-vendors-quality.replica-set.test.ts tests/procurement-payments.test.ts tests/procurement-payments.replica-set.test.ts tests/pmc-client-payments.replica-set.test.ts tests/vendor-payment-checks.replica-set.test.ts tests/project-manager-openapi.test.ts tests/route-operation-registry.test.ts
cd backend && npm test -- tests/pmc-client-payments.replica-set.test.ts
```

Exact frontend command:

```sh
cd frontend && npm test -- src/features/procurement/PurchaseRequestCertification.test.tsx src/features/procurement/PurchaseRequestInvoiceAssessment.test.tsx src/features/procurement/PurchaseRequestList.test.tsx src/features/procurement/AdminApproveRecordPayment.test.tsx src/features/procurement/MilestonePaymentRequests.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx src/features/finance/FinanceWorkOrderAssessments.test.tsx src/features/project-manager/PMOperationsPanel.test.tsx
```

Logs: `/tmp/lisno-admin-authority-final-{backend-tests,pmc-retry,frontend-tests,backend-typecheck,frontend-typecheck,backend-build,frontend-build}.log`.

The six non-PMC-suite failures are existing baseline gaps: four route-registry failures (unrelated inspection inventory and permission count), one PM vendor routing fixture assertion reproduced using the original service, and one PM OpenAPI exactness assertion for the existing inspection/evidence POST routes. Those routes predate this task and their lifecycle OpenAPI source is unchanged. All newly added authority regressions pass.

Full repository/backend/frontend suites, mobile and OCR suites were not run. No lint script exists. Browser used synthetic responses; actual user-project state was not mutated or exercised. Production build outputs remain in the existing ignored `backend/dist` and `frontend/dist` locations. No migration/backfill or external action was performed. Broader verification is not fully green; do not describe it as such.


PMC baseline proof: reconstructed exact pre-task backend/shared from HEAD plus the captured initial tracked diff and untracked snapshots. All 31 PMC tests ran with the identical result: 20 passed and the same 11 failed. Failure names and vendor-login/access errors match the integrated retry. Relevant vendor access/login service files and PMC test file are byte-identical to the pre-task state. Log: `/tmp/lisno-admin-authority-pmc-baseline.log`. Temporary baseline checkout removed after comparison. The combined focused backend coverage therefore has 145 passing checks and 17 pre-existing failing checks; no new failures were identified.

User path: Purchase orders → open the request → Internal milestone reviews → explicitly start/reconcile and certify required selected slots as Admin → Finance setup and balances (invoice assessment when applicable) → Approve only or Approve and record payment with requested amount, transaction details and receipt. Payment remains pending vendor acknowledgement.
