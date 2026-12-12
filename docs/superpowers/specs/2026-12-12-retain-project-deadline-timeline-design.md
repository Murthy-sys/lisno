# Retain each project's original deadline timeline

Status: specification approved; task plan approved; Mode A selected. Follow-up to the four-stage PM workflow.

## Goal and interpretation

Keep the previously established project execution deadline and allocated duration visible for every project when using the new four-stage workspace. Retain each project's saved timing across navigation, reloads, stage-plan revisions and calendar changes. “Retain” means preserve the project's own recorded baseline, not assign a common deadline to all projects.

## Current behavior and evidence

- `frontend/src/features/site-manager/SiteManagerProjectPage.tsx` renders the existing `ExecutionProjectDeadline` inside work monitoring. It is therefore available within Execution, rather than across all four primary stages.
- `frontend/src/features/execution/ExecutionProjectDeadline.tsx` displays the saved deadline, tentative label and unavailable/review explanation.
- `backend/src/services/execution-report-reviews.ts::projectExecutionDeadline` is the existing authoritative projection of `executionTiming.calculatedDueAt`, duration, timezone and validity against `actualStartAt`.
- PM workspace overview currently includes `plannedEndAt` (Target handover) but no execution-deadline projection. These are distinct obligations and must not be substituted for one another.
- The new stage timeline displays its own plan dates; original deadline differences appear only as warnings once a stage plan exists. This is insufficient as the persistent project deadline display.
- Existing four-stage implementation edits remain uncommitted. Preserve those source/test/spec/plan changes; initial dirty paths were inspected before this follow-up. No evidence requires changing stored timing or migrating existing records.

## Recommended behavior and scope

1. Show a persistent project deadline summary near the project heading, above stage navigation, on all four stages and full-detail views.
2. Reuse the existing deadline presentation and backend projection, exposing an additive execution-deadline field through the existing authorized PM overview contract. Avoid a second deadline formula or fetching whole execution lists solely for the heading.
3. Show the saved execution deadline, recorded working-day allocation and tentative/review state. Preserve the existing Target handover value separately. Keep original project timing clearly distinct from the four-stage plan dates.
4. Render the summary for every accessible project, including active, completed and legacy projects with no stage plan. Where a valid recorded deadline exists, switching projects or stages must retain that project's correct value. Missing/invalid timing shows the established timeline-review explanation, never an invented date.
5. Stage-plan revisions and working-calendar edits must not overwrite or silently recalculate `executionTiming`, `actualStartAt`, original priority deadlines or the project commitment. No read-time initialization.
6. Use existing Lisno styles, responsive layout and accessible date markup. Avoid duplicate project deadline blocks within embedded execution views where the persistent summary already presents the same information; preserve standalone execution-page behavior.

## Invariants and non-goals

No permission expansion, scheduling-policy change, automatic deadline extension, KPI recalculation, schema migration, backfill, dependency addition or unrelated screen redesign. Existing audited timing recovery remains the only applicable recovery path. This change displays existing project timing; it does not infer unavailable historical dates.

## Data/API and failure handling

Reuse the existing execution-deadline DTO shape and projection through PM overview, with aligned backend/frontend contracts and OpenAPI. Existing clients remain compatible with an additive field. Source timezone determines the date; browser timezone must not shift it. On loading/error/denied access, follow existing workspace query states and never display another project's cached timing. Calendar/stage mutations must refresh their existing affected queries without rewriting the saved execution deadline.

## Risks and verification acceptance criteria

1. Two asymmetric projects with different saved durations/deadlines display their own values after navigation and reload.
2. Original deadline and duration remain visible on all four stages, before initial stage planning and after a stage-plan/calendar revision.
3. Saved timing and actual timestamps remain byte-for-byte unchanged by this display enhancement; backend projection tests cover valid, tentative, missing and inconsistent timing.
4. Completed/legacy project reads remain truthful and write-free; unavailable timing remains explicit.
5. Target handover and revised stage-plan finish are distinguishable from the saved execution deadline; date-only display remains correct across browser timezones.
6. Rendered tests cover all stages, full detail, standalone execution, loading/error/denied states and project switching. Desktop/mobile checks verify visibility and no horizontal overflow.
7. Run focused backend/frontend tests, affected typechecks/builds and `git diff --check`. Previous broad-suite failures remain separate from new regressions; no full-suite-green claim without evidence.

## Open decisions and approval boundary

No unresolved product choice: retain each project's existing saved timing and make it persistently visible. Repository AGENTS.md requires specification approval, then a separate task plan approval and execution-mode selection. Only this specification is created in this stage.
