# Project Manager execution monitoring and vendor progress review

Status: proposed specification, awaiting approval. No implementation authorized yet.

## Goal

Give the Project Manager a clear view of execution deadlines and site progress, with a simple 60%-width work panel and meaningful vendor updates that can be approved or queried.

## Current behavior and evidence

- Initial `git status --short` was clean.
- `frontend/src/features/site-manager/ManagerWorkMonitor.tsx` presents vendor notes, current-round photos, schedule review and completion verification. It offers no individual routine-report approval/query action. Execution timing is only shown in selected schedule/blocker states.
- `frontend/src/features/execution/ExecutionScheduleFields.tsx` displays priority, calculated project deadline, commitment and latest permitted completion together. Missing calculated dates render as “Unavailable”.
- `backend/src/domain/execution-timing.ts` sources the calculated date from the saved execution snapshot; latest permitted completion is the earliest of project calculation, commitment and priority date. These dates are different obligations and must not be substituted for one another.
- `backend/src/services/execution-timing.service.ts` already supports explicit historical recovery when approved scope and historical configuration can be proven. Reads never create a baseline. The screenshot alone cannot establish which underlying record is missing or invalid.
- `frontend/src/features/vendor/VendorProgressForm.tsx` permits optional notes with generic defaults and carries existing progress forward for routine updates. Photos are selected from current work images, rather than an explicit report-specific selection in the form.
- `ExecutionDetailPanel.tsx` uses the shared wide contextual drawer. The vendor-specific stylesheet already uses 60vw above 767px; the manager panel lacks the equivalent override.

## Scope and assumptions

- “Program manager” means the existing Project Manager identity and authorization, not a new role. Site Manager access remains governed by existing backend operations.
- Scope includes the manager project execution view, its work-detail panel, vendor report submission/reply, and backend contracts, persistence and authorization needed for report review.
- Apply the width change to execution work panels, not every drawer in the application. At widths of 768px and above use 60vw; below that use full available width and stack content.
- No new dependencies are expected.

## Proposed user experience

### Deadlines and panel hierarchy

Show the backend-derived project execution deadline prominently in the manager project execution screen and consistently in the work panel. Include tentative status when applicable. The panel's default reading order is:

1. Work/Main Line name, vendor, work status and pending review/query state.
2. Project execution deadline and vendor's confirmed finish date, with overdue/missing-update notices when relevant.
3. Latest vendor report: work performed, reported time, work state, next step and attached site photos.
4. Applicable review controls: Approve update / Raise query, or the existing schedule/completion controls.
5. Collapsed timing details and activity history.

Move priority deadline, project commitment, latest permitted completion, calendar explanation and acknowledgement declarations into contextual details, showing them inline only when needed to explain a scheduling conflict or review. Remove duplicate status/date blocks, repeated notes and generic instructional copy from the default panel. Retain all required evidence and history through disclosure controls.

If execution timing is unavailable, show a specific actionable explanation from the existing constraints and the existing authorized recovery action where allowed. Never manufacture a date, replace it with commitment, recalculate historical baselines from current configuration, or recover data during a read. Existing invalid snapshots remain explicit review cases.

### Meaningful vendor updates

- Retain Started working, In progress, On hold and Completed choices.
- Require a meaningful work-performed note for start/progress/completion and a next-step note for ongoing progress. Hold requires its reason and next step. Validate trimmed input on the server; remove automatic generic success notes for new submissions.
- Let vendors explicitly select current-round uploaded photos for each report; freeze that report's evidence IDs on submission. Preserve existing photo requirements for progress/completion. Display photo upload failures without losing the draft.
- Do not invent a percentage from update frequency, photographs or manager approval. Keep reported work state and report review state separate; preserve existing completion calculations.
- After submission, show Pending review, Approved, Query raised or Reply awaiting review for that specific report.

### Manager review and vendor response

- Add report-level Approve update and Raise query actions. A query requires clear text describing the clarification or evidence needed.
- Vendor can reply to a query with required explanation and optional additional current-round evidence. Original report, original evidence, query and replies remain immutable history.
- State transitions: pending review -> approved or queried; queried -> reply awaiting review; reply awaiting review -> approved or queried again. Approval closes that report's open query. Approved records cannot be overwritten.
- Continue accepting later vendor updates while an older query is open. Display outstanding queries independently so a newer report cannot hide them. Each report has at most one active query cycle, with previous cycles retained.
- Approval acknowledges a progress report only. It does not verify completion, accept work for the Client, resume a hold, approve revised dates, change deadlines or alter financial/workflow completion figures.
- Keep existing completion verification and Client acceptance separate. Completion reports continue to use the established completion submission flow; do not add a second mandatory approval gate for completion.
- Use existing application refresh/invalidation and notification conventions for pending review, queries and replies; no new external email channel.

## Data, API and authorization requirements

- Reuse the execution domain and event/history architecture. Give every reviewable report a stable ID and bind reviews/replies to project ID, assignment ID, execution round, report ID and expected revision.
- Persist reviewer/vendor actor IDs, timestamps, query text, replies and evidence associations. Resolve current review status on the backend from persisted state.
- Extend runtime validation, shared contracts, command authorization registry and OpenAPI together. Manager actions require the existing project-scoped execution management authority; vendor replies require ownership of that assignment. Read-only users cannot mutate reviews. Do not broaden Super Admin access implicitly.
- Use version/CAS checks, idempotency keys and atomic persistence to prevent duplicate decisions, stale approvals or reply/approval races. Recheck assignment/round/source availability before mutation.
- Preserve existing photo authentication, storage cleanup and type validation. Reject cross-project, cross-vendor and wrong-round evidence references.
- Invalidate manager lists, work detail, vendor work, outstanding-query counts/history and existing relevant notification queries after mutations. Failed refreshes must not permit decisions on unverified stale state.
- Existing reports remain visible as historical reports without a recorded review, never implicitly approved or retroactively pending. New requirements apply to new submissions; no mandatory data backfill.

## Non-goals and invariants

- No changes to Client acceptance, approved estimate/design history, financial calculations, original deadlines, procurement pricing, OCR or project-role definitions.
- No global drawer redesign, unrelated visual effects or dashboard restyling.
- No production data repair, migrations, seeds, deployment, commits, pushes or external communication in this task.
- Preserve responsive behavior, semantic controls, focus trapping/restoration, keyboard navigation, accessible photo descriptions, reduced-motion behavior and unsaved-draft protection.

## Risks and handling

- Missing historical timing evidence can prevent a real deadline from being recovered. Report this truthfully; only use the existing proof-based recovery path.
- Report review adds persistent state and concurrency risk. Require atomic writes and replica-set integration checks for changed transactional paths.
- Existing historical reports may lack stable review/evidence metadata. Keep them readable without inventing associations or decisions.
- Keep report approval distinct from completion in labels, API semantics and tests to prevent misleading progress/KPI changes.
- The 60vw panel must remain usable on tablet widths through stacked fields and wrapping controls, without horizontal scrolling.
- Rollback consists of reverting the feature code while retaining additive review history; do not delete records or run a write migration. Confirm backward-compatible schema handling before implementation.

## Acceptance criteria and verification

1. Manager project execution view and panel show the same authoritative calculated deadline, including tentative/unavailable states. Tests cover available, missing, invalid and proven-recovery cases without substituting commitment or changing original deadlines.
2. Execution panels occupy 60% of the viewport at desktop/tablet widths and full width on mobile. Rendered checks at 1440, 1024, 768 and 390px confirm usable forms, no horizontal overflow and correct focus/dismissal behavior.
3. Default panel contains essential identity, dates, report/evidence and applicable actions; secondary details and history remain accessible without duplicate content.
4. New vendor reports require meaningful input and explicit report evidence associations. Validation/upload failures retain input; historical records still render.
5. A manager can approve a specific routine update or raise a required-text query; the correct vendor can reply; the manager can approve the reply or query again. Later reports do not hide outstanding queries.
6. Reviews do not mutate completion verification, Client acceptance, financial progress, holds or deadlines. Existing schedule and completion regressions pass.
7. Two unequal projects and distinct vendors demonstrate project isolation, ownership checks and evidence isolation. Tests reject stale versions, stale rounds, duplicate/conflicting reviews and unauthorized actions; idempotent retries produce one durable outcome.
8. All affected manager/vendor views refresh after submission, decision and reply. Loading, empty, permission, stale-data and error states are covered through rendered interaction tests.
9. Run focused backend/frontend regressions, then both workspaces' typecheck, tests and build, plus replica-set integration tests where transactions change, rendered responsive/accessibility checks and `git diff --check`. No lint script exists; do not report lint success.

## Open decisions and approval boundary

No blocking product choice remains under the assumptions above. The exact persistence fields and operation names must be settled in the task plan after this specification is approved. Live project data has not been inspected; screenshot-specific historical recovery cannot be guaranteed.

Only this specification is created at this stage. A separate dependency-ordered task plan follows specification approval; implementation follows task-plan approval and the required execution-mode selection.
