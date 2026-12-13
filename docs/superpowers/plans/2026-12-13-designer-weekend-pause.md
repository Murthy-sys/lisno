# Designer weekend pause task plan

[Approved specification](../specs/2026-12-13-designer-weekend-pause-design.md). Approved. Mode A selected.

## 1. Establish calendar boundaries and regression cases

Primary owns integration. Capture dirty paths and targeted diffs before editing. Trace timezone selection, overall and stage starts, pause handling, reminder calculations and browser refresh. Identify all execution and PM consumers of the current weekday helper. Freeze the timing response contract, including how weekend and manual pauses are distinguished. Reproduce the screenshot mismatch with a fixed project clock.

## 2. Calculate counted time on the backend

Backend owner after step 1. In designer-workday-countdown.ts isolate the Designer calendar from the existing execution calendar. Count through Saturday morning, exclude Saturday 13:00 through Monday 00:00 in project local time and preserve 24 counted hours per day. Use the same boundaries for elapsed time, advancing targets and next transitions.

Apply this calendar in design-workflow-timing.ts and the Designer workflow projection, including fixed allowances and furniture elapsed time. Resolve the project timezone before acceptance or report unavailable timing. Exclude overlapping pauses once. Preserve stage starts, completion gates, allocation, recorded deadlines, prior history, appointment rules and permissions. Ensure calculated overdue states and reminders respect counted time. Keep reads write-free.

Verify Saturday 12:59:59 and 13:00, Sunday end, Monday midnight, weekend starts, multiple weekends, overlapping manual pauses, overdue stages and two timezones. Assert Saturday 12:30 to Monday 00:30 consumes one hour. Check existing PM and execution calendar results separately.

## 3. Synchronize the visible clocks

Frontend owner after step 1. Update DesignerAssignmentCountdown, DesignerDesignPlanTasksPage and Designer-specific ProjectWorkflowProgress behavior as needed. Freeze active clocks at the server boundary, display “Paused for weekend” and refresh automatically at transitions. Handle delayed responses, retries, resume after an inactive tab, project switches and manual pauses without losing time or enabling blocked actions.

Use rendered clock tests to verify both timers together across boundaries, including furniture elapsed time, waiting and completed stages, an overall overdue state and retention of total workdays. Confirm weekend pauses alone do not disable work.

## 4. Integrate and verify

Primary after steps 2 and 3. Review timing consistency, authorization and shared calendar isolation. Run focused countdown, workflow, execution and PM regression suites, both typechecks and builds, desktop and mobile browser checks, git diff --check and status inspection. Record results, test data source and any unverified states. No live writes, migrations, dependency changes or deployment.

In Mode A, backend and frontend can run in parallel on separate files after the contract is settled. Primary owns shared contracts and coordinates independent integrity review followed by verification. In Mode B, perform the same work inline.

## Execution record

Baseline captured in /tmp/weekend-status and /tmp/weekend-before.diff. The Designer calendar uses Saturday 13:00 and Monday 00:00 in project local time. PM and execution retain their weekday calendar. Direct assignments use the existing effective timezone policy where no accepted timing is available. The two Designer timers share workflow refreshes.

Browser checks used synthetic workflow responses on the Designer page. At 1440px and 390px both timers stayed frozen on Sunday, displayed the weekend label and had no horizontal overflow or axe violations. Simulated Saturday and Monday transitions switched both timers without a reload. Screenshots in /tmp/designer-weekend-1440.png and /tmp/designer-weekend-390.png. No live data was inspected or changed.
