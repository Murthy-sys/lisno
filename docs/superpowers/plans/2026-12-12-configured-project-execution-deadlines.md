# Configuration-derived execution deadlines: task plan

Status: specification and task plan approved; Mode A selected. Tasks 1–5 implemented; integrated integrity review found no confirmed defects. Task 6 completed with focused/typecheck/build/browser checks passing; broad-suite prior failures remain and are documented below.

Approved source: [Configuration-derived project execution deadlines](../specs/2026-12-12-configured-project-execution-deadlines-design.md). AC1–AC9 below refer to that specification. The user's final clarification fixes the maximum at the applicable value band's **30% Execution workdays column**.

## Operating boundaries

Preserve all prior uncommitted four-stage and retained-deadline changes. Capture dirty paths and relevant file diffs before writers begin. No commit, push, deployment, seed, backfill or live data correction is authorized. This plan changes application behavior and adds tests; it does not authorize rewriting existing project dates.

Keep one parent task in progress. Primary owns contract decisions, shared integration, this plan and final reconciliation. In Mode A, delegate only disjoint paths after contracts are frozen; in Mode B perform all tasks inline. Neither mode changes approval or data-safety boundaries.

## Task 1: Trace deadline consumers and freeze the source contract

Owner: primary. Depends on plan approval and execution-mode selection. AC1–AC8.

1. Trace all Project creation paths, date serializers, repository implementations, activation branches, historical recovery, Designer duration selection, approved execution-source selection and configuration fences. Distinguish Project dates from Floor dates; do not make unrelated floor commitments nullable.
2. Inventory consumers of `plannedEndAt`: PM/Client/Designer/Admin displays, material handover, Procurement order defaults, vendor schedule constraints, finance/risk/KPI projections and reports. Record each consumer's transition from raw date to verified commitment/configured execution deadline.
3. Establish evidence rules for manually entered commitments, known automatic placeholders and unverified historical dates. A date equal to creation +90 days is never sufficient proof. Preserve raw legacy values for audit while refusing to use unproven values as operational deadlines.
4. Freeze an additive public timing projection using existing execution DTOs where possible: calculation status, duration, deadline/start, saved source/configuration identity, chosen band/column/base, applicable maximum and commitment provenance. Distinguish estimated duration awaiting start from an immutable active baseline.
5. Freeze the narrowly scoped project-level recovery command, expected source/version checks, idempotency and permission operation. Reuse assigned-PM authority and the existing recovery engine; do not require issued work or grant broader project access.
6. Capture focused baseline tests and record known failures. Do not classify every pre-existing broad-suite failure as baseline without evidence.

Mode A may use bounded read-only audits for persistence/creation, scheduling/finance consumers and frontend/API consumers. Primary reconciles the contract before any writer starts. Exit: source map, evidence policy, exact ownership and compatibility strategy recorded here.

## Task 2: Remove arbitrary dates and establish nullable, provenance-safe commitments

Owner: backend foundation implementer; primary owns shared contracts. Depends on Task 1. AC1, AC7–AC8.

- Remove automatic +90-day assignments in `admin-project.service.ts` and `estimate-project-handoff.ts`. Do not replace them with another fixed duration, today's date or an estimate lacking a start.
- Update Project persistence and public/repository types to allow absence of a commitment; align memory and Mongo serialization without converting null to the Unix epoch. Keep explicitly entered Designer commitments with explicit provenance and actor/time where established by the creation event.
- Implement the shared read-only commitment/deadline resolver decided in Task 1. Resolve historical provenance only from adequate saved evidence. Preserve unknown raw legacy values, but classify them as unverified rather than presenting them as confirmed deadlines.
- Update creation tests for Sales/Sales Manager initiation and approval-created projects. Cover explicit Designer dates, null serialization, asymmetric identities and transactional rollback.

Affected areas: `models/Project.ts`, `repositories/types.ts`, memory/Mongo mappings, creation services, project DTO/OpenAPI shapes, approved source/handoff projection as necessary. No migration execution. Exit: new projects have no fabricated commitment; both repository implementations return truthful dates/statuses.

## Task 3: Connect authoritative duration, activation and project-level recovery

Owner: execution timing implementer. Depends on Task 2's frozen resolver/contracts. AC2–AC6, AC8.

- Reuse `calculateWorkflowCostingDuration` and existing matrix expansion. Preserve Designer selection semantics, execution phase, pending-custom tentative behavior and band boundaries. Enforce the row-specific column-30 maximum; lower selections keep their durations. Do not alter accepted historical calculations or published proposal terms.
- Derive pre-execution duration only from a proven approved source; missing start means no absolute deadline. Use saved configuration, never unsaved Configuration preview values.
- Preserve activation snapshot creation and atomic configuration/source fences; reconcile alternate activation paths. An already-active project missing timing must expose recovery/review, not silently use current configuration or restart execution.
- Expose the project-level recovery command through the established PM architecture. Register authorization, exact request schema and OpenAPI. Revalidate current assignment, source and state inside the transaction; audit actor/evidence and make retries deterministic.
- Route PM timing and four-stage allocation through the authoritative projection. Preserve original dates, actuals, six-day stage-plan validation and snapshot calendar semantics. Do not convert a short configured duration into a larger guessed value.

Tests: Designer/Execution parity for identical sources; all band and column boundaries including above 30; PMC valuations; missing/unsupported values; saved versus changed configuration; two unequal projects; activation/config races; successful/failed/duplicate/concurrent recovery; no issued-work prerequisite; historical evidence gaps; existing baseline unchanged; GET writes prohibited.

Exit: duration and deadline are reproducible from recorded inputs, and historical recovery cannot invent provenance.

## Task 4: Replace raw placeholder consumption across operational boundaries

Owner: bounded backend consumer implementer, with primary integration. Depends on Tasks 2–3. AC7–AC8.

- Update vendor schedule constraints to use verified commitment and valid immutable execution/priority deadlines. Absence of a separately entered commitment alone must not create a fake bound; absence of a required execution baseline remains explicit.
- Update Procurement preparation/material-handover defaults to use a proven applicable deadline or no date. Do not change issued order dates or published artifacts.
- Update finance/risk/KPI projections and reports so unknown/automatic placeholder dates cannot create false overdue results. Preserve financial amounts, original obligations and separate manual evaluations.
- Align any other inventoried project-date consumer; do not rewrite unrelated domain logic or duplicate the resolver.

Tests use unequal projects with confirmed timing, manual commitments, known placeholders and unknown legacy provenance. Verify schedule rejection/acceptance against real bounds, no false risk, correct null behavior and unchanged published/financial data.

## Task 5: Integrate clear project timing and Configuration comparison UI

Owner: frontend implementer. Depends on Tasks 2–3 contracts; final integration follows Task 4. AC2–AC3, AC5–AC8.

- Preserve the persistent deadline location above all four PM stages. Display confirmed deadline, tentative duration, duration awaiting start, or missing evidence explicitly. Label verified separately entered commitments distinctly; hide no raw data behind a fabricated successful state.
- Add a concise calculation disclosure with source/version, value band, selected column, saved Execution base, calculated days, row-specific maximum, configuration revision and start/timezone. Use backend values only.
- Add authorized project-level recovery with actionable blockers, explicit confirmation/reason where required by the command, pending/error states, draft preservation and refresh/CAS handling. Invalidate all affected PM/overview/execution queries after success; clear data on denied access and project switching.
- Reconcile Configuration explanation with the approved Designer quotient policy and column cap. Preserve editable matrices and distinguish unsaved comparison preview from saved project baselines. No changes to existing saved matrix values.
- Update necessary Client/Designer/Admin/Procurement date consumers to handle missing/unverified commitments consistently, without unrelated redesign. Update directly affected fixtures to carry explicit provenance instead of manufacturing dates.

Rendered coverage: all four stages, full detail, two projects, reload/navigation, tentative/unavailable/awaiting-start/completed states, provenance disclosure, recovery success/conflict/denial, config preview isolation, null dates and standalone execution preservation. Browser checks at 1440 and 390px with keyboard/accessibility and no horizontal overflow.

Safe Mode A parallelism: after contract freeze, frontend Task 5 may progress against fixed mocks alongside backend Tasks 3–4 only when ownership is disjoint. Tasks 3 and 4 can overlap only after the shared resolver is complete. Primary alone coordinates edits to shared contracts, app/route registries and common query infrastructure.

## Task 6: Integrated integrity review, verification and handoff

Owner: primary. In Mode A use `integrity_reviewer` after writers finish, then `verification_runner` after review fixes. Depends on Tasks 2–5. AC1–AC9.

Review no-default-date creation, proof-based legacy classification, Designer formula parity/30-column cap, approved source/paise lineage, snapshot immutability, calendar/timezone behavior, null handling, permission/CAS/idempotency, vendor bounds and finance risk. Reconcile all affected consumers with the Task 1 inventory. Fix confirmed regressions and rerun affected checks.

Focused backend verification includes existing or extended suites:

```sh
npm test -- tests/designer-custom-costing-duration.test.ts tests/execution-timing.test.ts tests/workflow-timelines.test.ts tests/admin-projects.test.ts
npm test -- --maxWorkers=1 --hookTimeout=60000 tests/execution-timing.replica-set.test.ts tests/admin-projects-mongo.replica-set.test.ts tests/project-manager-workspace.replica-set.test.ts tests/project-manager-workflow.replica-set.test.ts
npm run typecheck
npm run build
```

Add the exact creation/handoff, recovery, schedule, Procurement, finance and OpenAPI regression filenames to the execution record when implementation settles; run them explicitly. Do not weaken transaction semantics or assertions to handle sandbox/worker-resource failures.

Frontend verification includes deadline, PM workspace/access/workflow, recovery, Workflow Timelines and every directly changed date consumer. Run affected typecheck/build, rendered interaction/accessibility checks and desktop/mobile browser validation. Record whether the browser uses synthetic transport or a real backend.

Because this changes shared persistence/date contracts, run both full test suites with bounded concurrency after focused checks. Reconcile against documented previous failures, report exact totals/new failures and investigate failures in changed paths. Previous whole-repository green status is not assumed. Run `git diff --check` and inspect final status. No lint script exists; OCR is unaffected.

Handoff must report files, calculation/cap, source/commitment rules, API and additive/nullable storage changes, exact checks and limitations. Record generated artifacts under ignored temporary paths. State explicitly that no live historical correction ran. If a later historical-data repair is needed, prepare a separate evidence-based dry run, conflict report and rollback strategy; obtain authorization for the exact live target before execution.

## Approval boundary

Task-plan approval advances only to execution choice. Ask the exact Mode A/Mode B question once; start implementation after selection. All calculation/source rules and legacy safety constraints derive from the approved specification; routine file naming does not reopen completed gates.

## Execution contract and evidence

- Initial dirty paths/diff captured at `/tmp/lisno-configured-deadlines-initial-{status.txt,diff}`. Earlier workflow/deadline edits are preserved.
- Baseline four focused backend files: 101 tests passed after retrying the sandbox-blocked local HTTP listeners. Log `/tmp/lisno-configured-deadlines-baseline.log`.
- New explicit commitment evidence: `plannedEndProvenance: { source: "manual", date, recordedAt, recordedById }`; exact date must match the stored commitment. Missing historical evidence is unverified, not proof of a manual or automatic date. No per-project date heuristic or read-time backfill.
- Shared pure resolver `domain/project-deadlines.ts`: `verifiedProjectCommitment`, `executionProjectDeadlineDate`, `operationalProjectDeadline` (earliest proven obligation), and matching Mongo expressions. New automatic creation stores null; Floor dates stay required. Public project commitment values are proof-based; raw historical values remain stored.
- Recovery extends existing assigned-PM workflow POST with `recover_execution_timing` and `reason`, retaining source/version/idempotency. No new route or permission. Timing source tokens include configuration/evidence identity; the project is reloaded after recovery.
- Deadline DTO adds optional calculation disclosure (scheduled/awaiting-start/review, saved source/configuration/band/column/base/maximum, Design comparison). Pre-activation previews read raw approved round line items, preserving PMC/custom metadata. Active snapshots remain immutable. New stage revisions respect the saved row's maximum; existing plans remain history.
- Foundation owner: model/repository project mappings, create services, project serializer, pure/Mongo resolvers and tests. Timing owner: timing services/domain, PM coordinator/overview/contracts and tests. Consumer owner: vendor projection, Procurement defaults, finance/dashboard memory/Mongo and metric history. Primary: frontend, OpenAPI, integration, docs and verification.
- Dashboard aggregates and persisted headline observations require matching provenance semantics; consumer owner must preserve old metric observations and version changed definitions rather than rewrite history.

### Integrated review and visual verification

- Integrity reviewer completed a read-only review with no confirmed defect: nullable persistence/serialization, manual provenance, saved-row maximum, immutable recovery, transaction/source/CAS/replay protections, finance/dashboard parity and Procurement historical digest compatibility.
- Primary rendered focused suite: 7 files, 116 tests passed. Final independent verification reproduced 116 frontend and 120 backend focused tests; both TypeScript checks passed. Full suites/build results are recorded below when complete.
- Synthetic enterprise browser transport at 1440px and 390px verified saved deadline/calculation disclosure, duration awaiting execution start, and missing historical evidence. No horizontal overflow. Final browser console: zero errors; axe reported zero violations, with contrast checks incomplete where existing imagery/pseudo-elements prevent automated measurement. Recovery interactions have rendered tests and backend replica-set coverage; no live customer recovery was attempted.
- Visual artifacts moved outside the repository to `/tmp/lisno-configured-deadlines-visual-20261212/`. Local QA browser and temporary Vite server closed after inspection.
- No dependency changes, migration/backfill, live historical correction, seed execution, commit, push or deployment. Legacy unverified stored dates remain stored and require evidence-based review; no claim is made about who entered the screenshot project's old date.

### Acceptance trace

| Criteria | Implementation and evidence |
| --- | --- |
| AC1, AC8 | Creation services remove fixed offsets; nullable Project contracts/repository mappings and strict manual provenance. Admin creation and project-deadline unit/replica regressions. |
| AC2–AC4 | Shared existing Designer selector, Execution bases, saved configuration metadata, row-specific column-30 cap; execution-timing and project-execution-timing-read replica regressions. |
| AC5 | Existing PM workflow command extended for historical recovery; assignment, source/version, transaction and idempotency checks retained. Workflow/source replica regressions. |
| AC6 | Persistent deadline component, calculation disclosure, awaiting-start/review states, recovery form and PM list/detail integration. Rendered tests and desktop/mobile synthetic browser inspection. |
| AC7–AC8 | Shared pure/Mongo resolver applied to Procurement, vendor bounds, finance and dashboard. Legacy digest reconstruction isolated from operational defaults; headline metric definition version 2 preserves old observations. Consumer/finance/Procurement replica regressions. |
| AC9 | Independent integrated focused tests, both typechecks/builds and browser checks passed; full-suite attribution recorded separately. |

### Verification follow-up corrections

Full-suite execution exposed five stale test expectations, corrected without product changes or weakened assertions:

- `project-purchase-order-request.replica-set.test.ts`: expected delivery target now has explicit manual-entry provenance in its fixture.
- `vendor-execution.replica-set.test.ts`: changed-commitment conflict test records matching provenance with the changed date. Both whole replica suites pass: 57 tests.
- `full-journey.test.ts`: automatic approval handoff expects null commitment and `commitmentSource: none` audit data. Focused row 84 passes.
- `enterpriseTransport.test.tsx`: approved synthetic Studio project expects ₹8 lakh and explicitly checks awaiting-start duration 56/max64 with no deadline. Three related harness tests pass.

Both `npm run typecheck` and `npm run build` pass in backend/frontend. Frontend build retains its >500 kB chunk warning. Integrated focused backend: 10 files/120 tests; frontend: 7 files/116 tests. Frontend full `npm test -- --maxWorkers=2`: 27 failed/533 passed files; 214 failed/8,809 passed tests. 213 failed identifiers occurred in the prior full log; the one new fixture failure is corrected and separately verified above. The full suite was not rerun after these test-only corrections; no full-suite-green claim.


### Final verification record

Independent verification evidence

No source, test, config or dependency edits by verification runner. Writers completed before verification. Root subsequently corrected five stale test expectations found by broad suites; product sources unchanged.

## Commands and results

### backend-focused

Command: `vitest run --maxWorkers=2 tests/project-deadlines.test.ts tests/project-deadlines.replica-set.test.ts tests/project-deadline-consumers.replica-set.test.ts tests/project-execution-timing-read.replica-set.test.ts tests/execution-timing.test.ts tests/project-manager-workflow.test.ts tests/project-manager-workflow.replica-set.test.ts tests/project-manager-workflow-sources.replica-set.test.ts tests/project-manager-workspace.replica-set.test.ts tests/admin-projects.test.ts` (via npm script in respective workspace).

Result: exit 0; 10 files, 120 tests passed. Log: `/tmp/lisno-configured-final-backend-focused.log`.

### frontend-focused

Command: `vitest run --maxWorkers=2 src/features/execution/ExecutionProjectDeadline.test.tsx src/features/project-manager/PMExecutionTimingRecovery.test.tsx src/features/project-manager/ProjectManagerWorkspace.test.tsx src/features/project-manager/PMWorkflow.test.tsx src/features/workflow-timelines/WorkflowTimelinesPage.test.tsx src/features/admin/dashboard/DashboardHeadlineSparkline.test.tsx src/features/finance/FinancePages.test.tsx` (via npm script in respective workspace).

Result: exit 0; 7 files, 116 tests passed. Log: `/tmp/lisno-configured-final-frontend-focused.log`.

### backend-typecheck

Command: `tsc --noEmit` (via npm script in respective workspace).

Result: exit 0. Log: `/tmp/lisno-configured-final-backend-typecheck.log`.

### frontend-typecheck

Command: `tsc -b --pretty false` (via npm script in respective workspace).

Result: exit 0. Log: `/tmp/lisno-configured-final-frontend-typecheck.log`.

### backend-build

Command: `tsc && node scripts/copy-static-assets.mjs` (via npm script in respective workspace).

Result: exit 0. Log: `/tmp/lisno-configured-final-backend-build.log`.

### frontend-build

Command: `tsc -b && vite build` (via npm script in respective workspace).

Result: exit 0; Vite warns chunks >500 kB. Log: `/tmp/lisno-configured-final-frontend-build.log`.

### frontend-full

Command: `vitest run --maxWorkers=2` (via npm script in respective workspace).

Result: exit 1; 27 failed / 533 passed files; 214 failed / 8809 passed tests; 613.44s. Log: `/tmp/lisno-configured-final-frontend-full.log`.

### provenance-fixtures

Command: `vitest run --maxWorkers=1 --hookTimeout=60000 tests/project-purchase-order-request.replica-set.test.ts tests/vendor-execution.replica-set.test.ts` (via npm script in respective workspace).

Result: exit 0; 2 files, 57 tests passed. Log: `/tmp/lisno-configured-final-provenance-fixtures.log`.

### row84

Command: `vitest run --maxWorkers=1 --hookTimeout=60000 tests/full-journey.test.ts -t row 84 performs one CAS approval` (via npm script in respective workspace).

Result: exit 1; stale null deadline assertion. Log: `/tmp/lisno-configured-final-row84.log`.

### row84-rerun

Command: `vitest run --maxWorkers=1 --hookTimeout=60000 tests/full-journey.test.ts -t row 84 performs one CAS approval` (via npm script in respective workspace).

Result: exit 0; 1 passed, 12 filtered. Log: `/tmp/lisno-configured-final-row84-rerun.log`.

### enterprise-rerun

Command: `vitest run --maxWorkers=1 src/test/fixtures/enterpriseTransport.test.tsx -t Project Manager|project manager|working calendar` (via npm script in respective workspace).

Result: exit 0; 3 passed, 73 filtered. Log: `/tmp/lisno-configured-final-enterprise-rerun.log`.

## Broad-suite attribution

Frontend: 213 of 214 failed identifiers match prior `/tmp/lisno-four-stage-frontend-full.log`. One new PM synthetic fixture assertion expected approvedNetPaise 0; root corrected to 80000000 and added explicit awaiting-start duration/null-date/max64 assertions; relevant PM fixture tests pass. Other prior failures remain unresolved.

Backend full: `npm test -- --maxWorkers=2 --hookTimeout=60000` in backend, exit 1. 50 failed / 461 passed / 3 skipped files; 178 failed / 9415 passed / 24 skipped tests; 1 password-reset MongoNotConnectedError also present in prior run; 1409.16s. 174 of 178 failure identifiers match prior log. The fourth new backend failure was an exact-audit expectation in user-invitations P3 lacking new manual provenance fields. Root corrected it; the entire replica-set file passes (37 tests). All five newly identified stale expectations (four backend, one frontend) now pass focused rechecks. Full suites were not rerun after test-only corrections. Three new observed failures are stale date/provenance expectations: PO quote default and vendor deadline-token mutation now explicitly record manual provenance; both whole files pass (57 tests). Automatic handoff row84 now expects null commitment and null/none audit fields; targeted test passes.

## Other evidence and limitations

Root reports desktop1440/mobile390 synthetic-transport browser checks: saved/awaiting/review states, no horizontal overflow, no application errors or axe violations; image contrast includes incomplete checks. This runner did not independently reproduce browser checks.

No lint script exists. OCR unaffected, not run. No migration, seed, deployment, external mutation, dependency changes, live data inspection or live-backend end-to-end check. Builds generated ignored dist/build artifacts; tests may generate ignored caches. Logs/report stored only /tmp.

Backend HTTP/replica tests ran with elevated local listener permission; no test failures were hidden as sandbox failures. Broad suites include pre-existing timeout/MSW/jsdom canvas/Mongoose deprecation warnings; matching test name establishes prior occurrence, not proof of identical root cause.

## Final invitation audit rerun and hygiene

`cd backend && npm test -- --maxWorkers=1 --hookTimeout=60000 tests/user-invitations-mongo.replica-set.test.ts`: exit 0; 1 file,37 tests passed; `/tmp/lisno-configured-final-invitations-rerun.log`.

`git diff --check`: exit 0. `git status --short > /tmp/lisno-configured-final-status.txt`: exit 0; shared worktree remains dirty with authorized edits. Root subsequently moved the remaining root-level QA screenshot into `/tmp/lisno-configured-deadlines-visual-20261212/` and removed its empty runtime directory.

Total final focused/recheck evidence: backend 120+57+1+37=215 passed tests; frontend 116+3=119 passed tests. These aggregate separate commands, not one complete suite. Full-suite remaining prior-occurring failures are unresolved; this is not a whole-repository green result.
