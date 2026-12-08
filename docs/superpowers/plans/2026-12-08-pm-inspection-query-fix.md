# PM inspection query fix task plan

Approved specification: [PM inspection query fix](../specs/2026-12-08-pm-inspection-query-fix-design.md).

## 1. Correct the loader invocation
Owner: frontend implementer. Scope: `frontend/src/features/project-manager/PMScheduledInspection.tsx`.
- Inspect and preserve the existing untracked component and related dirty inspection changes.
- Wrap the inspections API call in a zero-argument loader so TanStack Query context cannot become request parameters.
- Preserve schedule display, recording permissions, stale handling and navigation.

Acceptance: the inspections request contains only intended API parameters; no backend or workflow changes.

## 2. Add focused request regression coverage
Owner: same implementer. Scope: `frontend/src/features/procurement/lifecycle/LifecycleWorkspace.test.tsx` and existing test fixtures only if necessary.
Dependency: task 1; test may first demonstrate the failure.
- Inspect the actual inspections request URL in the rendered PM inspection test.
- Reject unexpected query keys rather than returning an unconditional success fixture.
- Verify initial loading and retry/refetch, next inspection display and the permitted record action.

Acceptance: all specification criteria are exercised without a live project mutation.

## 3. Verify and review
Dependency: tasks 1–2.
- Run `cd frontend && npm test -- src/features/procurement/lifecycle/LifecycleWorkspace.test.tsx src/features/project-manager/PMOperationsPanel.test.tsx --maxWorkers=1`.
- Run `cd frontend && npm run typecheck`.
- Run `git diff --check` and inspect the scoped delta for unrelated changes.
- Report results and limitations. No backend restart, deployment, commit or data changes.

## Execution ownership
This is one small, coupled implementation slice; parallel writers are unnecessary. In Mode A, use one bounded frontend implementer followed by an independent focused review/verification. In Mode B, implement and verify inline. Preserve all existing dirty work.

## Completion
Implemented in approved Mode A. The PM inspections loader now uses a zero-argument closure. Regression demonstrated failure before the fix and checks actual request URLs on initial load and post-save refetch, next inspection date, and recording action.

Verification: focused command above passed 24 tests across two files, independently repeated by reviewer; frontend typecheck and git diff --check passed. Independent review found no defects. Live-browser verification and full suites were not run for this localized fix. No backend edits, restarts, live mutations, deployment or commits. Existing unrelated dirty changes preserved.
