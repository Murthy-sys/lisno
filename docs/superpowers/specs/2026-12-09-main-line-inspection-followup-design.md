# Main Line inspection reminders, escalation and reassignment

Date: 2026-12-09
Status: Approved by user; task plan approved and Mode A selected. Local implementation and verification reported in the linked task plan.

## Goal

Make inspections an ongoing obligation for each issued Main Line occurrence, at its configured two- or three-day interval, until its vendor completion has been verified by the PM. Give Procurement a clear way to remind the inspector, escalate missed inspections and assign an eligible alternate without losing the original deadline or history.

## Confirmed business decisions

- Keep reminders running until the vendor marks the Main Line complete **and** the PM verifies completion. Vendor submission alone is insufficient.
- Alternate inspectors are limited to active PM/Designer users assigned to the same project.
- Procurement can escalate immediately after the inspection deadline is missed; there is no additional three-day grace period.
- Escalation notifications go to the assigned inspector and active Super Admins.
- Maintain separate schedules, visits, reminders and action history for each Main Line occurrence, including room identity.

## Current behavior and evidence

- `backend/src/services/procurement-inspection-schedule.service.ts` stores two-/three-day schedules, starts configured schedules against matching issued work, creates the next task from the recorded inspection date, and preserves `originalDueDate`. Eligibility currently allows only the project's active assigned PM. Schedule completion currently derives from project completion, not vendor/PM completion of the Main Line.
- `backend/src/services/procurement-inspection-tasks.service.ts` exposes scheduled tasks only to that PM. Designers need an authorized inspection task and recording path, not just an entry in a dropdown.
- `backend/src/services/procurement-lifecycle-notifications.service.ts` alerts on missed project physical-inspection slots. `procurement-lifecycle-scheduler.service.ts` provides leased, transactional, deduplicated notification processing, but does not implement the requested recurring inspector follow-up workflow.
- `VendorExecutionState` and `VendorExecutionReview` hold vendor submission, execution round and PM verification references. `execution-priority-deadlines.ts` demonstrates validation against current issued assignments and coverage. Procurement progress marked `completed` is not equivalent to vendor submission plus PM verification.
- `Project.assignedDesignerIds` and the existing PM assignment resolver supply project membership. Names must never be identity joins.
- The existing Main Line scope work is dirty/untracked and must be preserved. Its separate index migration and readiness guard remain deployment prerequisites; this specification does not authorize running them.
- Historical visits do not prove that a new independent schedule exists. Do not fabricate a schedule or inherit an unrelated project schedule to hide “Not scheduled.”

## Proposed behavior and defaults for approval

### Mandatory schedule and recurrence

For current issued work, an incomplete Main Line must have an inspection interval and eligible owner. Show a prominent “Inspection schedule required” state until Procurement configures it. Notify the responsible Procurement user about missing setup; never invent an interval or owner. Preserve existing pre-issue setup and activate the schedule when matching work is issued. This change does not add a new financial/order approval gate.

Retain calendar-day, project-timezone scheduling and the existing recurrence rule: a recorded inspection creates the next due date two or three days after the inspection date. A due date remains actionable for that local calendar day; it is missed at the start of the following local day. Reassignment and reminders cannot reset the deadline. Late inspections retain their missed deadline and lateness history.

Recommended notification cadence: one in-app reminder to the inspector on the due date and one per local day while overdue. No email, SMS or WhatsApp integration is introduced. The existing task queue remains visible between reminders. Reminders continue on project hold unless the authoritative completion condition is met; an incomplete or invalid completion link must not silently stop them.

### Completion source

Resolve the selected occurrence through its immutable approved estimate/source tuple and current issued execution assignments. Require a vendor completion submission and a matching successful PM verification for the same execution round and issued scope. All applicable current execution coverage must satisfy that condition; a single completed assignment cannot hide incomplete coverage. Supply-only assignments do not establish execution completion.

Vendor completion awaiting verification, changes requested, missing evidence, invalid lineage or incomplete coverage keep the obligation active. Neither a Procurement progress checkbox nor a Designer's inspection grants PM completion verification. Preserve existing verification permissions and workflow.

After verified completion, stop future reminders and close the inspection obligation with the completion references and timestamp preserved. If the existing execution workflow reopens work or invalidates verification, resume the obligation for that affected occurrence without deleting history; create a new due task from the authoritative reopening timestamp using the saved interval. Do not revive unrelated or superseded scopes.

### Procurement actions

- **Remind inspector:** available for an open task when no inspection update has been recorded. Send an in-app notification to the current inspector, record actor/time/task/recipient and prevent duplicate delivery for a retried action. Recommended manual reminder limit: one per task/recipient/local day, with the last sent time shown.
- **Escalate:** available once the deadline is missed and the task remains incomplete. Require a reason. Notify the current inspector and each active Super Admin, deduplicating recipients. Record the deadline, overdue state and actual actor. One escalation per task/owner is sufficient; retries must not produce additional alerts. Escalation is a Procurement action, not an automatic escalation at midnight.
- **Reassign:** allow Procurement to select an active assigned PM or Designer, with a reason. Support replacement of an unavailable inspector without waiting for a deadline. Preserve task identity, original/effective deadline and prior actions; notify the new inspector. The old inspector loses permission to submit that pending task but retains correctly scoped access to history where otherwise authorized.

An inspection update that fulfills the pending task resolves its active reminder/escalation conditions and schedules the next inspection, unless verified completion has ended recurrence. A notification read receipt is not an inspection update. Correcting an old visit must not accidentally fulfill a new task.

## Data, API and authorization impacts

Extend inspection schedule/task DTOs with eligibility roles, follow-up state, completion state, last reminder/escalation and server-derived action availability. Persist audited follow-up events and notification identity using scope, schedule, task, recipient and occurrence identifiers; do not derive identity from labels.

Use existing inspection/lifecycle services and notification infrastructure where their contracts fit. Add explicit reminder/escalation/reassignment commands with expected schedule version, task identity and idempotency key. Keep route operations, runtime validation and OpenAPI synchronized. UI visibility is not authorization.

Project Procurement manages schedules and follow-up. Assigned eligible inspectors record only their own active tasks. Designers receive narrowly scoped inspection access, not general PM workspace, completion-verification or Procurement permissions. Super Admin receives oversight notifications without impersonating the inspector. Recipient reads and evidence access remain project/scope checked.

Serialize task completion, reassignment, verified work completion and notification generation using existing transactions/version fences. Reject stale commands rather than delivering to an old owner or resurrecting a completed obligation. Keep manual and automatic notification keys distinct while preventing scheduler duplicates across workers/restarts. Scheduler recovery must process current obligations without replaying every historical daily reminder.

## UX and compatibility

Keep the shared inspection tab, with Main Line and room visible throughout. Show interval, assigned person/role, next due date, overdue status, last visit and last follow-up. Expose Remind inspector, Escalate and Reassign according to server permissions and eligibility, with clear pending/error/stale states and accessible controls. History identifies the Main Line, action, actor, recipients, reason and original deadline.

PM and Designer task/notification links must open the exact inspection context. Update web/API types and affected native consumers without breaking old clients or exposing unsupported actions. Existing project-level physical inspection plans, historical visits, immutable issued artifacts and legacy schedule history remain separate and unchanged.

## Constraints, migration and rollback

No Finance, Estimation, pricing, order issuance, project completion policy or vendor verification authority expansion. No dependencies or external delivery service are needed by this proposal. Preserve all existing changes.

Prefer additive fields/events and indexes. Explicitly report missing setup and ambiguous legacy mappings; do not automatically backfill owners, deadlines or completion. Index deployment requires a separate reviewed dry run, backup/rollback procedure and authorization. Do not run migrations, seed, commit, push or deploy as part of specification approval.

Rollback must disable new reminder processing/commands without deleting audits or completion references. Older code must not resume reminders for verified-complete scopes or reject newly assigned Designer owners silently; coordinate application rollback and scheduler shutdown. Existing Main Line index readiness remains enforced.

## Acceptance and verification

1. Two different Main Lines/rooms retain independent two-/three-day schedules, actions and history; cross-project and sibling-scope access is denied.
2. Due/overdue reminders reach only the current inspector, once per defined notification occurrence, including after worker retries/restarts and timezone boundary transitions.
3. Missing setup is visible and reaches Procurement without an invented schedule.
4. Escalation is unavailable before the deadline, available immediately after it, and notifies the assigned inspector plus active Super Admins with an audited reason.
5. Reassignment accepts only active project-assigned PMs/Designers, preserves deadlines, invalidates stale submissions and notifies the replacement.
6. Vendor submission alone keeps reminders running; current-round PM verification of complete execution coverage stops them. Partial, stale, sibling and supply-only completion cannot stop them. Reopening resumes correctly.
7. Concurrent reminder, escalation, reassignment, visit completion and PM verification cannot duplicate delivery or leave stale active tasks.
8. Designer task recording works with minimum permissions and scoped evidence; Designers cannot verify vendor completion through this feature.
9. Rendered web tests cover eligible choices, empty choices, overdue/completed states, action errors, history, keyboard access and mobile layout. Relevant native contracts remain compatible.
10. Focused replica-set regression tests, authorization tests, typechecks and builds cover changed paths; broader checks follow shared-contract risk. No live notifications or database writes are used for verification.

## Open decisions and approval boundary

All explicitly requested business decisions are resolved. Reminder cadence/channel, manual cooldown, date-only deadline semantics, missing-setup enforcement and reopen handling above are proposed defaults for specification approval, not previously confirmed user answers. Implementation must validate the precise completion/assignment linkage against existing services and surface any contradictory evidence before changing the contract.

Only this specification is created now. A separate task plan and execution-mode selection follow approval under repository instructions.
