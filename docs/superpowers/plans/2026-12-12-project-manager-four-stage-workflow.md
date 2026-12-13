# Project Manager four-stage workflow implementation plan

Status: approved; Mode A selected. Tasks 1–5 implemented and reviewed. Task 6 verification runs finished; focused checks pass, but full-suite regression clearance is blocked by the failures recorded below. No deployment or production mutation performed.

## Execution evidence and contract map

- Baseline: 23 backend tests across timing, PM progress/requests/quality passed; 64 frontend workspace/access tests passed.
- Calendar policy uses separate storage and audit action `working_calendar_updated`; existing duration configuration version/timestamp must remain untouched because historical timing recovery validates its exact audit chain.
- No general duration/start revision API exists. New stage-plan commands own planned start/duration; activation and recovery retain ownership of immutable execution timing and actual start.
- API: `GET/POST /projects/:projectId/pm/workflow`; `GET /projects/:projectId/pm/workflow/handover/documents/:documentId`; `GET/PUT /admin/working-calendar`. PM workflow mutations revalidate assigned manager; calendar mutations revalidate active Super Admin. Existing operation permissions are reused with scoped service enforcement.
- New public DTO: `backend/src/contracts/project-manager-workflow.ts`, re-exported by `shared/projects/managerWorkflow.ts`.
- Stage 1 adapter reads frozen MaterialSignoffBatch submission and approved design-round artifacts. Token excludes Procurement acknowledgment and unrelated draft/configuration changes. PM decisions use PM events, not expanded material-signoff roles.
- Generic queries use a linked new entity because Procurement requests and Client escalations have incompatible fulfillment/disclosure semantics. Initial readiness and Main Line final QA use new stage facts while existing inspections/snags remain authoritative.
- PM commands and existing execution, material, snag, order and completion mutations serialize through shared Project document writes. Stage 3 uses source coverage/current execution verification; it excludes future Client-site and Procurement-readiness gates to avoid cyclic dependencies.
- Current code already contains vendor report-review infrastructure. It is preserved regardless of the separate historical proposal's status.
- Ownership: calendar_impl owns new calendar domain/model/service/tests; handover_impl owns new PM handover adapter/downloads/tests; workflow_backend owns new workflow domain/state/query/coordinator/tests. Primary owns contracts, routes/registry/OpenAPI/app wiring, frontend and integration. Existing targets were clean before assignments.

Approved source: [Four-stage workflow specification](../specs/2026-12-12-project-manager-four-stage-workflow-design.md). User approved this specification on 2026-12-12. Its acceptance criteria are referenced as AC1–AC10 below.

## Boundaries and baseline

- Initial implementation investigation found a clean worktree. At task-plan preparation, only the new specification was untracked. Preserve that approved document and recapture dirty paths and relevant diffs before implementation.
- Keep the 2026-12-11 manager execution-progress proposal separate.
- Only this plan is written at this gate. No product code, dependencies, migrations or runtime data are changed.
- No commits, pushes, deployment, production writes, seeds or live backfills are authorized by this plan.
- Execute one parent task at a time. Within a parent task, only explicitly disjoint slices may run concurrently in Mode A. Mode B performs every task inline, including review and verification.

## Settled implementation contracts

### Source ownership

The new stage coordinator projects existing authoritative records. It does not duplicate procurement orders, execution tasks, existing quality answers or snag state. New storage is restricted to calendar policy, immutable stage-plan revisions, initial site/mobilization answers, PM acknowledgment/sign-off facts and query fields absent from existing records.

Use these proposed files for new bounded modules, adjusting names only to match established conventions without changing scope:

- `backend/src/contracts/project-manager-workflow.ts`: public stage, timeline and command shapes.
- `backend/src/domain/project-manager/workflow.ts` and `working-calendar.ts`: validation, allocation, date and status rules.
- `backend/src/models/ProjectManagerWorkflow.ts`: project stage state and current plan pointer; a separate revision model stores immutable plans if required by repository persistence conventions.
- `backend/src/services/project-manager/workflow.ts`: aggregate reads and transactional stage commands.
- `backend/src/routes/project-manager-workflow.ts`: authenticated workflow endpoints.
- Frontend stage components remain under `frontend/src/features/project-manager/`; calendar controls extend the existing workflow-timelines configuration surface.

### HTTP and state

Use the existing `/projects/:projectId/pm` prefix. Add `GET /workflow` for aggregate status, schedule, blockers, completion counts and allowed actions; bounded commands under `/workflow` for schedule revision, handover acknowledgment, inspection/mobilization answers, readiness and PM sign-off. Add paginated workflow history and query endpoints as needed. Request bodies use existing expected-version, source-token and idempotency conventions; route names must be registered in canonical authorization and OpenAPI before integration.

The aggregate returns a distinct availability state for unrecorded/unavailable historical data. Stage status uses the approved seven values; missing evidence is never mapped to successful completion. Return original/current plan identities, calendar snapshot, total days, per-stage dates/days/display percentages, actual timestamps, counts, delay flags and explicit blockers. Large documents/history remain separate authenticated reads rather than inflating the aggregate.

Mutation results expose the new version and affected source identity. Conflicts require refresh; failed refresh disables consequential actions and preserves drafts. New commands record audit/history and notify through existing PM event conventions. Protected evidence reads enforce project and entity ownership.

### Decisions fixed by the specification

- Minimum D=6; allocations are 2, max(1, round-half-up(D/10)), remaining, 2, with at least one execution day.
- Inclusive project-local working dates and an explicit effective start on the next included date when needed.
- Default calendar Monday–Friday, Asia/Kolkata, no holidays; policy changes affect existing plans only through explicit audited revision.
- New plan revisions do not overwrite immutable execution/priority deadlines or actual timestamps.
- PM acknowledgment is independent of Procurement acknowledgment; new PM sign-off does not complete the project or activate future approval steps.
- Legacy records remain usable without fabricated approvals or read-time writes.

## Dependency-ordered tasks

### Task 1. Confirm integration contracts and regression baseline

Owner: primary agent. Dependencies: plan approval and execution-mode selection. AC: all, especially AC8–AC9.

Trace the current schedule writers, handover submission/file authorization, PM evidence entity validation, completion fences, query/request records and final quality coverage. Identify every mutation that could race with new completion decisions. Confirm whether an existing coordination entity can hold all required generic query fields; extend it where compatible, otherwise add one linked query entity without copying procurement requests.

Record a contract map in this plan: exact operations, schedule writer authority, source tokens, storage fields/indexes, query closure authority and cross-service fence participants. Document any existing API naming substitutions. Material deviations from the specification require approval before dependent writes.

Capture focused current regressions for workspace navigation, execution priorities/completion, material handover, PM requests, quality/snags and project completion. Baseline failures must be separated from regressions. No broad refactor is part of this task.

Mode A may delegate disjoint read-only audits of timing/calendar, handover/evidence and completion/query boundaries. Primary reconciles results before contracts are frozen. Mode B conducts these sequentially.

Exit: source/authority/fence map recorded; exact writer ownership established; baseline evidence captured.

### Task 2. Implement calendar, schedule and shared stage foundations

Owner: primary for public contracts and integration; bounded backend/frontend owners only in Mode A. Depends on Task 1. AC3–AC5, AC8–AC9.

1. Define public DTOs and validators; keep existing operational `PM_TABS` semantics separate from the new primary stage keys to preserve old consumers.
2. Implement pure allocation, percentage apportionment, included-date traversal, elapsed planned progress and status precedence. Validate finite supported ranges, timezone, holiday uniqueness and nonempty working week; use bounded calculations.
3. Add versioned calendar policy through existing workflow-timelines configuration service/model/routes. Keep duration-band updates compatible with older clients; calendar updates use their own explicit validated command and version checks.
4. Add additive workflow state and immutable schedule revision persistence with project/version indexes. Read missing records without creating them. Initial setup is an explicit command against proven saved execution timing.
5. Integrate authorized duration/start writers so changes produce one atomic revision; preserve original baseline and actuals. If an existing writer cannot satisfy this atomically, block that path with a clear conflict rather than leaving a stale plan.
6. Extend Configuration UI for weekend, timezone and holiday policy using established controls and authority. No unrelated Configuration redesign.

Focused tests: D=6/10/15/25/40/large; invalid and short inputs; sum/percentage properties; consecutive holidays; alternative weekend; nonworking start; timezone/year transitions; explicit calendar adoption; revision conflict/retry; unchanged actual/original deadlines.

Safe Mode A parallelism after DTOs are frozen: pure calendar/domain and tests; isolated calendar configuration UI and tests against fixed mocks. Primary owns shared contracts, authorization, app registration and integration files. Backend persistence follows domain completion.

Exit: backend schedule source and calendar policy work end-to-end, with focused checks passing.

### Task 3. Implement handover, readiness, queries and final-stage decisions

Owner: backend implementer or primary in Mode B. Depends on Task 2. AC2, AC5–AC9.

Implement in ordered substeps, since coordinator and transaction boundaries are shared:

1. Add a PM-safe read projection of the exact current submission in `material-signoff.service.ts`, with approved drawings/render/BOQ references and narrowly scoped file access. Store acknowledgment against submission/version/digest and actor. Retain Procurement acknowledgment behavior and Designer release gates.
2. Add stable initial inspection/mobilization definitions and persisted answers, evidence, observations, issues, remarks and readiness acknowledgment. Reuse `project-manager/evidence.ts` and existing issue services; no second recurring inspection system.
3. Extend PM coordination/query behavior for assignment, categories, priority, required dependencies, evidence, resolution/closure/reopening and immutable history. Link existing procurement/supply/selection artifacts. Reuse PM events for in-app notification routing. Reject circular/self dependencies or unavailable referenced records.
4. Extend final quality coverage only where existing `quality.ts`, material verification and `client.ts` snag workflows lack required checks. Use stable Main Line/source IDs. Require verified rectification where existing policy demands it.
5. Implement aggregate completion derivation and PM sign-off. Future approval descriptors are inactive, not fake approvals. Do not alter current Client acceptance, Procurement readiness or Super Admin project completion policy.
6. Fence source mutations and sign-off transactions through existing project/completion coordination. Include new/reopened snag, query/dependency change, handover revision and execution-source change paths. Revalidate current assignment within each transaction. Idempotent retries return one outcome; conflicting key reuse fails.

Affected existing areas: `material-signoff.service.ts`, its source/attachment services as necessary, PM `common.ts`, `evidence.ts`, `requests.ts`, `quality.ts`, `client.ts`, `workspace.ts`, existing project/site completion services only where a fence or projection integration is required. Preserve backend `.js` relative imports.

Focused replica-set tests use two unequal projects and distinct PM/Procurement/vendor identities. Cover independent acknowledgment, missing/revised evidence, stale source/version, assignment loss, denied file access, readiness gates, query reopen/closure, critical snag rejection, source changes after signing and simultaneous blocker creation. Verify historical read-only behavior and rollback of failed transactions.

Exit: all stage commands and projections satisfy backend rules independently of frontend visibility.

### Task 4. Integrate APIs and the four-stage PM interface

Owner: primary for API/authorization integration; frontend implementer for assigned UI paths in Mode A. Depends on Task 3. AC1–AC2, AC5–AC9.

1. Complete route registration, operation authorization, runtime validation and OpenAPI. Keep assignment-scoped access and explicit Super Admin operations. Reconcile all API response shapes with frontend types.
2. Extend `ProjectManagerWorkspace.tsx` with four primary tabs and the compact backend-driven timeline. Extract existing execution content only as needed to embed it intact in Stage 3. Preserve `SiteManagerProjectPage`, `ProjectExecutionPage`, P1/P2/P3 behavior, estimates links and existing operational panels.
3. Add Stage 1 read-only shared handover content and independent acknowledgment; reuse material checklist presentation without mounting unauthorized Procurement commands.
4. Add Stage 2 two-section checklist, observations/evidence and readiness forms. Preserve drafts on errors and conflicting refreshes.
5. Add missing query UI within Stage 3, linking existing material requests and counterpart panels rather than duplicating them.
6. Compose Stage 4 from `PMQualityPanel`, existing snag/material verification components and a bounded PM sign-off form/history. Display inactive future approval steps clearly.
7. Extend `projectManagerApi.ts` query keys/invalidation and event refresh handling for schedule, calendar, handover, new queries, quality and completion. Recheck availability after refresh; no stale successful action state.
8. Map legacy section/entity/assignment/inspection URLs to primary stages and retain browser history and focus behavior. Resolve old full-detail URLs within Stage 3. Preserve unsaved-change guards.

Mode A safe split after API freeze: frontend owns project-manager UI/types/CSS/tests; primary owns backend routes, registry, OpenAPI and registration. Calendar UI work from Task 2 is complete before the frontend touches shared configuration integration. No two writers edit the same API/type file.

Focused rendered tests cover tab/deep-link navigation, existing full detail and priorities, acknowledgment independence, all checklist/query/sign-off interactions, stale/denied/missing-source states, draft preservation and disabled future actions. No new design-system dependency is expected.

Exit: complete workflow usable through real API integration; existing operational functionality preserved.

### Task 5. Integrated integrity review and corrective fixes

Owner: primary; `integrity_reviewer` in Mode A after all writers finish. Depends on Task 4. AC1–AC9.

Inspect the integrated diff against the approved spec. Trace source identities, original/planned/actual dates, 100% allocation, assignment/evidence boundaries, query closure authority, missing-data states and completion races. Verify historical active/completed projects and old client requests remain compatible. Ensure no changes silently activate future approval stages or reinterpret financial/execution KPI progress.

Resolve confirmed findings in owned paths and rerun affected focused tests. Review additive schema rollback compatibility; retain audit history rather than deleting data. Document any operational limitation without running migration/backfill.

Exit: material review findings resolved; integrated code ready for final verification.

### Task 6. Final verification and handoff

Owner: primary; `verification_runner` in Mode A after review fixes and writers are finished. Depends on Task 5. AC10 plus all criterion-specific checks.

Run focused new tests first, then shared authorization/API and preserved workflow regressions. Exact new test filenames are recorded when created; expected groups include `project-manager-workflow`, working calendar/timeline, handover acknowledgment, stage commands and concurrency.

Required commands from workspace directories:

```sh
# backend/
npm test -- tests/authorization-policy.test.ts tests/frontend-authorization-contract.test.ts tests/route-operation-registry.test.ts tests/api-docs.test.ts tests/project-manager-openapi.test.ts
npm run typecheck
npm test
npm run build

# frontend/
npm test -- src/features/project-manager src/features/material-signoff/MaterialSignoff.test.tsx src/features/workflow-timelines/WorkflowTimelinesPage.test.tsx
npm run typecheck
npm test
npm run build

# repository root
git diff --check
git status --short
```

Run new/changed transactional replica-set suites explicitly using repository test setup, even if included in the full suite. A skipped or unavailable replica-set test is not a passing check. Use isolated test fixtures, not application seed scripts or production data.

Run the application for rendered checks at 1440, 1024, 768 and 390px. Exercise all four stages, long labels, document/photograph access, tabs, keyboard and focus restoration, old deep links, narrow layouts, failed mutations/refresh, stale forms, incomplete/complete projects and historical missing data. Check console/network errors and accessible names/contrast using available existing tooling. Inspect actual screenshots; code-only tests do not replace visual validation.

Report exact commands/results, baseline failures, unrun checks and remaining risks. Summarize modified files, reused components, APIs, additive database changes and date logic. Identify ignored temporary verification outputs and avoid retaining unnecessary artifacts. No lint script exists; do not claim lint passed. No OCR changes or OCR suite is expected for this scope.

Exit: all required evidence reconciled. Do not call partially verified work complete.

## Ownership and concurrency rules

Primary owns this plan, product interpretation, shared contracts, authorization, cross-service fences, route/app integration and final reconciliation. Backend writers own only explicitly assigned backend modules/tests; frontend writers own explicitly assigned frontend modules/tests. Every writer must preserve unrelated edits and work around other contributors' changes.

Mode A has at most three child slots. Use them only for independent audits or the disjoint slices identified above; do not parallelize shared coordinator, shared schema or fence writes. Delegate review and verification sequentially after implementation. Mode B uses no implementation subagents and performs equivalent checks inline.

## Approval boundary

This plan requires approval under repository AGENTS.md. Approval advances to the execution-choice gate only. Implementation starts only after the user selects Mode A or Mode B. Material changes to approved behavior require updating and approving the specification; routine file naming and bounded implementation choices do not reopen the gates.


## Implementation and verification record (2026-12-12)

### Delivered scope and affected areas

- Four primary stages wrap the existing `ProjectManagerWorkspace` execution content. Existing task/priority detail, Procurement requests, vendor panels, quality, snags and material verification are reused. New `PMWorkflow`, `PMWorkflowForms` and `PMWorkflowQueryNotice` provide stage controls and scoped query notices. `WorkingCalendarPanel` extends existing Workflow Timelines configuration.
- Backend additions: workflow/calendar domains, shared contract, workflow/calendar models and services, exact submitted-handover adapter, recipient query reader, authenticated routes and OpenAPI definitions. Integration changes are confined to app registration, operation/audit registries, PM events/common/notification projection and corresponding fixtures.
- APIs added: GET/POST `/projects/:projectId/pm/workflow`; GET `/projects/:projectId/pm/workflow/handover/documents/:documentId`; GET `/projects/:projectId/pm/workflow/queries/:queryId`; GET `/projects/:projectId/pm/workflow/queries/:queryId/evidence/:evidenceId`; GET/PUT `/admin/working-calendar`.
- Additive persistence: `WorkingCalendar`, `ProjectManagerWorkflow`, immutable `ProjectManagerWorkflowPlan`, linked `ProjectManagerWorkflowQuery`, and optional PM event `notificationEntityId`. Existing execution, handover submission, financial and approval records remain authoritative. No read initializes state; no migration, seed, backfill or production write was performed.
- Allocation: integer D from 6 through 5840; handover 2, mobilization max(1, round-half-up(D/10)), execution remainder, quality 2. Inclusive dates skip snapshot-configured excluded weekdays/holidays in project timezone. Largest-remainder display percentages total 100.0%. Audited revisions preserve original and actual dates; delay never extends dates automatically.
- Separate calendar persistence is intentional: changing the duration configuration document would damage its established historical recovery audit chain. No dependency or lockfile changes.

### Integrity review

Independent review cleared all reported issues after corrections: downstream Client acceptance preserves PM quality/sign-off; transitive query dependencies remain blockers; schedule drafts retain their original version/source/calendar; completed projects show immutable recorded decisions; date-only presentation is timezone-safe; notification recipients receive scoped query reads/evidence with current membership checks. Final review found no remaining blocking defect in those paths.

### Verification evidence

- Baseline before implementation: 23 focused backend and 64 frontend tests passed.
- Backend focused integrated: `npm test -- --maxWorkers=1 --hookTimeout=60000 tests/working-calendar.test.ts tests/working-calendar.replica-set.test.ts tests/project-manager-handover.replica-set.test.ts tests/project-manager-workflow.test.ts tests/project-manager-workflow.replica-set.test.ts tests/project-manager-workflow-sources.replica-set.test.ts tests/project-manager-workflow-query-read.replica-set.test.ts`: **7 files, 56 passed**. Includes real replica-set transactional/source/assignment/evidence tests. Initial sandbox attempts could not bind ports; unrestricted parallel attempt hit setup timeouts. Bounded rerun passed without changing assertions.
- Frontend focused seven-file workflow/calendar/query-notice/access regression run: **99 passed**; existing workspace/access/calendar regression run: **74 passed**; latest shell/draft/date regression run: **9 passed**. Runs overlap; these are not additive unique-test counts. Logs: `/tmp/lisno-four-stage-frontend-focused.log`, `/tmp/lisno-four-stage-ui-regressions.log`, `/tmp/lisno-four-stage-final-ui-adjustments.log`.
- Both `backend/` and `frontend/`: `npm run typecheck` **passed**, `npm run build` **passed**. Frontend retains its large-chunk warning.
- Browser QA used production stage components with synthetic authenticated API fixtures at 1440, 1024, 768 and 390px: no horizontal page overflow; all four stages navigated; checklist expansion checked; axe WCAG A/AA scan reported no violations for each stage; desktop/mobile screenshots inspected. This was not live-backend browser end-to-end verification. Actual execution preservation is covered by rendered regression tests. Artifacts moved out of source to `/tmp/lisno-four-stage-visual-20261212`.
- Full frontend `npm test`: initial run **531 files passed, 28 failed; 8795 tests passed, 217 failed**. The new workflow read was missing from the synthetic enterprise fixture; it is now registered explicitly for opted-in PM projects. Five focused PM fixture/navigation tests pass. A final whole enterprise-file rerun reports **68 passed, 8 failed**, improving its original 65 passed/11 failed; remaining failures concern estimates, recommendations, pricing and drawing reviews. The full 559-file suite was not repeated after this fixture-only fix. Do not infer a green full suite from focused results. HEAD inspection proves stale authorization policy/count/route expectations predate this task; the other broad failures have not all been proven baseline.
- Full backend `npm test -- --maxWorkers=2 --hookTimeout=60000`: **458 files passed, 49 failed, 3 skipped; 9389 tests passed, 176 failed, 24 skipped; one unhandled error** (1459.71 seconds). The unhandled `MongoNotConnectedError` originated in the password-reset replica-set suite. No new workflow/calendar/handover test file failed. Log: `/tmp/lisno-four-stage-backend-full.log`. Bounded workers avoid overwhelming local replica-set resources. Other failures span existing finance, Procurement, estimates, authentication and contract checks; not every failure has been proven baseline.
- `git diff --check`: passed at final handoff; working tree contains only scoped source/test/spec/plan changes. No runtime artifacts were added.

### Limits and operational notes

No deployment, commits, pushes, external delivery, live migration or production mutation occurred. No OCR changes; OCR tests and lint were not run (repository has no lint script). Workflow aggregate currently returns all project queries and plan revisions; displayed PM history uses the existing bounded recent-history helper. Very large project histories may need pagination later. Historical projects without recorded stage decisions remain explicitly unrecorded; no approval data is fabricated. Full-suite failures and browser verification scope remain part of the handoff, not a claim of complete regression clearance.

Final enterprise command: `npm test -- src/test/fixtures/enterpriseTransport.test.tsx`; log `/tmp/lisno-four-stage-enterprise-final.log`. Fixture changes are in `frontend/src/test/fixtures/enterpriseProjectManagerData.ts` and its transport test. No application behavior changed in this final correction.

Exact focused frontend command: `npm test -- src/features/project-manager/PMWorkflow.test.tsx src/features/project-manager/PMWorkflowForms.test.tsx src/features/project-manager/PMWorkflowQueryNotice.test.tsx src/features/workflow-timelines/WorkingCalendarPanel.test.tsx src/features/project-manager/ProjectManagerWorkspace.test.tsx src/features/project-manager/ProjectManagerOperationalAccess.test.tsx src/features/workflow-timelines/WorkflowTimelinesPage.test.tsx` (99 passed). The later 74-test rerun used the final three paths; the 9-test rerun used `PMWorkflow.test.tsx`. Frontend typecheck also passed after the final enterprise fixture changes.

Shared-contract failure provenance: `git show HEAD` confirms nine Inspector/schedule operations already existed without corresponding normative fixture rows, and the routed-permission assertion still expected 284. Existing PM inspection/evidence request bodies lack the exactness marker expected by `project-manager-openapi.test.ts`. Isolated `npm test -- tests/api-docs.test.ts -t 'structurally valid'` fails on existing Material/PMC/Knowledge/DesignWorkflow schemas, with zero new PMWorkflow/WorkingCalendar schema error lines. HEAD already contains OpenAPI 3.0-incompatible nullable type arrays such as `designerSignedAt: { type: ["string", "null"] }`; no unrelated schema repair was made. Full-suite failure provenance is partial, not a claim that every failure predates this task.


Final shared-contract reconciliation: all three route-manifest differences consist of the same nine pre-existing Inspector/schedule operations; the fourth failure is the existing 284-versus-286 permission count. The existing PM vendor-quality test fails on the payment label (`Payment routing needs reconciliation` versus expected `Managed by Finance`), in an unchanged payment-projection path. These do not establish that all 176 backend failures are baseline. No new workflow suite failed in the full run; its 56 focused tests passed separately without the password-reset unhandled error.

Acceptance evidence mapping: AC1/AC9 are covered by rendered workspace, stage, draft, query-notice and synthetic browser checks; AC2 by handover replica tests; AC3/AC4 by calendar unit/replica and stale-schedule rendered tests; AC5–AC8 by workflow/source/query-recipient replica tests plus rendered forms. AC10 commands were executed, but broad-suite failures prevent claiming complete regression clearance. Live-backend browser end-to-end validation and production rollout remain unperformed.
