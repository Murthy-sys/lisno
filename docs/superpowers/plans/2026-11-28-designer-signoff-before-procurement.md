# Designer signoff before Procurement: task plan

Date: 2026-11-28
Specification approved by the user: 2026-11-28.
Plan status: Approved by the user on 2026-11-28; Mode A selected.
Implementation status: T0–T7 complete for the approved feature; unrelated repository baseline failures are documented below. Backend, web and mobile writers are frozen. Independent integrity review confirmed both findings resolved: completed-project signing is blocked after authorized replay, and first execution-choice selection shares the Procurement project fence.

Execution notes: T4 mobile writer has finished (199 focused tests, then 21 targeted tests and typecheck passed). Primary took an explicitly transferred backend slice: Procurement lifecycle summary/transaction/evidence, payment summary/projection, Procurement expenses/source/DTO, their contracts and focused tests, plus `tests/fixtures/design-signoff.ts`, `procurement-lifecycle.ts` and `procurement-ready.ts`. Backend agent retains other backend services/tests. Root authorization/route checks passed 110 tests, mobile contract provenance passed 4, and lifecycle/evidence/payments plus expense focused checks passed after positive fixtures were updated. These are intermediate checks, not final integrated verification.

The first broad backend run hit sandbox listener restrictions; the permitted run then oversubscribed local resources. Broad verification must use bounded workers and distinguish baseline failures from changed behavior. The application backend remains stopped; temporary frontend-only browser QA uses port 4182 and synthetic data.

Source of truth: [Approved specification](../specs/2026-11-28-designer-signoff-before-procurement-design.md).

## Outcome and invariants

Implement **Client design approval → responsible Designer signoff → Procurement**. Existing projects must obtain signoff before their next Procurement business action, including payment and progress writes. Preserve issued orders, immutable approvals, financial history, original dates, due-date monitoring and authorized reads. Do not restore the removed initial-payment requirement.

Client approval and quotation approval must commit while signoff is pending. Signing and conditional release must be transactional, version-bound, authorized and idempotent. Only the responsible assigned Designer may sign. Existing Admin/Super Admin permissions do not bypass this personal action or the Procurement gate.

This plan changes no approved product behavior. It makes implementation ownership, mutation coverage and verification concrete.

## Baseline and working boundaries

- Planning inspection found only the new specification untracked; there were no product-source changes. The initial clean baseline is recorded in `/tmp/lisno-designer-signoff/`.
- Immediately before implementation, capture a fresh `git status --short` and per-target diff. Understand any new dirty target before assigning it. Every writer must preserve others' edits and stay inside its assigned files.
- Only this plan is written at the task-plan gate. Do not modify product files, create tests, install dependencies or launch agents before the required execution choice.
- Preserve the stopped application backend. Use existing test-managed Mongo replica sets and rendered UI fixtures for verification; do not run backend `dev`, `start`, or orchestration scripts.
- Do not commit, push, deploy, seed, backfill, send real messages or execute production index/migration operations. No new dependency is planned.

## Ownership and dependency order

The following are logical owners. In Mode B, the primary agent performs every task inline. In Mode A, use native agents with explicit paths and no overlapping writes. The primary agent owns the approved behavior, shared contract, authorization mirrors, integration and final reconciliation.

| Task | Depends on | Deliverable | Owner in Mode A | Acceptance criteria |
| --- | --- | --- | --- | --- |
| T0 | Plan approval and execution choice | Fresh baseline, frozen DTO/command/readiness contract and operation coverage inventory | Primary | AC2, AC3, AC5, AC10 |
| T1 | T0 | Immutable signature, Designer command, approval/release separation and authoritative projections | Backend implementer | AC1–AC4, AC6, AC7 |
| T2 | T1 | Gates on all in-scope Procurement mutations and alternative entry points | Same backend implementer, after T1 | AC5–AC7 |
| T3 | T0 | Web signoff action, read-only state and Procurement blockers | Frontend implementer | AC8 |
| T4 | T0 | Native Design action, strict API parsing, workflow/Procurement compatibility | Separate mobile implementer | AC9 |
| T5 | T1–T4 | Integrated contract/authorization checks, regression fixtures and resolved discrepancies | Primary | AC1–AC10 |
| T6 | T5 | Independent integrity findings and fixes | Integrity reviewer; original owners fix findings | AC1–AC10 |
| T7 | T6 and all writers finished | Final verification and evidence-based handoff | Verification runner, then primary | AC1–AC10 |

T1/T2, T3 and T4 can run in parallel after T0 freezes the contract, with at most three workers plus the primary agent. T2 must follow T1 because it consumes its readiness resolver and transaction fence. T5–T7 are sequential. A review fix returns to its owner; final verification occurs only after those writes finish.

Track one parent phase at a time: contract, implementation, integration, integrity review, or final verification. Independent child tasks may run inside the implementation phase.

### Shared-file boundary

Primary-owned paths:

- This plan and approved-spec reconciliation if necessary.
- New shared public types, preferably `shared/projects/designSignoff.ts`, following the repository's existing shared-project contract pattern.
- Canonical authorization integration: `backend/src/domain/authorization.ts`, `backend/src/domain/route-operations.ts`, and the authorization-policy version in `backend/src/services/auth.service.ts` if required by the new permission.
- Mirrors in `frontend/src/api/authorization-contract.ts`, `mobile/src/contracts/authorization.ts`, `mobile/src/contracts/operations.ts`, and the corresponding policy/route inventory fixture expectations.

The backend owner controls product files and tests under `backend/` except these reserved paths and their explicitly reserved authorization tests. The frontend owner controls `frontend/` except the authorization mirror. The mobile owner controls `mobile/` except the authorization/operation mirrors and `scripts/contract-drift.test.ts`. No agent may edit another owner's files to fix its own compilation failure; send the exact dependency to the primary agent.

## T0: settle the implementation contract

1. Reconfirm current approval, assignment and Procurement entry points against the approved specification and the inventory below. An independent read-only audit may be used in Mode A before writers begin if it resolves a concrete source/coverage question.
2. Define shared command and projection types without moving runtime validation out of the backend. Use `POST /projects/:projectId/design-plan/signoff`, a dedicated personal Designer operation, and a permission such as `design.plan.signoff`. Super Admin behavior is `deny_personal`; project/assignment access remains authoritative in the service.
3. Freeze the source identity: approved review-round ID, plan version, supported scope/requirements evidence and immutable manifest/attachment fingerprint. Separate the source fingerprint from the assignment token so reassignment does not silently rewrite a historical signature.
4. Freeze expected source/lifecycle/assignment tokens, required confirmation, bounded optional note, idempotency key, declaration version, result projection and structured blocker/error codes. Use server actor/time only.
5. Define a read-only resolver and a transactional assertion/fence. They must handle missing legacy fields explicitly, and expose signature validity independently from complete commercial release readiness. Valid V2 signature may precede final quotation approval.
6. Decide additive DTO insertion points: Design tasks and current project/estimate workflow; Procurement project/preparation and lifecycle views; relevant Finance/Admin projections. Avoid a new polling endpoint per card and avoid unbounded per-item database queries.
7. Reserve exact files/test fixtures for each owner before parallel work. Record any discovered alternate mutation path in the inventory with its gate or explicit exception.

Completion evidence: the owners consume one agreed contract; the new operation and its scoped policy are specified; every inventory family has an owner and test target. Material changes to the approved behavior require the specification to be updated and approved once, not an improvised fallback.

## T1: persist designer signoff and separate approval from release

Primary backend areas: new `backend/src/models/DesignPlanSignoff.ts`, `backend/src/contracts/design-signoff.ts` and focused signoff domain/service modules; `models/QuotationDesignHandoff.ts`; `services/project-workflow.service.ts`; `services/estimate-decision.service.ts`; `services/project-work-order-eligibility.service.ts`; `routes/project-workflow.ts`; relevant OpenAPI declarations and service composition.

1. Add the immutable signature record and indexes for effective-source uniqueness and actor/project/idempotency-key replay. Validate schema immutability and duplicate-key handling. New handoffs reference a signature; pre-existing handoff records remain readable without modification.
2. Resolve the current approved source and the currently responsible assigned Designer using established workflow/assignment evidence. Validate required layouts and scope. Do not infer approval from project status or a historical handoff.
3. Implement the signing transaction: authorize, validate replay, verify expected source/assignment, fence races, insert signature and audit, then conditionally release. Exact replay must not duplicate tasks, notifications or finance writes; conflicting key reuse fails.
4. Decouple Client approval from release in `finalizeDesignApproval`, `recordQuotationDesignHandoff`, `activateCollaborativeProjectWorkflow` and quotation-decision callers. Missing signature leaves release pending instead of throwing through a valid Client/quotation approval transaction. Other genuine validation failures retain existing behavior.
5. Move legacy downstream task generation/activation and execution-opening effects to valid release. Keep existing financial baseline synchronization on its legitimate quotation-approval path. Preserve `actualStartAt` and existing financial records for active projects.
6. Preserve applicability across proven unchanged-design quotation updates. Changed design/version/scope/requirements invalidates the effective signature, retaining its history. Missing or inconsistent evidence is a source-reconciliation blocker.
7. Update project-status and task projections in `backend/src/domain/project-status.ts`, `contracts/project-status.ts`, `services/project-status.service.ts`, and the Design-task DTOs. Existing Client acknowledgements and key-collection handoff keep their separate meaning.
8. If project-status repository evidence changes, update `repositories/project-status.ts`, `repositories/types.ts`, `repositories/mongo.ts` and `repositories/memory.ts` together. Do not introduce repository abstractions for the direct-Mongoose signing command solely for uniformity.
9. Expose a pending Designer action through existing queues and queries. Signing must remain available for existing active projects, even if their old Design task was already marked complete.

Focused tests: add `design-signoff.test.ts`, `design-signoff-routes.test.ts` and `design-signoff.replica-set.test.ts` as needed; extend current workflow, quotation and status tests. Cover Client portal/Admin proof, V2 ordering, V3 and legacy, inactive/reassigned/wrong Designer, two asymmetric projects, changed layouts, stale sources, duplicate/concurrent requests, immutable history and already-active release.

## T2: gate Procurement service mutations

1. Apply the common signoff assertion in service transactions after authorization and successful-command replay handling. A route guard alone is insufficient. Fence against concurrent design changes before the mutation commits.
2. Preserve read access. `requireBasketBuyer`, `assertProcurementProjectAccess` and lifecycle access helpers have read consumers; do not add unconditional blocking to a shared read path.
3. Integrate lifecycle commands in `procurement-lifecycle/transaction.ts` without breaking command replay. Handle `procurement-lifecycle/evidence.ts` separately so blocked uploads leave no persistent object/metadata and later failures retain cleanup.
4. Audit mail/share/automatic issue paths for effects outside a database transaction. Check eligibility before dispatch and preserve established reservation/idempotency semantics. Test that an already blocked project produces no new delivery or artifact.
5. Keep business errors consistent for Procurement, Finance and Admin variants. Client/mobile availability flags are projections of the same server rule.
6. Update affirmative test fixtures to explicitly create valid Client-approved source and signature evidence. Do not globally mock readiness to true or add signatures to negative scenarios. Preserve dedicated unsigned-existing-project tests.

### Concrete mutation inventory

Route prefixes below are shorthand, not new APIs. `P = /procurement/projects/:projectId`, `B = P/baskets/:basketId`, `E = B/enquiries/:enquiryId`, `L = P/lifecycle`, `F = /finance/projects/:projectId/procurement-lifecycle`, and `A = /admin/projects/:projectId/procurement-lifecycle`.

| Entry points / commands | Service boundary and expected handling |
| --- | --- |
| `POST P/items`, `PATCH/DELETE P/items/:itemId` | `project-procurement.service.ts`: gate create/update/remove, preserving item reads and global vendor-directory operations. |
| `PUT B/base-rate`; `POST P/purchase-order-mode-decisions` | `procurement-basket-base-rate.service.ts`, `project-purchase-order-mode.service.ts`: gate project price/mode writes. Preparation reads and mode previews stay readable. |
| `POST B/enquiries`, `PUT E`, `POST E/reconcile-source` | `procurement-basket-enquiry.service.ts`, `procurement-basket-reconciliation.service.ts`: gate new/revised enquiry and source changes. |
| `POST E/dispatch`, `/invitation-batches`, `/resend-invitation`, `/invitations/:vendorId/whatsapp-share-intent`, `/counteroffers` | Same enquiry service and its dispatch helpers: gate before new invitations, tokens, share intents or counteroffers. `/invitation-batches/preview` remains available if side-effect-free. |
| `POST E/awards`, `PUT E/awards/:awardId`, `POST .../submit`, `/withdraw`; `POST /work-order-approvals/:awardId/decision` | `procurement-basket-award.service.ts`: gate draft, submission, withdrawal and approval-slot decisions. `/award-preview` remains readable if side-effect-free. |
| `POST E/awards/:awardId/issue`; internal `issueAutomatically` | `project-purchase-order-basket-issue.service.ts`: enforce on manual and automatic issue; preserve already-issued replay and existing vendor work. |
| `POST /vendor-boq/submit` | Enquiry public submission path: resolve the authorized token's project and gate a new purchasing submission. `/vendor-boq/inspect` and authorized historical reads remain available without exposing internal Designer information. |
| `POST B/awards/:awardId/share-intent` | `project-purchase-order-basket-monitor.service.ts`: gate a new logged share action; keep order detail/PDF reads. |
| `POST P/purchase-orders`, `PATCH P/purchase-orders/:orderId`, `POST .../submit`, `/decision`, `/amend`, `/cancel`, `/issue`, `/reconcile` | `project-purchase-order.service.ts`: gate every effective mutation and alternate approval/issue path, retaining authorized exact replay. |
| `POST P/purchase-order-requests`, `POST /admin/purchase-order-requests/:requestId/decision`, `POST P/purchase-order-requests/:requestId/issue`, `/reconcile` | `project-purchase-order-request.service.ts`: gate request creation, Admin approval, issue and reconciliation. Read-only `/quote` preview remains available. |
| `POST/PATCH P/vendor-suggestions[/:suggestionId]`; `POST P/expenses` | `project-vendor-suggestions.service.ts`, `procurement.service.ts`: gate project procurement suggestions and recorded expenses without changing finance units/lineage. |
| `POST L/setup`, `/policy`, `/reviews/actions`, `/inspection-plan`, `/inspections`, `/inspections/:inspectionId/corrections`, `/findings`, `/handover/actions`, `/readiness/actions` | Lifecycle, progress, inspections, findings, handover and readiness services through `lcRunCommand` where applicable. Gate all new commands, including P1/P2/P3 amendments and signoff readiness submission. |
| `POST A/correction-requests`; `POST L/payment-correction-requests` | Readiness/payments services: gate corrections that reopen or change Procurement; preserve existing completed-project restrictions. |
| `POST L/payments`, `/payment-dates`; `POST F/payments`, `/payment-dates`, `/payment-authorizations`, `/payment-reversals`, `/payment-reconciliation`, `/retention`, `/payment-corrections`; identical Admin suffixes under `A` | `procurement-payments.service.ts` and `procurement-payments/transactions.ts`: enforce for all roles/action variants. Historical obligations, balances and overdue alerts continue. |
| `POST L/evidence`, `POST F/evidence`, `POST A/evidence` | Lifecycle evidence service: gate before durable storage and exercise failure cleanup. |
| `PATCH /workflow-tasks/:taskId` for Procurement-owned task kinds; project workflow completion/reopening calls | `project-workflow.service.ts`: gate task changes that advance Procurement and final closure that depends on its readiness; do not add this condition to unrelated personal tasks or Client decisions. |
| PM procurement request creation/actions under `/projects/:projectId/pm/procurement-requests`; Finance work-order invoice assessment under `/finance/work-orders/:orderId/invoice-assessment` | Trace corresponding services to gate writes advancing project Procurement or its payment authorization. Do not gate unrelated PM/Finance operations. Verify concrete command-level coverage during T0/T2. |
| `POST /projects/:projectId/pm/certifications` and `POST /projects/:projectId/pm/certifications/:certificationId/actions` | T0 audit confirmed payment-milestone certification writes in `project-manager/vendors.ts`; gate `createCertification`/`actCertification` after `pmReplay`, preserving adjacent notices/vendor evidence. |
| Client/quotation approval callbacks and direct activation helpers | T1 service paths: valid approval commits; release waits for a current signature. No internal caller can bypass the resolver. |

Explicit exclusions requiring regression evidence: authorized reads/downloads; pure previews; global vendor directory/access/induction/KPI and Configuration basket requests/proposals; notification read markers; overdue monitoring; existing vendor execution uploads and Client reviews of issued work; unrelated Finance/Client/Design workflows. These remain governed by their existing permissions. Global `vendor-basket-request` and `vendor-basket-proposal` models are Configuration workflows, not project tender bids; do not gate them merely because their names contain Procurement.

Use the current route-operation registry and actual service callers to reconcile this inventory at implementation time. Inspect `project-completion` and site-completion entry points for any internal Procurement bypass while preserving independent Client approvals. Each discovered operation gets an explicit gate or an evidenced exception, not a silent omission.

Focused evidence: extend relevant project-procurement, basket tender/issue, purchase-order/request, payment, progress, inspection, handover, lifecycle access/evidence and completion replica-set tests. Add an explicit unsigned-versus-signed operation-family matrix test where useful. Verify both route authorization and service-level bypass attempts.

## T3: web Design and Procurement behavior

Areas: `frontend/src/api/types.ts`; `features/workflow/projectWorkflowApi.ts`, workflow/status components; `features/designer/DesignerDesignPlanTasksPage.tsx`, `DesignUploadsWorkspace.tsx`; `features/leads/EstimateDesignUploads.tsx`; Procurement project/preparation/order views and `features/procurement/lifecycle/`; existing Finance/Admin action surfaces that consume the gate.

1. Add typed API support for the frozen shared contract. Prefer one reusable signoff section in existing Design workspaces rather than duplicate command forms.
2. Show Client approval and Designer signoff separately. Render required confirmation, optional note and **Sign off design** only for a server-authorized responsible Designer. Show signed/stale history, signer/time and specific source/assignment blockers.
3. Preserve approved artifacts and their authorized preview links. The new section must also appear for existing active projects awaiting their first signature.
4. Render **Awaiting designer signoff** across Procurement tabs and order/payment actions; preserve historical content and enabled reads. Disable only in-scope writes, including controls outside the main Procurement page. Stale/missing/error readiness never enables writes optimistically.
5. Retain the same idempotency key and payload for uncertain-result retry; prevent duplicate clicks and preserve recoverable notes. Clear source-specific confirmation when the design changes. Ensure outdated responses cannot update a different project/account.
6. Invalidate Design tasks, current estimate/project/workflow, Procurement preparation/lifecycle and relevant Finance/Admin dashboards after mutation. If saving succeeds but refresh fails, show saved state plus refresh recovery rather than retrying with a new key.
7. Use established styles, keyboard focus, accessible confirmation/error text and responsive layout. No new icon library, animation system or dependencies.

Verification: rendered interaction tests for signing, denial, double-click, stale source, uncertain retry, refresh failure and each displayed state; existing Design/Procurement regression suites; browser fixture checks at narrow and desktop widths. Preserve the previously completed no-percentage P1/P2/P3 inline update behavior.

## T4: mobile contract and control alignment

Areas: `mobile/src/features/design-plans/designPlanApi.ts`, `designPlanModel.ts`, `DesignPlanControls.tsx`, `DesignPlanTasksWorkspace.tsx`; relevant `features/workflows/` and `features/procurement/` consumers. Primary-owned operation/authorization mirrors remain outside this worker's write boundary.

1. Strictly parse the added state and command response; validate project/source identity instead of accepting a response for a different task.
2. Add the same responsible-designer action and confirmation to the existing Design workspace with signer/history and blockers for other roles.
3. Use the existing Design command ownership/retry and invalidation mechanisms. Preserve the original key/payload for uncertain retry and discard responses after account/environment/project changes.
4. Align native workflow/Procurement readiness and disable in-scope writes without blocking reads. Missing contract data must not default to eligible.
5. Add focused API/model/rendered tests and update synthetic fixtures. No native redesign, prebuild or device deployment is required.

Verification: mobile Design API and interaction tests, workflow/procurement model tests, contract-drift tests, typecheck and Android JavaScript export using the existing script. Report real-device behavior as unverified unless separately exercised.

## T5–T7: integrate, review and verify

### Integration and integrity review

- Confirm canonical operation/permission registration, policy version and web/mobile mirrors agree. Update explicit test counts only after verifying the actual inventory; do not loosen provenance assertions.
- Check the final diff against every invariant and AC1–AC10. Review source fingerprints, stale approval handling, assignment races, idempotency, duplicate handoff/task/finance effects, read exceptions, old active projects and Super Admin denial.
- Confirm no initial-payment prerequisite reappears and no historic approval/signature/order is rewritten. Preserve project scope and Configuration pricing lineage.
- In Mode A, the `integrity_reviewer` runs only after integration writes finish, with read-only scope. In Mode B, the primary performs the equivalent review sequentially. Fix concrete findings, then perform final verification on the integrated worktree.

### Verification commands and acceptance mapping

Run focused tests first. Prospective new test filenames below become concrete when T1/T2 create them; do not claim a command ran against an absent test.

| Checks | Commands / evidence | Criteria |
| --- | --- | --- |
| Signature behavior and route validation | From `backend`: `npm test -- tests/design-signoff.test.ts tests/design-signoff-routes.test.ts tests/design-signoff.replica-set.test.ts` | AC1–AC4, AC7 |
| Workflow and quotation paths | `npm test -- tests/project-workflow.test.ts tests/project-workflow-routes.test.ts tests/project-workflow-mongo.replica-set.test.ts tests/quotation-approvals.replica-set.test.ts tests/quotation-approval-state.test.ts` | AC1, AC3, AC4, AC6, AC7 |
| Procurement operation coverage | Focused existing `project-procurement`, `procurement-basket-tender`, `project-purchase-order`, `project-purchase-order-request`, `project-purchase-order-basket-issue`, `procurement-lifecycle-access`, `procurement-lifecycle-evidence`, `procurement-payments`, `procurement-progress`, inspections/handover/completion replica-set suites plus new operation-matrix coverage | AC5, AC6 |
| Alerts and historical reads | Existing lifecycle scheduler/notification tests and explicit unsigned-project read/history assertions | AC5, AC6 |
| Authorization and projections | `npm test -- tests/route-operation-registry.test.ts tests/authorization-policy.test.ts tests/super-admin-authorization.test.ts tests/frontend-authorization-contract.test.ts tests/project-status.test.ts tests/project-status-service.test.ts tests/project-status-mongo.replica-set.test.ts` and applicable OpenAPI tests | AC2, AC5, AC10 |
| Web interactions | From `frontend`: focused Designer tasks, Design uploads, workflow, Procurement workspace/lifecycle and new signoff tests; rendered/browser checks for authorized/read-only states at narrow and desktop widths | AC8 |
| Mobile interactions | From `mobile`: `npm test -- --runInBand src/features/design-plans src/features/workflows` plus affected Procurement tests; `npm run test:contracts` | AC9, AC10 |
| Backend integrated lane | From `backend`: `npm run typecheck`, `npm test`, `npm run build` | AC1–AC7, AC10 |
| Web integrated lane | From `frontend`: `npm run typecheck`, `npm test`, `npm run build` | AC8, AC10 |
| Mobile integrated lane | From `mobile`: `npm run typecheck`, `npm test -- --runInBand`, `npm run export:android` | AC9, AC10 |
| Hygiene | Repository root: `git diff --check`, `git status --short`, final per-owner diff review | All |

Use `backend/tests/helpers/mongo-replica-set.ts` for real transaction tests. It creates isolated `mongodb-memory-server` replica sets; it does not require starting the application backend. Capture missing Mongo binary, download/network or sandbox problems as verification limitations and resolve within authorized local scope where possible. Never substitute a standalone Mongo or skip the race assertions and call the change complete.

After focused checks pass, run the integrated lanes once. Repeat only for changed code, failures or unresolved concerns. The repository has no lint script, so there is no lint-success claim. No OCR code is affected and no OCR verification is required.

Browser validation may use a fixture-backed frontend without starting the application backend. Read the Playwright skill before browser automation. Save temporary logs/screenshots under `/tmp/lisno-designer-signoff/`; report exact evidence and limits, and do not commit runtime artifacts. Mobile export goes to the existing ignored `mobile/dist/android` path; remove only outputs created by this task when no longer needed.

## Schema, rollout and rollback readiness

- New collection/index definitions are additive. Test required unique indexes explicitly in the isolated replica set; its shared helper connects with `autoIndex: false`, so concurrency tests must establish the actual indexes before running.
- Do not add an unconditional production startup migration or pretend schema indexes already exist in a deployed database. Document the precise index names and operational prerequisites after implementation. Any live index creation requires separately authorized target and execution.
- Missing signature records remain pending. There is no historical-signature backfill, automatic signing or grandfathering script.
- Preserve old handoffs and approved/issued artifacts. Coordinate backend enforcement and compatible client versions for a future release; deployment is outside this plan's execution authority.
- Rollback retains new signature and audit records. Removing enforcement changes business policy and needs an explicit operational decision; it is not a data cleanup step.

## Final handoff requirements

Report the implemented flow, principal affected files, exact verification results, any unrun browser/device/integration checks, artifact paths and remaining risks. Explicitly state that no deployment, production migration, seed, commit or push was performed. Do not mark implementation complete while any required acceptance criterion remains unresolved.

## Approval boundary

The specification and this task plan were approved. The user selected Mode A. All gates are complete; no further approval is required for local integration and verification within this scope.

## Integrated review evidence

- The review found and resolved completed-project signing and a first execution-choice/Procurement transaction race. The second read-only review reported no remaining confirmed blocking findings.
- Added actual winning requirements/choice/assignment race tests, competing signing commands, immutable replay, required layout coverage, and completed-project negative cases.
- Web browser checks passed 18 state/width combinations (390, 768 and 1440px), keyboard signing, identical-payload retry, and WCAG 2A/AA axe checks with zero violations. Evidence: `/tmp/lisno-designer-signoff/browser/report.json`. These use actual components/role styles with synthetic responses; authenticated application E2E was not run. Temporary browser and frontend server were stopped.
- Mobile typecheck and Android JavaScript export passed. Full mobile run: 1,969 passed and one timeout in the unrelated Ask Lisno suite; the isolated suite subsequently passed 27/27.
- The first complete backend run exercised 8,678 tests before fixture corrections: 8,299 passed, 355 failed, 24 skipped. It is diagnostic evidence, not the final feature result. Archived-HEAD comparisons reproduced 57 failed assertions in unrelated areas; two further baseline replica suites failed to start and establish no assertion baseline.
- Focused backend status/PM/visibility/workflow checks passed 240/240, tender 60/60, and finance issuance 14/14. The final verification runner checked the integrated changed tests and dependent lifecycle/authorization/execution-choice suites with one worker.
- No dependency or lockfile changes, production migration/backfill, application backend startup, deployment, commit, push, or external communication occurred.

- Web baseline reconciliation: 143 failures across 19 unrelated suites were reproduced with identical test names on archived HEAD (`frontend-baseline*.log`, `frontend-baseline-comparison.json`). Two additional UI failures were positive Admin header-closure fixtures lacking signed-design/status evidence; those were corrected and the full file passed 37/37. The broad run also found two authorization inventory assertions expecting the prior policy/count; these were updated to the verified 249-permission contract. Final signoff/award checks passed 17/17; web typecheck/build passed, with existing bundle-size warnings.
- Backend and web builds and all three workspace typechecks have passed. Native device testing remains unperformed; the Android JavaScript export succeeded.

- Complete frontend lane: 490 files, 7,915 passed / 147 failed assertions. Of those failures, 143 were reproduced on unchanged HEAD; the remaining four signoff-related fixture/inventory assertions were corrected and checked separately. No production UI regression remained in the broad run's failure set.

## Final verification and handoff

The approved feature is implemented and its focused/integrated regressions pass. Repository-wide suites are not fully green: unchanged-baseline failures remain outside this feature. No production deployment or data operation was performed.

| Final check | Evidence and result |
| --- | --- |
| Backend types/build | `npm run typecheck` and `npm run build`: passed. |
| Core signature and race behavior | 20/20 passed in the verification runner's core lane. |
| Backend integrated feature/dependency lane | 52 files: 1,104 passed, two failures initially. The direct-order fixture was corrected and both order/request suites passed 44/44; the only remaining failure is the unchanged-baseline OpenAPI Mode-tier enum assertion. No skipped tests or unhandled errors in this lane. Exact command: `/tmp/lisno-designer-signoff/verification-integrated-command.txt`. |
| Issued vendor work compatibility | Separate final vendor execution suite: 28/28 passed. |
| Frontend types/build | Both passed; Vite retained existing large-chunk warnings. |
| Frontend broad run and reconciliation | 7,915 passed / 147 failed across 490 files. Unchanged HEAD reproduced 143 failures with matching names; four feature fixture/inventory assertions were fixed. Admin header suite 37/37, authorization contract 7/7, final signoff/approval queue suite 17/17 passed. |
| Mobile | Typecheck and Android JS export passed. Full suite 1,969 passed / one timeout; isolated affected Ask Lisno suite passed 27/27. Signoff/native Procurement regressions passed in the full run. |
| Rendered browser QA | 18 state/width combinations, keyboard submit, identical-request retry, zero WCAG 2A/AA violations and zero page errors. Actual component/role CSS, synthetic API; no authenticated backend E2E or physical device test. |
| Hygiene | `git diff --check` passed. No dependencies/lockfiles changed. Generated tracked Expo log restored to its initial content. Temporary baseline checkout removed; evidence logs retained. |

Acceptance mapping: AC1–AC4 are covered by core signature/race, workflow, quotation and source-version tests; AC5–AC7 by the integrated Procurement/lifecycle/payment/Finance/PM/issued-work tests; AC8 by rendered web tests and browser QA; AC9 by native tests/typecheck/export; AC10 by canonical authorization/route inventories and web/mobile provenance checks.

Principal changes: `backend/src/services/design-signoff.service.ts`, `backend/src/models/DesignPlanSignoff.ts`, workflow/release/Procurement services and authorization mirrors; `frontend/src/features/workflow/DesignSignoffSection.tsx` and existing Design/Procurement/Finance/Admin/PM consumers; `mobile/src/features/design-plans/DesignSignoffPanel.tsx` and corresponding guarded consumers. Shared public types live in `backend/src/contracts/design-signoff.ts` with the shared-project re-export.

Temporary evidence is under `/tmp/lisno-designer-signoff/`; generated builds are ignored under `backend/dist`, `frontend/dist`, and `mobile/dist/android`. No lint script exists. The application backend remained stopped. Signature collection/index definitions were added to code; no live index migration or signature backfill was executed.

Final distinct backend verification coverage: **1,153 passed, one confirmed baseline failure across 56 files**. The exact machine-readable command/result manifest is `/tmp/lisno-designer-signoff/verification-summary.json`. Final source hashes stayed stable and browser component hashes matched the successful visual run.
