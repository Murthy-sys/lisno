# Design timeline by stage implementation plan

Date 2026-12-09

[Approved specification](../specs/2026-12-09-design-stage-timers-design.md)

## 1. Establish the backend timing contract and regression baseline

Owner: backend. Scope: the Design workflow projection and assignment workday domain.

- Trace the accepted assignment and its saved Design Workdays and time zone through `project.service.ts`. Pass trusted timing evidence through the existing operational context for each authorized workflow viewer. Keep the assignment's aggregate countdown projection independent.
- Capture baseline behavior in `design-workflow-state.test.ts`, `designer-workday-countdown.test.ts`, and existing appointment and space-planning tests. Identify the completed legacy and review-backed paths before changing timer logic.
- Define the projected timing fields up front. Reuse `startsAt`, `targetAt`, `originalTargetAt`, `endsAt`, `slaAllowanceMs`, `remainingMs` and the existing state values. Add an optional calendar transition instant for weekday timers so clients can refresh at the boundary and avoid advancing an expired snapshot. Expose unavailable timing without rendering a live clock. Keep appointment-derived timing distinguishable where the UI needs to explain its deadline.
- Capture the initial dirty paths and inspect diffs for each target. The checkout currently contains an unrelated deleted spreadsheet lock file and the approved specification.

Acceptance: one server-owned contract covers both consumers. Source data comes from the same accepted assignment used by the existing Design Workdays countdown. Authorization and task-deadline fields retain their current behavior.

## 2. Allocate and project the five stage timers

Owner: backend. Dependency: task 1. Main scope: `backend/src/domain/design-workflow-state.ts`, `backend/src/domain/designer-workday-countdown.ts`, `backend/src/domain/design-workflow-instructions.ts`, `backend/src/services/design-workflow-state.service.ts`, `backend/src/services/project.service.ts`, and focused backend tests.

- Calculate all allowances in integer milliseconds. Deduct the existing 3-day Internal Kick Off, the 2-day Client Kick Off, the 2-day Key Collection, and 15% of total accepted Design Workdays to get the upload remainder. Preserve tentativeness where the Design duration is tentative. Keep fixed allowances usable when the duration or time zone is invalid. Return an explicit unavailable result when an allowance cannot be calculated.
- Derive each start and stop from the workflow's recorded prerequisites and completion evidence. Key Collection uses the confirmed appointment fields as soon as visible and the 48-hour stage fallback after Client Kick Off when there is no appointment. Preserve custom dates and let the saved appointment run through an access pause.
- Use the weekday calendar in the assignment time zone for measurement and upload. Count the intersection of open weekdays and unpaused stage time. Preserve original targets and derive effective targets from recorded pauses. Cover weekday and access pauses that overlap so they are excluded only once. Publish the next calendar transition and test a local time zone with a daylight-saving change through the shared weekday math.
- Start the upload clock at the existing upload eligibility gate. Freeze it at the existing recognized submission milestone. Ensure the legacy floor-task projection preserves historical completion and task-derived progress while allowing valid stage timing to survive the projection.
- Update stage instructions, timing bands, client copy and Client Kick Off time attribution to match the 2-day target. Preserve existing reminder cadence for the applicable stage clocks and preserve independent Key Collection appointment reminders.
- Exercise 20-day and fractional examples, small and missing durations, tentative timing, stage gating, completed history, early and late predecessor completion, due and overdue boundaries, and default and custom appointments. Check that backend results agree across authorized roles without exposing additional assignment evidence.

Acceptance: specification criteria 1–3 and 5 pass against operational projections and real workflow read entry points. The existing aggregate weekday countdown passes its regression tests. Existing action, evidence and appointment write paths keep their behavior.

## 3. Render the timers on each web tab

Owner: frontend. Dependency: the task 1 contract is fixed. Scope: `frontend/src/features/workflow/ProjectWorkflowProgress.tsx`, workflow API types and existing workflow styles, plus query handling where a boundary refresh is needed.

- Put a timing indicator on each of the five project-stage tabs in the shared workflow progress component. Move the current stage countdown into its tab so it has one accessible timer and a stable location when users select or collapse another tab. Keep the existing aggregate Design countdown and legacy floor-only deadline display usable.
- Reuse one server-anchored timer tick for the workflow. Give the timer the stage name and leave per-second screen reader live announcements disabled. Display waiting with the planned allowance, paused, due now, overdue, completed and unavailable using concise text. At a workday boundary freeze the expired projection and refresh workflow timing.
- Preserve the portal layout in the Designer workspace, disclosure state, drafts, keyboard navigation and focus. Present the Key Collection appointment deadline consistently with the existing dedicated handoff view.
- Add a five-stage fixture to the existing workflow progress tests. Cover tab selection, assignment and appointment timing, elapsed time through a refresh, waiting and completed states, paused and overdue states, and a weekday transition. Update assertions that require the old header placement while retaining single-timer and legacy coverage.

Acceptance: specification criterion 4 passes on shared Designer, client and full web views. Timer labels remain readable and operable at narrow widths and with keyboard navigation.

## 4. Render live timing in mobile workflow stages

Owner: mobile. Dependency: the task 1 contract is fixed. Scope: `mobile/src/features/workflows/WorkflowWorkspace.tsx`, workflow types, and existing mobile workflow tests.

- Show the same meaningful timing states in stage rows. Anchor countdowns to the workflow's server time and query receipt time. Use a single ticking source while a timer needs it, refresh at workday transitions, and continue from the correct time after backgrounding or refetch.
- Keep expanded stage facts, reminders, evidence and native actions usable. Cover an active countdown, a paused or waiting stage, appointment timing, completion and refresh using focused Jest coverage.

Acceptance: specification criterion 4 passes on the native workflow workspace. Backend deadlines and remaining time agree with web for equivalent workflow data.

## 5. Integrate and verify

Owner: primary. Dependencies: tasks 2–4.

- Run backend focused Vitest suites for project workflow, route coverage, operational state, designer workdays, Key Collection appointments and reminders, and space-planning completion. Run affected replica-set tests where the local environment supports them. Run backend typecheck and build.
- Run frontend focused suites for `ProjectWorkflowProgress`, `ProjectWorkflowPanel`, `DesignerDesignPlanTasksPage`, and `KeyCollectionTimer`. Run frontend typecheck and build.
- Run mobile workflow Jest coverage and mobile typecheck. Run the repository's native build or device checks when supported by the configured environment.
- Render representative workflow data locally and inspect Designer tabs at desktop and narrow mobile widths. Verify countdown, appointment, paused and completed displays, stage switching, focus, browser console and failed requests. Use fixtures or local test data.
- Review the integrated changes against all six specification criteria, run `git diff --check`, check the dirty paths, and report completed checks and any environmental limitations.

## Execution ownership

The backend timing contract is fixed before consumer changes. Backend, web and mobile work may proceed in parallel after that contract is agreed because they own disjoint paths. The primary owns integration and shared contract decisions. In inline mode the primary applies the same dependencies and completes the review and verification. In parallel mode the primary reconciles the completed slices, then runs the required independent integrity review and verification.

The requested change is local to the workflow projection and clients. It needs no migration, deployment or external service changes.
