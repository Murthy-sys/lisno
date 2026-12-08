# Compact Procurement inspections implementation plan

Approved specification: [Simple Procurement inspections](../specs/2026-12-08-simple-procurement-inspections-design.md).

Status: specification and task plan approved; Mode A selected. Tasks 1–4 complete. Independent review found and verified the fix for vendor/client project inspection task visibility. Task 5 complete: integrated verification passed.

## 1. Confirm integration boundaries
Owner: primary implementer. Complete before writers start.
- Capture working-tree status and relevant diffs; preserve unrelated work. At planning time only the new specification was untracked.
- Trace schedule reads/writes, PM task listing and task navigation, inspection recording, route authorization and query invalidation.
- Confirm how legacy planned-visit actions remain available without restoring clutter to the simplified Procurement section or changing completion rules.
- Settle the minimal shared response/task contract before parallel work. Reuse existing mechanisms and stable project/owner/task IDs.

Acceptance: specification requirements 4 and 8 have a concrete assignment-to-task-to-completion path; legacy actions are not stranded.

## 2. Implement PM ownership and task flow
Owner: backend implementer; backend files and backend tests only.
Dependencies: task 1.
- Update `backend/src/services/procurement-inspection-schedule.service.ts` to resolve the active assigned PM through canonical `resolveProjectManagerAssignment()` (operational `site_manager`, not design management `managerId`), validate explicit saves and preserve historical owners/deadlines.
- Update `backend/src/services/procurement-inspections.service.ts` and the existing PM task/inspection routes and services as needed so the assigned PM receives and completes scheduled inspection work.
- Synchronize affected operation authorization, public contracts and API inventory. Keep Procurement schedule configuration permissions unchanged.
- Preserve recurrence start/advance behavior, version/source checks, transaction boundaries, evidence controls and task deduplication.
- Cover missing/inactive PM, old Procurement ownership, reassignment, unauthorized PM, stale saves, retries and next-inspection generation with focused tests.

Acceptance: approved specification's backend/permissions/state requirements; one actionable task for the assigned PM, no access for another project's PM, preserved history.

## 3. Implement the compact section and PM interaction
Owner: frontend implementer; frontend files and frontend tests only.
Dependencies: task 1 and agreed backend contract; may run alongside task 2 after contract agreement.
- Simplify `frontend/src/features/procurement/lifecycle/InspectionsPanel.tsx`: inline interval, preselected PM owner, Reason, Save; concise status and history below.
- Remove redundant setup headings, count summary, Action needed block and separate random-window planning controls from this section.
- Retain readable historical visits, evidence and schedule changes. Keep applicable legacy actions on their established workflow surface.
- Wire the existing PM task screen to inspection recording where needed. Reuse current fields/styles and recording controls; no unrelated redesign or additional-owner feature.
- Handle loading, missing PM, stale data, mutation errors, pending Save, successful refresh and completed-project read-only state. Refresh affected task and inspection queries after changes.
- Add focused rendering/interaction coverage for default PM, save payload, status/history and PM task navigation/completion.

Acceptance: specification UI requirements 1–8, with keyboard-accessible controls and compact desktop/mobile layout.

## 4. Integrate and review
Owner: primary implementer; integration and shared-contract reconciliation.
Dependencies: tasks 2 and 3 complete.
- Inspect the combined diff for scope, correct task identity, backend-enforced ownership and consistent query updates.
- Review the full cycle: save schedule → work issued → PM task → recorded inspection → Procurement history/next date.
- Confirm no duplicate tasks, silent legacy reassignment, lost history or changed quality/payment/completion rules.
- In Mode A use an independent integrity reviewer after writers finish; in Mode B perform this review inline.

## 5. Verify and report
Owner: verification runner in Mode A; primary implementer in Mode B.
Dependencies: task 4; verify the integrated result, not concurrent edits.
- Run affected backend regression tests with `cd backend && npm test -- tests/<relevant>.test.ts`; use replica-set integration tests for changed transactional Mongo paths.
- Run affected frontend tests with `cd frontend && npm test -- <relevant-test-path>`.
- Run backend and frontend `npm run typecheck` and `npm run build`.
- Perform rendered interaction/accessibility checks and, when the local application is available, inspect compact desktop/mobile layout and PM task navigation. Do not submit real project inspections merely for verification.
- Run `git diff --check` and `git status --short`.
- Report exact passed/failed/unrun checks and any remaining limitations. Do not deploy, migrate, backfill, commit or push.

Acceptance: every specification criterion has verification evidence; disclose any unavailable live-browser or integration environment.

## Execution boundaries
Keep one parent task in progress. Investigation and contract decisions precede implementation. Only backend task 2 and frontend task 3 may run in parallel, with non-overlapping file ownership after the contract is agreed. Review and final verification follow completed writers. Mode A/B will be selected after this plan is approved.

## Integration decisions
- Use the canonical operational Project Manager assignment resolver; `managerId` is design management, not the intended inspection owner. This corrects the original evidence without changing the approved behavior.
- Project persisted scheduled inspections into the PM operational task list with kind `scheduled_inspection`; do not add duplicate workflow records or affect execution KPI.
- PM opens the existing Quality tab using `inspectionTask` and records through inspection-scoped PM lifecycle endpoints, reusing the existing inspection form.
- Keep legacy planning/recording actions in Work updates; the compact schedule section remains limited to the requested controls/status/history.

## Final verification
- Backend focused: inspection replica-set, lifecycle routes, route operation registry, lifecycle evidence replica-set: 77 tests passed.
- Frontend focused: LifecycleWorkspace, ProgressPanel, OperationalTaskQueue, PMOperationsPanel: 67 tests passed.
- Backend and frontend typecheck and production build passed. Frontend retains a large-chunk warning.
- Independent integrity review passed after correcting scheduled inspection visibility for vendor/client completion projects.
- Fixture browser checks at 1280×900 and 390×844 passed; temporary QA harness and artifacts removed. No live inspection was submitted.
- `git diff --check` passed. Full suites and live project behavior were not exercised. No deployment, migration, restart or commit performed. Build outputs remain ignored.
