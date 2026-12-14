# Vendor KPI and induction implementation plan

Date: 2026-12-14
Status: Implemented in Mode A. Focused verification passed; broader verification limitations recorded below.
Specification: [Approved design](../specs/2026-12-14-vendor-kpi-induction-request-design.md)

The user approved the specification on 2026-12-14. This plan implements its eight acceptance criteria (AC1–AC8). Execution mode: A, parallel sub-agents. Keep only one parent task in progress; children of that task may run concurrently only under Mode A and the ownership rules below.

## Contract and architecture decisions

- Keep `POST /procurement/vendor-kpis/:vendorId/requests` as the compatible entry point, but route its implementation through combined onboarding orchestration. Existing clients cannot bypass induction by sending the old input shape.
- Preserve existing KPI detail fields and add an onboarding summary describing the combined attempt, outstanding vendor actions, delivery status, eligibility and expected versions. New clients use this summary instead of inferring request eligibility from self-KPI alone. Legacy `request` continues describing the KPI child; it must not be repurposed as an induction request.
- Add optional onboarding/induction expected-version fields to the request input. New clients always supply them. Legacy inputs retain their KPI version check; the backend reads and fences induction state inside the transaction, so omitted fields never permit overwriting a submission or approval.
- Introduce an additive `VendorOnboardingRequest` record with vendor ID, monotonic version, actor ID, idempotency key and normalized input hash, child request IDs, recipient identity hash, requested/sent timestamps and safe delivery status. Add unique vendor/version and vendor/idempotency indexes. Do not store raw tokens. Existing request collections remain the public submission source of truth.
- Extract narrowly scoped request preparation/finalization helpers from KPI and induction services. These helpers accept the caller's Mongo session and never send email or start nested transactions. Combined orchestration owns preparation, one transport call and correlated finalization. Standalone induction correction remains supported and must respect the same vendor write fence.
- Extend the KPI delivery abstraction and both SMTP/SendGrid implementations to accept the participating forms and completion statuses. The existing KPI mail configuration supplies the single combined email. Standalone induction delivery retains its configuration. Use a shared template builder to keep HTML/text content consistent.
- Require the appropriate operation authorization for every child created, including legacy calls through the KPI route. Keep rate limits and public token policies. Additive contract fields must be reflected in Zod, OpenAPI and client types.
- Activation is derived from current vendor self-KPI, Procurement KPI and induction approval, with Inactive/Archived overriding all gates. Existing profile/address rules and financial caps remain unchanged. No stored lifecycle rewrite or grandfathering.

## Task 1: Freeze contracts and trace compatibility

Owner: Primary agent. Dependencies: approved task plan and selected execution mode.

Affected areas: `shared/knowledge/vendorKpi.ts`, backend KPI/induction contracts, route-operation registry and OpenAPI, service composition in `backend/src/app.ts`, additive onboarding model contract.

Work:

- Capture the dirty-path set and inspect relevant diffs before editing. The current dirty set contains only the approved specification, which remains preserved. Recheck at implementation start.
- Trace all activation consumers, service factories, SMTP/SendGrid/test mailers, web/mobile request entry points and existing transactional test harnesses.
- Define the onboarding response/eligibility states and optional expected-version inputs, including all-complete, missing-profile, archived, pending, cooldown and awaiting-Procurement states.
- Define deterministic reconciliation for missing, sent, expired, failed, consumed, approved, rejected, changes-requested and reopened children. A pending review must survive a resend. Both approved/completed components must remain intact.
- Confirm existing issued-work authorization remains independent of new-request eligibility. If changing the derived gate would block existing work, bound a compatibility correction to that path without broadening permissions.
- Freeze shared shapes and ownership before parallel writers begin. Contract adjustments within the approved behavior are reconciled centrally; a material behavioral change returns to the specification gate.

Verification: typecheck the shared consumers when the contract slice is coherent; review mappings against AC1, AC4–AC7. No remote actions.

## Task 2: Implement combined workflow and clients

Dependencies: Task 1. This is one parent task with the following bounded slices.

### 2A. Backend delivery, persistence and activation

Owner: Backend implementer in Mode A; primary agent in Mode B.

Owned paths: `backend/src/services/vendor-kpi.service.ts`, `vendor-induction.service.ts`, new onboarding orchestration/helper modules, `vendor-kpi-mailer.ts`, SMTP/SendGrid KPI adapters and template helper, new onboarding model, relevant existing request models if required, `backend/src/domain/vendor-readiness.ts`, affected backend tests. No shared or client writes.

- Implement transactional preparation with current actor authorization, vendor fence, expected-version checks, idempotency, cooldowns and safe standard-checklist publication. Respect applicable custom questionnaires and immutable history.
- Create only outstanding children. When replacing eligible unsubmitted requests, explicitly supersede prior links in the same transaction. Keep submitted KPI and pending/approved induction untouched.
- Preflight delivery before writes. Send one email with independent links and accurate completion/expiry text. Keep token-bearing data out of logs, audits and staff responses.
- Finalize correlated delivery under the same vendor fence, rechecking recipient/type/current-child identities. Handle an independent induction request racing delivery without marking obsolete links successful.
- Preserve same-key replay without another send. Recover stale pending attempts safely; explicit new attempts use fresh tokens and cannot erase successful submissions. Cover provider success followed by finalization uncertainty without claiming exactly-once receipt.
- Apply the third activation gate and update backend explanations and eligibility consumers where needed. Preserve work-order/award induction proofs and already-issued artifacts.
- Add focused domain, mail-template, route and replica-set tests as the behavior is implemented.

Primary-owned integration paths: shared contracts, `backend/src/app.ts`, environment/composition wiring, route authorization registry, route schemas and OpenAPI. The primary agent integrates these sequentially using the frozen backend interface; a backend writer requests changes rather than editing these files concurrently.

Acceptance: AC1–AC7, including every activation combination and lifecycle override.

### 2B. Web Procurement workflow

Owner: Frontend implementer in Mode A; primary agent in Mode B.

Owned paths: `frontend/src/features/procurement/VendorKpiStaffPage.tsx`, `VendorInductionStaffPanel.tsx`, `vendorKpiApi.ts`, related presentation/query invalidation utilities and relevant frontend tests. No backend/shared/mobile writes.

- Present “Request KPI and induction”, precise outstanding-action states and combined delivery notices from the backend summary.
- Permit induction completion requests when self-KPI is already submitted. Show Procurement review/rating actions when no vendor response is outstanding; retain reasoned induction correction controls.
- Preserve separate score-save and checklist-verification actions. Explain that all three onboarding gates are required for Active status.
- Refresh KPI, induction, directory, selection/suggestions and access queries affected by requests, ratings and reviews; avoid stale success labels after conflicts.
- Preserve existing form layout and public forms; change public completion copy only where needed to avoid implying that one submission completes onboarding.
- Add rendered tests for normal onboarding, partially completed vendors, permission loss, failed delivery, stale versions, missing profile and review/activation transitions. Check keyboard access and narrow layouts.

Acceptance: AC1, AC3, AC5, AC7–AC8.

### 2C. Mobile Procurement workflow

Owner: Separate mobile-scoped implementer in Mode A; primary agent in Mode B.

Owned paths: `mobile/src/features/procurement/VendorKpiStaffScreen.tsx`, `VendorInductionStaffSection.tsx`, directly related mobile activation/presentation/query utilities and their tests. No backend/shared/frontend writes.

- Consume the same frozen onboarding summary and expected versions as web.
- Match request eligibility, delivery feedback, activation explanations and post-mutation refresh behavior.
- Preserve existing React Native controls and accessibility conventions; include rendered state and interaction coverage.

Acceptance: AC5, AC7–AC8.

Parallel safety: In Mode A, 2A, 2B and 2C can run concurrently after contracts settle. Each writer receives explicit ownership and instructions that other writers are present and their edits must not be reverted. Primary handles shared integration. In Mode B, perform all slices sequentially without implementation subagents. Never run final verification against a worktree still being edited.

## Task 3: Reconcile and review integrity

Owner: Primary agent; use `integrity_reviewer` in Mode A after writers finish, equivalent inline review in Mode B. Dependencies: Task 2 complete.

- Inspect the integrated diff and audit every request entry point for KPI-only bypasses.
- Reconcile independent submission consumption, child supersession, request retries, email/type changes during delivery, checklist snapshots and immutable approvals.
- Verify operation-specific permissions with distinct actors/vendors; ensure read-only staff cannot initiate either request or approve induction.
- Verify inactive/archive overrides, existing-vendor transition and access to already-issued work. Check directory/detail/selection agreement and unchanged allocation policy.
- Confirm additive index/model initialization follows the repository's established mechanism. No live migration, backfill, seed or auto-approval. If an operational index rollout is needed, document it and keep execution outside this task.
- Resolve confirmed issues before final verification. Material scope changes require revising the approved artifact.

Acceptance: AC1–AC8 integrity review, with findings tied to concrete files/tests.

## Task 4: Verify integrated result and hand off

Owner: Primary agent; use `verification_runner` in Mode A after review/fixes finish, equivalent sequential verification in Mode B. Dependencies: Task 3.

Focused checks, extending existing tests or adding named focused files as appropriate:

- Backend: `cd backend && npm test -- tests/vendor-kpi-domain.test.ts tests/vendor-induction-domain.test.ts tests/vendor-induction-standard.test.ts tests/vendor-kpi-routes.test.ts tests/vendor-induction-routes.test.ts` plus the added onboarding/mailer tests.
- Transactional backend: `cd backend && npm test -- tests/vendor-kpi.replica-set.test.ts tests/vendor-induction.replica-set.test.ts tests/vendor-readiness.replica-set.test.ts` plus the new combined-request replica-set test. Use the existing isolated replica-set harness; skipped tests do not count as passing evidence.
- Web: `cd frontend && npm test -- src/features/procurement/VendorKpiWeb.test.tsx src/features/procurement/VendorInductionWeb.test.tsx src/features/procurement/VendorDirectory.test.tsx` plus any affected access/award/selection tests.
- Mobile: `cd mobile && npm test -- --runInBand src/features/procurement/VendorKpiStaffScreen.test.tsx src/features/procurement/ProcurementVendorsWorkspace.test.tsx` plus affected induction and activation tests.

Broader checks after focused checks pass:

- `cd backend && npm run typecheck && npm test && npm run build`
- `cd frontend && npm run typecheck && npm test && npm run build`
- `cd mobile && npm run typecheck && npm run test:contracts && npm test -- --runInBand && npm run export:android`
- `git diff --check` and `git status --short`

Rendered verification: use local test data and mock mail delivery, inspect desktop and narrow web layouts for request, partial completion, failure/retry, awaiting review and approved states. Verify accessible names, focus and keyboard flow. Run React Native rendered interaction tests; report separately whether a device/emulator run was available. No real vendor email.

Acceptance coverage ledger:

| Criterion | Required evidence |
| --- | --- |
| AC1 | One mailer invocation, two independent usable links, both vendor types |
| AC2 | All eight gate combinations plus Inactive/Archived overrides |
| AC3 | Incomplete verification rejected, approval activates with KPI gates, reopen removes eligibility |
| AC4 | Disabled/no writes; failure, concurrency, expiry, duplicate/retry and uncertain delivery under a real replica-set harness |
| AC5 | KPI-only, induction-only, pending review, approved/custom-checklist and legacy-link compatibility |
| AC6 | Asymmetric vendor/actor authorization, mismatched tokens and stale versions |
| AC7 | Directory/detail/selection/access consistency, cache refresh, issued-work preservation |
| AC8 | Web/mobile rendered states, responsive/keyboard checks, typechecks/builds and hygiene |

No lint claim: the repository has no lint script. No new dependency or lockfile change is planned. Ignored test/build outputs may include `backend/dist`, `frontend/dist`, `mobile/dist/android` and local visual QA outputs; report actual paths and remove only newly generated disposable artifacts when safe.

Handoff must list implemented behavior, principal decisions, changed areas, exact test results, skipped/unrun checks, remaining risks and artifact paths. Explicitly state that no commit, push, deployment, live migration, production mutation or external vendor message occurred. If replica-set or rendered checks are unavailable, report the remaining verification gap rather than calling the work fully verified.


## Execution ledger

- Task 1 complete: additive onboarding contract frozen in shared/backend KPI types; legacy request fields retained; route enforces induction permission too. Initial dirty set contained only this plan and the approved specification.
- Task 2 complete: backend, web and mobile writers finished their non-overlapping slices. Primary integrated shared contracts, HTTP/OpenAPI, index initialization and issued-work compatibility.
- Read-only access audit found eight existing issued-work consumers of effective activation. Primary is preserving their prior lifecycle plus both-KPI access predicate while keeping induction mandatory for new eligibility; this implements the approved compatibility requirement.
- Task 3 complete: independent integrity review found no confirmed correctness/security defect. Task 4 complete with limitations: focused tests/builds passed; broad failures and interrupted full runs are documented below.


### Early verification evidence

- Primary: KPI route + actual-readiness vendor-work replica-set suites passed, 42 tests. The work suite now verifies missing induction retains issued work while new eligibility is Under Review, and losing a KPI blocks issued work without affecting the second vendor.
- Primary: execution, vendor projects, project status and issued-work onboarding suites: 69 passed, one design-render pending-action expectation failed. Route registry: 43 passed, four inspection-route/count expectations failed.
- Confirmed those five failures on an isolated unchanged HEAD archive: 55 passed / 5 failed across project-status and route-registry suites. The isolated baseline required local-loopback permission for Mongo/HTTP tests.
- Mobile writer: 18 rendered tests passed. The unrelated `DesignSignoffPanel.tsx:62` missing `awaiting_designer_renders` label fails mobile typecheck; reproduced with the unchanged HEAD archive.
- New onboarding model is registered in normal application-index initialization. No migration/backfill or database startup against production was performed.

- Web writer: 66 focused rendered tests and frontend typecheck passed. Playwright mocked-API interaction and visual checks passed at 1440×1000 and 390×844; no horizontal overflow or console errors. Temporary screenshots were removed and local browser/server stopped.
- Backend writer: initial core replica-set checks passed (32 tests); mailer/activation matrix passed (12 tests). Final expanded race checks are being collected before final verification.

- Backend final focused expansion passed: 15 combined-request replica-set cases and 12 mailer/activation cases (27 total). Typecheck passed. Integrity reviewer verified atomic correlation, token isolation, lifecycle overrides, preserved issued-work authority, query refresh and startup index registration.
- Remaining review coverage gap is being closed with a standard-checklist combined-request/verification integration test. Mobile device/emulator QA remains unperformed; web browser QA used mocked APIs.

- Standard-checklist coverage gap closed: combined delivery, scoped uploads, standard vendor answers, KPI submission/scoring, incomplete verification rejection without a review write, and valid approval/activation now pass in the 16-case onboarding replica suite. No product changes followed integrity review.
- Verification runner's integrated focused checks passed: backend 95 tests, web 65 tests, mobile 18 tests. Broad suites and independent builds are running; the added standard case is included in subsequent backend verification.


### Integrated verification status

- Independent integrity review and follow-up review of the standard integration test found no confirmed defects.
- Backend and frontend typechecks/builds passed; Android export passed. Mobile typecheck retains its HEAD-confirmed design-signoff type error.
- Final onboarding replica suite passed 16/16. Broader focused verification passed backend 95 tests, frontend 65 tests and mobile 18 tests before the extra standard case; the final onboarding rerun includes it.
- Mobile full suite completed with 2,001 passed / 4 failed (197/200 suites passed). Two contract-provenance failures and the estimate margin/save failure are reproduced on HEAD; the remaining message-action failure is being checked for transience.
- Unconstrained backend/frontend full-suite runs were interrupted (exit 130) after substantial resource contention. They are incomplete, not passes. Bounded vendor-adjacent reruns and baseline comparisons are used to distinguish regressions. No blanket claim is made that every broad-suite failure is pre-existing.
- Bounded frontend profile/basket editor reruns passed; the vendor assignment acknowledgment failure is under baseline comparison. Backend pricing failures identify missing Material Category fixture data; PM quality identifies a payment-label mismatch; award test fails unchanged inspector setup before the induction decision.
- Production builds emitted existing frontend large-chunk warnings. No dependencies or lockfiles changed. Build artifacts are ignored at `backend/dist`, `frontend/dist`, and `mobile/dist/android`; verification logs are under `/tmp/lisno-final-*.log`.


## Final verification and handoff

Implementation and independent integrity review are finished. No confirmed regression remains in the onboarding workflow. This is not a claim of fully passing repository verification.

| Workspace | Command (from workspace directory) | Result |
| --- | --- | --- |
| Backend | `npm test -- tests/vendor-onboarding.replica-set.test.ts tests/vendor-onboarding-mailer.test.ts tests/vendor-kpi-routes.test.ts tests/vendor-induction-routes.test.ts tests/vendor-readiness.replica-set.test.ts tests/vendor-work.replica-set.test.ts` | 95 passed before the extra standard case |
| Backend | `npm test -- tests/vendor-onboarding.replica-set.test.ts` | Final 16 cases passed, including standard checklist/uploads/verification |
| Backend | `npm run typecheck`; `npm run build` | Both passed |
| Frontend | `npm test -- src/features/procurement/VendorKpiWeb.test.tsx src/features/procurement/VendorInductionWeb.test.tsx src/features/procurement/VendorDirectory.test.tsx` | 65 passed |
| Frontend | `npm run typecheck`; `npm run build` | Both passed; existing large-chunk warning |
| Mobile | `npm test -- --runInBand src/features/procurement/VendorKpiStaffScreen.test.tsx src/features/procurement/ProcurementVendorsWorkspace.test.tsx` | 18 passed |
| Mobile | `npm run typecheck` | Failed at unchanged `DesignSignoffPanel.tsx:62` |
| Mobile | `npm run test:contracts` | 2 passed / 2 failed, identical on HEAD |
| Mobile | `npm test -- --runInBand` | 2,001 passed / 4 failed; 197 suites passed / 3 failed |
| Mobile | `CI=1 EXPO_OFFLINE=1 npm run export:android` | Passed |
| Backend and frontend | `npm test` | Interrupted, exit 130, due substantial worker contention; full suites incomplete |
| Repository | `git diff --check` | Passed |

Bounded follow-up checks:

- Backend pricing/PM quality/award failures reproduce on unchanged HEAD: six failures, 54 passed across `material-vendor-pricing.replica-set.test.ts`, `project-manager-vendors-quality.replica-set.test.ts`, and `project-purchase-order-basket-issue.replica-set.test.ts` with `--maxWorkers=1`. Causes: missing Material Category fixtures, payment-label mismatch, and inspector setup. These were not altered by this task.
- Frontend `VendorBasketAssignmentEditor.test.tsx`, `VendorAssignmentList.test.tsx` and `ProcurementVendorProfile.test.tsx` with `--maxWorkers=1`: 90 passed / one missing acknowledgment-button failure, identical on HEAD. Profile and basket-editor tests pass when contention is removed.
- Mobile estimate margin/save and contract-provenance failures reproduce on HEAD. `MessageActionSheet.test.tsx` remains an unresolved unrelated-suite discrepancy: current 8/9 pass, HEAD 9/9 pass; duplicate text selector, with message source/test/select dependency unchanged by this task. No unsupported baseline claim is made for this failure.
- Existing project-status and route-registry failures were also reproduced on HEAD (five failures).
- Playwright writer checks passed desktop 1440×1000 and narrow 390×844 mocked-API request interactions, keyboard/accessibility checks and visual inspection; screenshots removed. No physical mobile device/emulator run.

Principal affected areas: shared/backend KPI contracts; onboarding request model and startup indexes; KPI/induction orchestration and mailers; activation domain and issued-work access predicate/consumers; Procurement web/mobile request and verification screens; regression tests. No dependency or lockfile changes.

Ignored build outputs remain at `backend/dist`, `frontend/dist`, `mobile/dist/android`; verification logs are in `/tmp/lisno-final-*.log`. The generated tracked Expo export log was restored to its initial HEAD content. The temporary isolated HEAD source archive was removed after comparisons; no user files were removed. No lint command exists or was claimed.

No commit, push, deployment, live migration, backfill, production mutation or external vendor email was performed. Existing vendors missing approved induction become Under Review for new eligibility; already-issued work retains its prior authorization requirements. Production rollout remains outside this task.
