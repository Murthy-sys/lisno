# Project duration visibility correction: task plan

Status: specification and task plan approved; Mode A selected. Implementation and scoped integrated verification completed.

Source: [approved specification](../specs/2026-12-12-project-duration-without-historical-deadline-design.md). Acceptance criteria AC1–AC6 below follow the six specification criteria in order.

## Boundaries

Preserve the existing dirty worktree, valid original timelines, historical recovery protections, and pre-start preview behavior. No migration, live data repair, seed, dependency addition, commit or deployment. Current estimates are read-only and cannot become scheduling authority. Keep one parent task in progress. Primary owns shared contracts and integration.

## 1. Freeze the projection and reproduce the missing duration

Owner: primary. Dependencies: approved plan and execution mode. AC1–AC6.

- Capture initial dirty paths and relevant diffs before any writer starts; reconcile existing changes in each assigned file.
- Add a failing regression for an already-started project without a recoverable snapshot but with an immutable approved estimate and saved configuration.
- Define an additive optional `executionDurationEstimate` projection distinct from `executionDeadline`: ready/tentative/unavailable status, nullable workdays, reason, and calculation source/configuration disclosure. It has no start or deadline date.
- Define explicit behavior for malformed snapshots and completed historical projects: retain original review state and never invent historical values. Use the current estimate only for eligible non-completed projects lacking a valid baseline.

Affected areas: backend timing/PM contracts, shared frontend types and applicable OpenAPI projections. Exit: fixture reproduces the reported control-flow issue and contract separates estimate from baseline.

## 2. Calculate an independent duration on the backend

Owner: backend slice. Depends on Task 1. AC1–AC5.

- Extend `services/project-execution-timing-read.ts` to calculate a nonbinding duration for eligible legacy projects without returning early solely because `actualStartAt` exists. Keep recovery availability and historical deadline results separate.
- Read immutable approved-round line items and an actually saved Workflow Timelines configuration. Preserve PMC, included-line and Custom-costing semantics; reuse the existing Designer selector with Execution bases and row-specific column-30 cap. Missing saved configuration is unavailable for this new legacy projection, not a default numeric estimate.
- Preserve all saved snapshots and pre-start behavior. Do not write on reads, derive a date from an old start, or use the new estimate in operational deadlines or stage-plan suggestions/limits.
- Carry the projection through PM workspace and workflow reads, including historical-view handling, without persisting a current estimate as workflow history or changing mutation source/CAS/replay guarantees.

Owned areas: timing read service, PM workspace/workflow projection integration, and backend regression tests. Primary owns any shared contract adjustment. Existing scheduling consumers remain on the original baseline resolver.

Tests: two unequal approved projects; missing historical configuration with available current configuration; missing current configuration/source; tentative Custom scope; correct row/cap; saved snapshot unchanged; completed project unchanged; GET writes absent; displayed estimate does not enable stage planning or change vendor/Procurement/risk bounds.

## 3. Show project duration above the four stages

Owner: frontend slice. Depends on Task 1 contract; integrate after Task 2. AC1–AC4, AC6.

- Extend the existing deadline component and PM workspace wiring to show **Estimated project duration: N working days** independently of **Needs timeline review**.
- Clearly label current-configuration estimates and show the source/version, selected band/column, base, maximum and Design comparison. Reuse established disclosure markup without duplicating calculation logic in the UI.
- Render **Project duration unavailable** with a precise reason when calculation cannot be supported. Keep valid saved durations primary and preserve pre-start rendering.
- Ensure workflow text does not suggest the current estimate is an approved stage-plan baseline. Preserve disabled actions and existing recovery behavior.
- Update synthetic QA fixtures to include the exact active-legacy state from the reported failure, alongside a valid saved project and an unavailable-source project.

Owned areas: `ExecutionProjectDeadline.tsx`, `ProjectManagerWorkspace.tsx`, related PM types/fixtures and rendered tests; touch `PMWorkflow.tsx` only where explanation needs adjustment. No independent frontend arithmetic or API authorization changes.

Tests: legacy duration visible with deadline still under review; disclosure correctness; saved/pre-start states; missing source/configuration; project switching and all stage navigation; disabled planning remains disabled. Inspect at 1440px and 390px with keyboard/accessibility checks.

## 4. Integrate, review and verify

Owner: primary. Depends on Tasks 2–3. AC1–AC6.

- Review source lineage, snapshot immutability, contract separation, completed-state handling, read-only behavior and lack of scheduling side effects.
- Run focused backend timing/workflow/workspace/consumer replica tests and frontend deadline/workspace/workflow tests; include new regressions. Run backend/frontend `npm run typecheck` and `npm run build`.
- Broaden only if changed shared consumers or newly discovered risks require it; prior whole-repository failures are documented in the preceding plan and are not assumed fixed.
- Browser-test the active-legacy duration state and its calculation disclosure using the real UI. State explicitly whether synthetic transport or authenticated local data was used. Do not claim the screenshot project's exact calculated days without inspecting its authorized source data.
- Run `git diff --check`, inspect final status, and move temporary screenshots/logs outside the worktree. Report exact checks, residual failures, affected files and any unavailable live-data verification.

## Ownership and parallelism

Mode A: after Task 1 freezes the contract, Tasks 2 and 3 can run in parallel on their non-overlapping backend/frontend paths. Primary alone edits shared contracts/OpenAPI and coordinates integration. Use an integrity reviewer after writers finish, followed by a verification runner. Agents must preserve others' edits.

Mode B: primary performs the same tasks, integrity review and verification inline. No implementation agents.

## Approval boundary

Task-plan approval advances to the execution-choice gate. Ask the required Mode A/Mode B question once before implementation. No additional product/formula choice is pending.


## Execution record

- Initial dirty status/diff: `/tmp/lisno-duration-correction-initial-status.txt` and `/tmp/lisno-duration-correction-initial.diff`. Prior work preserved.
- Root owns additive `ExecutionDurationEstimate` contracts, shared exports, PM/OpenAPI schema and schema regression. Backend owns timing read and workspace/workflow projection; frontend owns duration display and QA/rendered coverage.
- Current estimate has status, nullable days/reason and source/calculation disclosure, with no date or start. Missing legacy saved configuration produces unavailable; pre-start behavior is unchanged. Valid baselines remain primary; malformed active baselines may expose a separately labelled estimate. Completed historical projects do not.
- Current estimates do not enter historical recovery fingerprints, stage-plan suggestions, scheduling bounds, or immutable command/replay results. Read endpoints supply fresh estimates; existing query refresh obtains them after mutations.
- Backend focused replicas: 2 files/21 tests passed; frontend main rendered suites: 68 tests, workflow: 9, PM enterprise: 4; both writer typechecks pass. Independent final verification follows integrity review.
- Root browser inspected synthetic legacy `pm-garden` at 1440px/390px: estimated56days, original deadline under review, base40/max64 disclosure, keyboard operable summary, no horizontal overflow, zero console errors/axe violations. Contrast automation incomplete on existing imagery. Screenshots `/tmp/lisno-duration-correction-{1440,390,390-disclosure}.png`. This proves rendering with synthetic inputs, not the actual value for Lisno000013. Temporary browser/server closed.
- No dependencies, migration, seed, live data repair, commit or deployment.


## Final verification

Independent integrity review found no confirmed defect. Independent verification runner reported:

- Backend: `npm test -- --maxWorkers=1 --hookTimeout=60000 tests/project-execution-timing-read.replica-set.test.ts tests/project-manager-workflow.replica-set.test.ts tests/project-manager-workspace.replica-set.test.ts tests/project-deadline-consumers.replica-set.test.ts`: 41 tests passed.
- Backend schema: `npm test -- --maxWorkers=1 tests/project-manager-openapi.test.ts -t 'separates current duration'`: 1 passed, 5 intentionally filtered.
- Frontend: `npm test -- --maxWorkers=1 src/features/execution/ExecutionProjectDeadline.test.tsx src/features/project-manager/ProjectManagerWorkspace.test.tsx src/features/project-manager/PMWorkflow.test.tsx`: 77 tests passed.
- Frontend enterprise: `npm test -- --maxWorkers=1 src/test/fixtures/enterpriseTransport.test.tsx -t 'Project Manager|project manager|working calendar'`: 4 passed, 73 intentionally filtered.
- Both workspaces: `npm run typecheck` and `npm run build` passed. Frontend retains its >500 kB bundle warning.
- `git diff --check` passed; status inspected with existing authorized dirty work preserved. Logs: `/tmp/lisno-duration-final-*.log`.

Totals are 42 backend and 81 frontend focused tests across separate commands. Full suites were not repeated for this bounded read-only additive correction; earlier broad failures remain documented in the preceding configured-deadlines plan. No lint script exists. OCR unchanged/not tested. Browser checks used synthetic transport; actual Lisno000013 approved inputs/current saved configuration were not inspected, so no exact live duration is asserted. No migration, seed, production mutation, deployment or dependency change.
