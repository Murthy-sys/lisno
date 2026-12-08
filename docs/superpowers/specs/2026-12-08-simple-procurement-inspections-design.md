# Simplify Procurement inspection schedule and visits

## Goal
Show a compact inspection section containing the inspection interval, the project's assigned Project Manager, a reason, Save, and inspection status/history. Scheduled inspection work goes to that Project Manager.

## Current behavior and evidence
- `frontend/src/features/procurement/lifecycle/InspectionsPanel.tsx` renders separate schedule setup, planned visits, blockers, recording controls and multiple history sections. Its schedule form opens behind another button and initially has no selected owner.
- `backend/src/services/procurement-inspection-schedule.service.ts` restricts eligible owners to assigned Procurement staff. It persists interval, owner, version, next task and reasoned change history. Existing intervals are 2 or 3 days; recurrence starts when work is issued and advances after a recorded inspection.
- `backend/src/services/procurement-inspections.service.ts` currently exposes inspection recording actions only to Procurement. A PM label change alone would not provide the requested working task flow.
- Implementation tracing clarified that the operational Project Manager is resolved by `resolveProjectManagerAssignment()` from `programManagerId` and the current `site_execution` task. `managerId` belongs to design management and must not be used for inspection ownership.
- Initial working tree was clean. No application changes have been made for this request.

## Requirements and UX
1. Keep the existing Inspection schedule and visits expansion panel.
2. Show the schedule form directly inside it, without a separate Set inspection schedule step. Use existing Lisno field/button styling and compact responsive spacing.
3. Inspection interval remains a dropdown: Every 2 days / Every 3 days, retaining the saved value when present.
4. Inspection owner shows only the project's active assigned Project Manager, preselected using stable user ID. Do not add other-person selection or multi-assignment now.
5. Show Reason and Save. Preserve existing reason validation, pending/error states and stale-version protection. Successful Save refreshes schedule/status/history.
6. Show concise inspection status, next inspection date when available, and history of visits and reasoned schedule changes. Preserve historical names, dates and recorded evidence.
7. Remove redundant explanatory headings, setup prompts, visit-count summary and the Action needed block from this Procurement section. Do not expose separate random-window planning controls here. Existing historical planned visits remain accessible through history.
8. Route the scheduled inspection task to the assigned PM through the existing task mechanism; the PM can open and complete the inspection using the established inspection recording workflow. Completion updates Procurement status/history and schedules the next occurrence.

## Backend, permissions and state
- Procurement continues to configure schedules for authorized projects. Backend validates the owner against the project's current assigned active PM; frontend selection is not authorization.
- Permit the assigned PM to read and record their scheduled inspection through the appropriate existing authorized surface. Other project managers and unrelated users must not gain access.
- Reuse existing schedule/visit records and recurrence semantics. Preserve CAS checks, source validation, evidence controls, actor identity and deduplication. Repeated reads or Save retries must not create duplicate tasks.
- If no eligible PM is assigned, show a concise assignment-required message and disable Save. Never substitute Procurement or an arbitrary user.
- Existing schedules assigned to Procurement are not silently rewritten on read. Show reassignment required, preselect the current PM for the next explicit reasoned Save, and preserve earlier history. A subsequent project-manager reassignment must not allow the old PM to complete new work.
- Preserve original task deadlines and historical completed inspections when schedules change.

## Scope and non-goals
This change covers the compact Procurement section and the PM task ownership/recording path necessary to make it functional. No changes to bids, payments, material verification rules, quality acceptance or project-completion rules. Removing legacy planning controls here does not delete existing plans or silently waive completion requirements. Do not create a second inspection engine, new multi-owner feature, or unrelated redesign.

## Assumptions and risks
- Keep 2/3-day choices and first-work-order start behavior, since no different intervals or starting trigger were requested.
- The existing PM task consumer and canonical authorization registry must be reconciled during implementation; persisted `nextTask` alone is not sufficient evidence of task delivery.
- Legacy planned-visit completion requirements remain intact; ensure removing setup controls from this section does not strand required actions on the established task/workflow surface.
- No live backfill or write migration is authorized or planned. Existing schedules transition by explicit Save.

## Acceptance criteria and verification
- Procurement sees only the requested compact scheduling controls, status and history in this section.
- The assigned PM is preselected; missing/inactive PM has a clear state; no Procurement-owner option appears.
- Save persists interval, PM and reason, with history and stale-write protection.
- The assigned PM sees one actionable scheduled task, can record it, and Procurement then sees the completed visit and next date.
- Another project's PM cannot read/complete the task; reassignment and retries preserve history and prevent duplicate work.
- Existing visits, evidence and schedule changes remain readable, including older Procurement-owned records.
- Verify focused frontend rendering/keyboard/save/error tests, backend ownership/recurrence regression tests and replica-set integration tests for changed transactional paths. Run affected typechecks and `git diff --check`.

## Open decisions
None required for specification approval. Additional owners are explicitly deferred.
