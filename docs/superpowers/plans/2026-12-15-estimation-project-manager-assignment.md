# Estimation Project Manager assignment task plan

## Authority and source of truth

The user approved the [specification](../specs/2026-12-15-estimation-project-manager-assignment-design.md), approved this plan and selected Mode A. This plan implements AC1–AC6 without expanding permissions or changing other project-creation modes.

## Execution status

- Task 1 complete: estimator creation and legacy handoff are the two default-resolution paths to change. Receipt fingerprints remain unchanged. Existing assignment supports null ownership and synchronizes tasks transactionally; downstream generation preserves a null owner.
- Tasks 2–3 complete: `estimation_backend` implemented backend creation/handoff and tests; `estimation_frontend` implemented the estimator form and tests. Existing assignment production code required no changes. Added null-project/null-task ownership assignment coverage and estimator-denial/inactive-target checks.
- Task 4 complete: integrated integrity review found no confirmed defects. Independent verification passed 241 backend tests, 71 frontend tests, both typechecks/builds, release verification and diff hygiene. Desktop/mobile browser checks passed. Two broader failures reproduced on untouched HEAD: vendor-city filtering and collaborative design approval's procurement-handover prerequisite; these unrelated paths are unchanged.
- Task 5 complete: implementation and verification results recorded below. Deployment remains a separate user action.

Initial dirty paths: only the new specification file. Before implementation, capture status and relevant target diffs again; preserve unrelated work. No dependencies, migration, commit, push or deployment are planned.

## Ownership and dependency order

Keep one parent task active at a time. The implementation slices in task 2 may run concurrently only in approved Mode A, after task 1 settles their contract. In Mode B, the primary agent performs all tasks sequentially.

### 1. Confirm creation and assignment contracts

Owner: primary agent. Dependencies: approved plan and selected execution mode. Acceptance: AC2, AC4, AC5.

- Trace estimator initiation, legacy unlinked-estimate handoff, idempotency fingerprints/receipts, audit metadata and workflow owner generation.
- Confirm nullable ownership is represented without a fallback, and that existing linked projects and replayed requests retain any later assignment.
- Keep the existing shared default resolver for non-estimator callers. Identify descriptions/types needing clarification without changing strict payload validation.
- Capture focused baseline results and document any pre-existing failures. Settle any cross-layer contract before assigning writers; materially different behavior returns to the specification gate.

### 2. Implement estimator creation and form changes

Dependencies: task 1. Acceptance: AC1, AC2, AC5.

**Backend slice owner:** backend implementer in Mode A; primary agent in Mode B. Exclusive ownership: relevant `backend/` source, contracts/OpenAPI descriptions and backend regression tests.

- Update `backend/src/services/admin-project.service.ts` so estimator creation uses a null PM and does not resolve or validate the shared default. Valid legacy default-version fields remain accepted without influencing owner selection.
- Preserve non-estimator default resolution, other validation, actor authorization, idempotency receipt compatibility and replay semantics. Creation audit must accurately record unassigned ownership.
- Update `backend/src/services/estimate-project-handoff.ts` for new legacy estimation projects; preserve linked-project ownership and immutable approval/reviewer history.
- Inspect downstream task creation for null ownership. Make only changes necessary to preserve the approved unassigned state, with memory/Mongo behavior aligned.
- Add regression cases to existing initiation, admin-project and handoff coverage: missing/inactive/stale defaults, old-client version payload, rejected PM injection, replay after assignment, existing linked owner and unchanged non-estimator behavior.

**Frontend slice owner:** frontend implementer in Mode A; primary agent in Mode B. Exclusive ownership: relevant `frontend/` source and frontend regression tests.

- Update `frontend/src/features/admin/AdminProjectInitiationDialog.tsx` in estimator mode to omit the PM display, default query dependency, notices/retry controls, version payload and default-readiness submit blocker.
- Preserve shared dialog behavior for other modes and all unrelated validation, submission feedback, focus and accessible labels.
- Update `frontend/src/features/leads/LeadDashboard.test.tsx` and `frontend/src/features/admin/AdminProjectInitiationDialog.test.tsx` to verify successful estimator submission without fetching defaults, absence of PM UI/version fields, and unaffected alternate modes.

Writers must not edit each other's paths or revert others' work. The primary agent owns integration and both planning documents. Share contract changes immediately.

### 3. Verify assignment and downstream compatibility

Owner: primary agent, with bounded fixes returned to the respective slice owner if needed. Dependencies: both task 2 slices complete. Acceptance: AC2–AC5.

- Reuse the existing People & assignments PM editor beside Procurement; do not introduce a new selector or permission model.
- Verify explicit unassigned display and successful Super Admin assignment before and after a site-execution task exists.
- Exercise canonical project/task synchronization, real actor audit records, optimistic concurrency, query refresh and manager access using two projects and asymmetric users.
- Confirm estimator denial and rejection of inactive/ineligible users and stale versions. Preserve existing scoped-admin permissions and Procurement behavior.
- Verify assignment does not reset financial values, approval history or issued reviewer identities. Keep genuine downstream PM prerequisites intact.
- Extend existing assignment tests only for uncovered behavior; change assignment production code only where required to support the approved unassigned flow.

### 4. Integrated integrity review and verification

Dependencies: task 3 and all writers finished. Acceptance: AC1–AC6.

In Mode A, run a read-only `integrity_reviewer`, resolve confirmed findings, then run `verification_runner` on the integrated result. In Mode B, the primary agent performs the equivalent review and checks sequentially.

Verification matrix:

| Criteria | Required evidence |
| --- | --- |
| AC1 | Rendered estimator form has no PM/default dependency; successful submission with absent/unavailable/stale defaults; unrelated required fields still enforced. |
| AC2 | Initiation and legacy handoff tests assert null owner; existing linked projects and replay after assignment retain their owner. |
| AC3 | Assignment interaction plus backend transactional tests cover unassigned projects, task synchronization, audit, access and cache refresh; Procurement remains functional. |
| AC4 | Two-project/asymmetric-user tests reject estimator assignment, inactive/ineligible targets and stale versions without leaking access. |
| AC5 | Non-estimator default behavior and existing validation pass; approvals, reviewers and financial fields remain unchanged in affected paths. |
| AC6 | Focused tests, replica-set tests, affected workspace typechecks/builds, rendered interaction/accessibility checks and diff hygiene have recorded results. |

Start with existing focused suites, selecting the relevant tests after task 1 identifies handoff coverage:

- Backend: `admin-projects.test.ts`, `project-initiation-default-creation.test.ts`, `project-manager-assignment.test.ts`, `project-manager-assignment-sync.test.ts`.
- Mongo replica set: `admin-projects-mongo.replica-set.test.ts`, `project-initiation-default-creation.replica-set.test.ts`, `project-manager-assignment.replica-set.test.ts`, `project-manager-assignment-sync.replica-set.test.ts`, `procurement-project-identity.replica-set.test.ts`, plus the identified transactional handoff suite.
- Frontend: `LeadDashboard.test.tsx`, `AdminProjectInitiationDialog.test.tsx`, `ProjectPeopleAssignments.test.tsx`, `ProcurementProjectIdentityPanel.test.tsx`.

Use `cd backend && npm test -- tests/<suite>` and `cd frontend && npm test -- <test-path>` for focused runs. Follow the repository's replica-set setup without weakening transaction requirements. Run `npm run typecheck` and `npm run build` in both workspaces. Broaden tests when shared-path changes or findings justify it; record every unavailable or failing check accurately. There is no repository lint script.

Include rendered desktop/mobile form checks for labels, focus and submission, and assignment-panel interactions. Use existing browser tooling when available; report any visual checks that could not run. Finish with `git diff --check`, final diff review and `git status --short`.

### 5. Handoff

Owner: primary agent. Dependencies: task 4 findings resolved or explicitly reported.

Report changed files, behavior, exact checks/results, unrun checks and remaining risks. Record temporary build/test outputs without committing them. No schema migration is needed. Production deployment remains a separate user action; the local implementation must not be described as deployed. Rollback must preserve newly unassigned projects and all subsequent assignments.

## Final verification evidence

### Follow-up: Render frontend build after merge

Merge `2bde69f3` combined the estimator-specific change with optional defaults for other initiation modes, leaving references to undefined `resolvedDefaults` and `managerDisplay`. Reconciled both behaviors in `AdminProjectInitiationDialog.tsx`: estimator mode skips defaults entirely, while other modes accept resolved unconfigured/unavailable defaults as unassigned and retain version checking. Restored the optional manager display and corrected the merged parameterized test so it actually exercises both modes instead of asserting a disabled admin form for every case.

Follow-up verification: `cd frontend && npm test -- src/features/admin/AdminProjectInitiationDialog.test.tsx src/features/leads/LeadDashboard.test.tsx` passed 63 tests; `cd frontend && npm run build` passed, including TypeScript and Vite; `git diff --check` passed. Logs: `/tmp/lisno-frontend-merge-tests.log`, `/tmp/lisno-frontend-merge-build.log`. Existing large-chunk warning remains. No backend changes, dependencies, commit, push or deployment. Full suites and repeat browser QA were not run for this merge repair.

### Original implementation checks

All commands below exited 0 on the integrated implementation:

```sh
# backend: 237 tests passed across 10 suites
npm test -- tests/admin-projects.test.ts tests/project-initiation-default-creation.test.ts tests/estimate-client-decision.test.ts tests/project-initiation-default-creation.replica-set.test.ts tests/estimate-client-decision-mongo.replica-set.test.ts tests/project-manager-assignment.test.ts tests/project-manager-assignment-sync.test.ts tests/project-manager-assignment.replica-set.test.ts tests/project-manager-assignment-sync.replica-set.test.ts tests/admin-projects-mongo.replica-set.test.ts --maxWorkers=1
# backend: 3 passed, 55 excluded by filter
npm test -- tests/project-workflow-mongo.replica-set.test.ts -t 'commercial approval handoff' --maxWorkers=1
# backend: 1 passed, 3 excluded by filter
npm test -- tests/procurement-project-identity.replica-set.test.ts -t 'carries an Estimator-confirmed Lead city' --maxWorkers=1
# frontend: 71 tests passed across 4 suites
npm test -- src/features/admin/AdminProjectInitiationDialog.test.tsx src/features/leads/LeadDashboard.test.tsx src/features/admin/ProjectPeopleAssignments.test.tsx src/features/admin/ProcurementProjectIdentityPanel.test.tsx
# each of backend and frontend
npm run typecheck
npm run build
# repository root
node scripts/release.mjs verify-local
git diff --check
git status --short
```

Browser evidence: synthetic data at 1440×1000 and 390×844; no overflow, no PM control or defaults request, zero form axe violations. Mobile invalid submission retained required-field validation and focused Client name. Existing synthetic harness had an unrelated missing revision-approvals endpoint; isolated form interaction tests passed. Browser/server stopped after validation.

Full repository suites were not run. Earlier broader runs reproduced two failures on untouched HEAD: vendor-city filtering and collaborative Design approval requiring procurement-handover acknowledgement. They are not fixed by this task and were excluded from the final focused subsets. Temporary baseline checkout was removed. Initial parallel replica-startup failures did not recur with sequential execution.

Non-failing warnings: existing Mongoose deprecated `new` option and Vite chunks over 500 kB. Corrected an existing assignment-test fixture to represent an unassigned Designer as intended; assignment product code was unchanged.

Ignored generated outputs: `backend/dist`, `frontend/dist`, `.release`. Logs: `/tmp/lisno-estimation-final-*.log` and `/tmp/lisno-estimation-backend-*.log`; synthetic screenshots: `/tmp/lisno-estimation-desktop.png`, `/tmp/lisno-estimation-mobile.png`. No dependencies, migration, commit, push, production mutation or deployment. The frontend verification build targets the local API; production must use its production build configuration through the existing release process.
