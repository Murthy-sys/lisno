# Project Manager inspection recording form

## Goal
Allow the assigned Project Manager to enter inspection details, optionally upload images, and submit the scheduled visit from Project → Quality → Scheduled inspection.

## Evidence
- The supplied screenshot displays the next inspection date but no recording controls.
- `PMScheduledInspection.tsx` hides the entire form unless `allowedActions` includes `record_scheduled` and the user opens a separate recording button.
- The backend accepts schedule configuration without lifecycle state, but its recording action and visit validation require lifecycle state. This is a possible inconsistent prerequisite; the affected project's actual saved state has not yet been verified.
- The shared inspection form already supports authenticated evidence attachments. Reuse this path.

## Requirements
1. Show the recording form directly for the assigned PM's actionable current inspection, including inspection time, inspected items, notes and Submit inspection.
2. Include a clearly labelled optional image upload. A normal inspection can be submitted without an image. Retain existing evidence requirements for corrective findings where applicable.
3. Explain genuine blockers beside the inspection instead of silently hiding all actions. Distinguish ownership/reassignment, unavailable source, completed project, stale task and missing schedule.
4. Trace the affected project's read/action/write checks and correct the inconsistent prerequisite preventing a valid scheduled inspection from being recorded. Keep read and submit eligibility aligned. Do not manufacture lifecycle approvals or silently reassign saved schedules.
5. Successful submission stores the visit and optional attachments, updates history and advances the recurring task exactly once. Refresh the related PM and Procurement data.

## Invariants and scope
Preserve backend assignment authorization, project isolation, source/version checks, immutable visit history, original task deadlines, upload validation and idempotency. No changes to payments, bids, general quality checks or project completion rules. No new dependencies, live data migration, automatic restart or deployment.

## Acceptance and verification
- Assigned PM sees inputs and Submit for an eligible scheduled task without an extra reveal step.
- Submit works with no image and with a supported image attached to the same project and inspection.
- Unauthorized PM and reassigned owners cannot submit; missing prerequisites show a specific explanation.
- Repeat submission and stale tasks do not duplicate visits or recurrence.
- Test the schedule-without-lifecycle-state case and preserve existing planned inspection behavior.
- Run focused frontend rendered interaction tests, backend ownership/recording tests including replica-set tests for transactional changes, affected typechecks and diff checks.

## Risks and open decisions
The current project's precise blocker remains to be confirmed during implementation. Do not remove authorization or source integrity checks to make a button appear. No product decision is required; unrelated changes to lifecycle activation are outside scope.
