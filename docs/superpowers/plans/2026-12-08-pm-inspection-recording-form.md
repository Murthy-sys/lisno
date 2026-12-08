# PM inspection recording implementation plan

Approved specification: [PM inspection recording form](../specs/2026-12-08-pm-inspection-recording-form-design.md).

## 1. Confirm the blocker and settle eligibility
Owner: primary engineer. Capture the initial dirty paths and target diffs; preserve prior inspection work. Trace schedule owner, task state, source readiness, lifecycle state, allowed actions, record validation and evidence authorization. Inspect the affected project's state read-only if accessible; otherwise reproduce the reported state in tests and explicitly report the live verification limitation. Resolve the shared eligibility contract before dependent edits.

## 2. Align backend recording checks
Owner: backend slice. Target `procurement-inspections.service.ts`, relevant schedule/evidence helpers only if necessary, and focused backend tests. Correct the confirmed inconsistent prerequisite for a valid scheduled visit without creating lifecycle approvals or silently changing saved ownership. Keep read eligibility and submit validation consistent. Preserve planned visits, actor/project authorization, task/version/source checks, transaction semantics and recurrence. Return specific blocking information using existing response shapes where sufficient; primary engineer owns any necessary shared contract changes.

## 3. Show the PM form and optional image upload
Owner: frontend slice. Target `PMScheduledInspection.tsx`, the PM usage of `InspectionForm` in `InspectionsPanel.tsx`, `LifecycleShared.tsx` only if the existing upload field needs an optional label, and related frontend tests. Show eligible inspection inputs and Submit directly; expose accurate blocked states. Reuse authenticated evidence uploads with an explicit optional image label. Preserve other consumers of shared forms. Remount/reset the form for the next task after successful submission and refresh visit/schedule data.

## 4. Review and verify
Owner: integrated reviewer/verifier. Review ownership, stale task handling, upload linkage, no-image submission, duplicate submission and recurrence. Run focused backend inspection and evidence replica-set tests, frontend PM/lifecycle rendered tests, affected typechecks/builds, and `git diff --check`. Check the rendered PM form at desktop and narrow widths, keyboard access and error states when browser tooling permits. Report unavailable checks rather than assuming success.

## Dependencies and execution boundaries
- Only task 1 starts initially; keep one parent task in progress.
- After task 1 establishes the contract, tasks 2 and 3 may run in parallel with disjoint backend/frontend ownership. Shared API shapes are owned by the primary engineer and agreed before either consumer changes.
- Review follows integrated edits; final verification follows review fixes.
- Mode A uses bounded native agents for these independent slices and subsequent review/verification. Mode B performs the same steps inline.
- No live database mutation, restart, migration, dependency installation, commit or deployment is included.

## Acceptance trace
- Direct inputs/Submit and clear blockers: tasks 1–3; rendered eligible, missing-state, reassignment, completed and stale-task tests.
- Optional image: tasks 2–3; successful no-image and supported-image submissions, wrong-project evidence rejected.
- Assigned-PM authorization: tasks 1–2; asymmetric owner/non-owner/reassigned identities.
- History and next inspection: tasks 2–4; successful visit persists once, queries refresh, recurrence advances once, stale/repeated submit remains safe.
- Existing planned visits unchanged: tasks 2–4; focused legacy regression tests.

## Status
Specification and plan approved; Mode A selected. Implementation, independent integrity review and focused integrated verification finished. Broader verification and browser limitations are recorded below.

Read-only local database check confirmed the affected project is active, the schedule owner matches its Project Manager, and a started schedule and next task exist. The Procurement lifecycle setup record is absent. This confirms the separate lifecycle prerequisite is blocking the otherwise assigned recurring task. No live data was changed.

Backend and frontend slices are integrated. Recurring inspection recording uses the started schedule instead of requiring legacy lifecycle setup. The assigned PM sees the form directly, with optional image uploads, upload/submission coordination and stale-task recovery. Existing dirty changes remain preserved.

Independent integrity review found no blocking defects.

Final verification:
- Backend: `npm test -- tests/procurement-inspections.replica-set.test.ts tests/procurement-lifecycle-evidence.replica-set.test.ts tests/procurement-lifecycle-routes.test.ts tests/project-workflow.test.ts`: 79 passed.
- Frontend: `npm test -- src/features/project-manager/PMScheduledInspection.test.tsx src/features/procurement/lifecycle/LifecycleWorkspace.test.tsx src/features/project-manager/PMOperationsPanel.test.tsx src/features/workflow/OperationalTaskQueue.test.tsx`: 45 passed.
- Both workspaces: `npm run typecheck && npm run build`: passed. Vite reports large chunks; Mongoose reports deprecated `new` options.
- `git diff --check`: passed.
- Broader backend: `npm test -- tests/procurement-inspections.test.ts tests/project-workflow-routes.test.ts tests/project-workflow-mongo.replica-set.test.ts`: 79 passed, 1 failed. The Designer sign-off test at line 3705 lacks Procurement handover acknowledgment and receives 409. It appears outside this inspection fix; baseline causality was not verified.
- Real-browser desktop/narrow QA unavailable: Playwright CLI is absent and offline package resolution returned ENOTCACHED. Rendered interaction and axe checks passed; axe color contrast excluded under JSDOM.

No live submissions, database mutations, migrations, service restarts, commits or deployments. Full workspace suites were not run. Ignored build outputs: `backend/dist/`, `frontend/dist/`, frontend TypeScript caches under `frontend/node_modules/.tmp/`.
