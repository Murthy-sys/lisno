# Project Manager four-stage workflow and working-day allocation

Status: proposed specification, awaiting approval. Specification only; no implementation or task plan yet.

## Goal

Organize the existing Project Manager project details into Design Handover & Acknowledgement; Site Inspection & Mobilization; Execution, Procurement & Queries; and Quality Inspection & Sign-off. Retain existing execution functionality and add authoritative, sequential working-day planning and enforced completion conditions.

The attached “Redesign Project Manager – 4-Stage Workflow & Dynamic Timeline Allocation” request is the feature source. The separate 2026-12-11 manager execution progress specification remains separate; this task does not implicitly implement its vendor-report review or drawer redesign.

## Current behavior and evidence

- Initial `git status --short` was clean.
- `frontend/src/features/project-manager/ProjectManagerWorkspace.tsx` renders eight operational sections and embeds `SiteManagerProjectPage`; full detail embeds `ProjectExecutionPage`. Preserve both entry points and their underlying execution components.
- `PMRequestsPanel`, `PMOperationsPanel`, `PMQualityPanel`, `PMClientPanel`, `PMScheduledInspection` and `MaterialVerificationPanel` already expose coordination, requests, inspections, quality and snag functionality. `projectManagerApi.ts` already invalidates related execution, procurement, workflow, finance and completion queries.
- `backend/src/services/material-signoff.service.ts` owns the actual Designer-to-Procurement checklist. It uses submitted versions, approval/source digests, an independent submission event history and a Procurement acknowledgment. It currently exposes acknowledgment only to Procurement. `procurement-handover.service.ts` is a later delivery/closeout workflow, not the Stage 1 design handover.
- `backend/src/domain/execution-timing.ts` derives duration from approved scope and saved workflow configuration and stores an execution snapshot. `Project.ts` stores `actualStartAt`, `plannedEndAt` and `executionTiming` separately. Existing execution constraints combine calculated, commitment and priority obligations.
- `designer-workday-countdown.ts` uses elapsed time in Monday–Friday intervals. A search of backend sources found no configurable weekend/holiday calendar implementation. Workflow timeline configuration currently contains duration bands, not calendars.
- PM request services already preserve Procurement ownership of fulfillment; selection acknowledgment cannot decide a design requirement. Existing schemas do not supply the complete generic query lifecycle requested here.
- PM quality audits already have source tokens, evidence requirements and signing. Snags already support assignment, resolution, verification and reopening. Weekly quality signing can record findings, so it cannot alone establish final quality completion.
- `project-completion.service.ts` reconciles approved scope, vendor Client acceptance, site completion, Procurement readiness and outstanding snags. Its existing checks must remain authoritative; completing the new manager stage must not mark the project completed or bypass them.

## Scope, approach and non-goals

Extend the existing PM workspace and domain services with a small stage coordinator, additive stage records and reusable panels. Keep existing procurement requests, evidence, inspections, snags and execution records as their respective sources of truth. Do not copy their records into a second operational workflow.

The alternative of replacing execution/completion with a single new workflow would duplicate authoritative state and risk historical approvals; it is rejected. A frontend-only grouping would not enforce dependencies or provide durable acknowledgments and is insufficient.

Scope includes necessary backend contracts, models, validation, scoped authorization operations, OpenAPI, UI, tests and a bounded working-calendar configuration surface. No unrelated role-screen redesign, financial recalculation, new vendor-report approval system, mobile-native application changes, dependency installation unless proven necessary, production migration, seed, deployment, commit or push.

## Four-stage experience

Show a compact timeline summary below project identity and above four primary tabs. Each tab shows allocated days, planned dates, stage status and actual progress. Keep existing theme, typography and spacing. Use restrained existing progress/timeline primitives without decorative cards, new icon libraries or unrelated animation.

Stage 3 contains the existing project details experience, including its operational navigation and full-detail action. Preserve baskets, stable Main Line identities, P1/P2/P3 priorities, tasks, vendor monitoring, material tracking, history, Client coordination and existing project information. Stage 4 reuses quality and snag panels; links or existing operational entries must resolve to the same records, never separate copies.

Preserve old section/entity/assignment/inspection links by mapping them into the appropriate primary stage and child view. Keep browser back/forward, unsaved-draft protection and permission handling. All stages are inspectable even when their completion is blocked. Use keyboard-accessible tab navigation, visible focus and readable labels; allow horizontal tab scrolling on narrow screens and stack timeline details without page overflow. Loading uses existing non-skeleton loading patterns; distinguish empty, missing-source, denied, failed refresh and stale data.

## Timeline source and arithmetic

Use the saved authoritative execution duration and execution start as initial inputs, not a calendar-day subtraction or a fresh calculation from current Configuration. Preserve tentative/unavailable source states. Return one backend schedule DTO; the frontend renders its allocations, dates and percentages without independently deriving persisted facts.

For integer total working days D:

- Handover H = 2.
- Mobilization M = max(1, floor(D × 0.10 + 0.5)).
- Quality Q = 2.
- Execution E = D − H − M − Q.

Proposed minimum is one execution day, making six working days the smallest supported project. Reject non-integers, invalid totals and E < 1; never shrink fixed stages or silently clamp execution. Existing projects with insufficient or missing duration remain readable and show a schedule setup/review blocker.

Examples: D=6 gives 2/1/1/2; D=15 gives 2/2/9/2; D=40 gives 2/4/32/2. Allocation always equals D. Percentages derive from these integers. Return display percentages apportioned in tenths using largest remainders with stage-order tie breaking, totaling exactly 100.0%; do not alter allocated days to fix display rounding.

### Calendar and planned dates

Add a versioned organization working-calendar policy containing timezone, excluded weekday numbers and unique local holiday dates, with validated bounds and at least one working weekday. Reuse existing Configuration authority: Super Admin edits, assigned PM reads applicable project policy. Default explicitly to Monday–Friday, Asia/Kolkata and no configured holidays, matching the current working-week convention. Snapshot the policy into each schedule revision so configuration changes cannot silently move existing plans.

Dates are inclusive project-local working dates, not 24-hour elapsed-duration arithmetic. Stage 1 begins on the working execution start date; if the supplied date is excluded, preserve it as the requested start and visibly identify the first following working date as the effective schedule start. Each stage ends on its Nth included date; the next starts on the following included date. Exclude configured weekends and holidays, handling consecutive holidays, month/year transitions and timezone boundaries.

An authorized duration/start change creates a reasoned, audited plan revision and recalculates all planned stage dates atomically. Preserve original plan, prior revisions, actual events and immutable execution/priority obligations. Calendar adoption for an existing schedule is also an explicit revision. Show any mismatch with existing calculated/commitment deadlines; this feature never rewrites them implicitly. Schedule inputs are not changed during reads.

Actual start/completion timestamps are separate events. Delay never shifts planned dates automatically. Show overdue working days and dependency impact against the saved plan, without presenting an unapproved forecast as a new deadline.

## Stage requirements and completion

### 1. Design Handover & Acknowledgement

Read the exact currently submitted Designer checklist and approved design/estimate references used by Procurement. Show approved 2D/3D documents, BOQ/scope, basket/line hierarchy, material specifications, notes, instructions, requirements and timelines through existing authenticated sources. Missing required evidence is an explicit blocker, never a fabricated document or empty successful state.

Record a separate PM acknowledgment bound to project, submitted handover version, approved design/estimate identity and content digest. Store actual actor ID and timestamp. Neither role's acknowledgment changes the other's record or release authority. Procurement acknowledgment remains the existing prerequisite where applicable; PM acknowledgment is not inserted into Designer release gates.

Reject incomplete, superseded or stale handovers. A relevant revision requires fresh PM acknowledgment and preserves the previous acknowledgment as history. It blocks new dependent completion decisions until reviewed; it does not erase work or historical approvals. Stage completes only on valid PM acknowledgment.

### 2. Site Inspection & Mobilization

Provide two independently tracked sections. Inspection covers physical inspection, measurements, electrical/plumbing/civil assessment, design versus site, constraints/dependencies and readiness, with photographs, issues, observations and remarks. Mobilization covers labour, contractors, vendors, equipment, access/permissions, safety, initial materials and commencement readiness.

Use stable checklist item IDs, required flags, answer/remarks/evidence, actor and timestamps. Reuse evidence and issue mechanisms. Mandatory items require completion; conditional not-applicable answers need a reason and must be explicitly allowed by the checklist definition. Readiness acknowledgment requires all mandatory items, valid evidence and Stage 1 completion. Keep these pre-start checks distinct from recurring issued-work inspections.

### 3. Execution, Procurement & Queries

Reuse existing execution and request services. Material requests/follow-ups link existing Procurement artifacts; receipt and shortage reporting use existing supply/material-verification paths where applicable. Do not grant the PM procurement fulfillment authority.

Extend existing PM coordination infrastructure for missing query categories: vendor, design clarification, site technical, shortage, blocker and dependency. Each record has stable ID, project/source links, title, description, category, raiser, assignee, priority, evidence, status, resolution remarks and created/resolved timestamps. Support open, in-progress, resolved and formally closed outcomes with immutable decision history. Reopening clears current resolution while retaining history. Formal closure requires an authorized project-scoped decision, required reason and resolution of linked mandatory prerequisites; it cannot bypass Procurement or design approvals. Validate assignees against project membership and use existing notifications without introducing external email.

Backend completion requires all mandatory execution activities and dependencies, plus resolution or authorized formal closure of mandatory queries. Continue using the existing execution completion definitions; a progress report or checkbox alone cannot prove completion. Operational evidence/reporting remains usable when a previous stage needs review, but stage advancement and final completion remain gated.

### 4. Quality Inspection & Sign-off

Reuse existing quality audits, material verification, snag and evidence services, adding final inspection coverage only where absent. Cover each required Main Line's measurement, specification, installation, finishing, electrical/plumbing and design compliance checks. Snags retain responsible person/vendor, rectification evidence and PM reinspection/verification.

Enable only the new PM final-stage sign-off action. Require previous stages complete, all mandatory quality checks satisfied, no unresolved critical snags, and any stronger existing completion restrictions. Signed-with-findings weekly audits do not bypass final blockers. Persist comments, attachments, actor, timestamp, source version and immutable history; source changes require a new review rather than editing an old signature.

Represent the future sequence PM → Procurement → Client → Super Admin in an extensible approval definition, with future actions inactive for this new stage workflow. Do not disable existing live Client acceptance, Procurement readiness or Super Admin project completion actions. Label the outcome “Project Manager sign-off completed”; it is not final project completion or implied future approval.

## Status and progress rules

Backend derives Not Started, In Progress, Pending Acknowledgement, Pending Review, Blocked, Completed and Delayed. Primary display precedence: valid Completed; explicit Blocked; overdue incomplete Delayed; Pending Acknowledgement/Review; In Progress; Not Started. Return overdue and blocker flags separately so both remain visible. Preserve late-completion history.

Stage 1 progress is valid acknowledgment 0/100. Stage 2 uses mandatory satisfied checks plus readiness acknowledgment; Stage 3 preserves authoritative execution progress but cannot display completed while mandatory queries/dependencies remain; Stage 4 uses required final checks and PM sign-off. Pending final conditions cap incomplete stages below 100, with explicit counts and reasons. Missing data yields unavailable progress, never invented zero or success.

Planned progress is the fraction of allocated working dates elapsed at local day boundaries, clamped to 0–100. Label it as elapsed planned time; actual percentages measure different completion criteria. Any combined stage progress must be labeled separately from existing financial/vendor progress and may not overwrite existing KPI definitions.

## Persistence, APIs, authorization and concurrency

Use additive schedule/stage metadata only for facts not already owned elsewhere: calendar/schedule revisions, PM handover acknowledgment, initial inspection/mobilization, and final-stage decisions. Reference existing source records by stable IDs and versions. Store actor identities and immutable events; never join by labels.

Add a project-scoped aggregate read and bounded commands for new actions through existing PM route/service conventions. Extend runtime Zod validation, authorization registry, shared/frontend contracts and OpenAPI together. Exact operation names and file ownership are task-plan decisions. Do not expose all material-signoff actions to PM merely to allow handover reads.

Mutation authority belongs to the assigned PM for PM decisions; counterpart actions retain their established role rules. Calendar administration uses existing Super Admin configuration authority. Existing authorized project schedule editors retain their scoped authority. Unassigned users and read-only users cannot mutate; Super Admin receives no blanket bypass.

Use expected-version/source-token checks, idempotency and transactional auditing. Fence dependent records to prevent races between sign-off and new/reopened snags, handover revisions, unresolved queries or changed execution evidence. A stale action returns a recoverable conflict without partial writes. Authenticate opaque evidence references and validate project/entity ownership and file types; preserve upload compensation. Invalidate every affected stage, execution, handover, request, quality, notification and completion read after mutations.

## Compatibility, migration and risks

No automatic backfill or writes on reads. Existing projects render their existing operational content immediately. Missing new records are explicitly unrecorded, not implicitly acknowledged/completed. Existing in-flight execution may continue, while new stage completion requires recorded prerequisites. Previously completed projects retain their completion authority and history and show new stages as historically unrecorded where evidence is absent.

Use additive optional schema fields/collections and versioned contracts. Rollback retains new audit records; validate old code compatibility before treating rollback as safe. No live migration is authorized.

Principal risks are conflicting calendar semantics, historical missing handovers, cyclic completion gates, stale source approval and concurrent blocker creation. Keep the stage plan separate from immutable deadline obligations, avoid requiring future inactive approvals, show missing proof explicitly and test transactional fencing. Production project data has not been inspected.

## Acceptance criteria and verification

1. Four primary stages and timeline render at 1440, 1024, 768 and 390px; keyboard/focus, routing, deep links and drafts work. Existing full execution, priorities, assignments and child panels remain accessible.
2. PM receives the exact current Designer submission and required approved documents. PM/Procurement acknowledgments remain independent; incomplete/revised/stale handovers cannot be acknowledged. History remains readable.
3. Allocation tests cover 6, 10, 15, 25, 40 and larger supported durations plus invalid/short inputs. Integer day totals equal D and display percentages equal 100.0%.
4. Date tests cover configured weekends, holidays, consecutive exclusions, nonworking start, timezone boundaries and year transitions. Revisions recalculate planned dates without altering actuals, original deadlines or history; delays do not extend the plan.
5. Inspection/mobilization evidence and readiness gates work. Stage dependency decisions are enforced on the backend, including direct API attempts.
6. Material follow-ups and receipts retain current Procurement semantics. Query assignment, priority, evidence, resolution, formal closure, reopening and timestamps work without duplicate requests.
7. Final checks and snags block PM sign-off appropriately. Reinspection/history work; inactive future steps remain inactive and current Client/Procurement/project completion checks are preserved.
8. Two asymmetric projects and identities prove assignment/evidence isolation. Test stale versions, source changes, duplicate retries and concurrent acknowledgment/sign-off/blocker races in Mongo replica-set integration tests.
9. Legacy active/completed projects, missing timeline/source data, failed refresh and denied access remain usable and truthful. No read creates records or manufactures approvals.
10. Run focused backend/frontend regressions, both workspaces' typecheck/test/build, transactional replica-set tests, rendered responsive/interaction/accessibility checks and `git diff --check`. There is no lint script. Final handoff must identify exact checks, unrun checks and risks.

## Assumptions and approval boundary

Approval accepts a six-day minimum, explicit default calendar with versioned adoption, inclusive local working dates, a distinct stage-plan baseline, preservation of existing completion approvals, and historical unrecorded states. These defaults resolve otherwise ambiguous edge cases without removing requested functionality. Any implementation discovery that materially changes these contracts returns for specification approval.

Repository AGENTS.md requires specification approval before a separate task plan, followed by task-plan approval and execution-mode selection. No task plan or product implementation is included at this gate.
