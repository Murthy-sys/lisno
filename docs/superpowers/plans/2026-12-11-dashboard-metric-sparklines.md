# Real-data dashboard metric sparklines: implementation plan

Status: specification and task plan approved; Mode A selected. Implemented and focused verification complete.

Specification: [Real-data dashboard summary sparklines](../specs/2026-12-11-dashboard-metric-sparklines-design.md).

## Ownership and sequence
Keep one parent task in progress: real-data headline sparklines. Primary owns contract decisions, shared integration files, documentation and final reconciliation. Capture dirty paths and target diffs before any writers; preserve the existing dashboard redesign.

### 1. Establish historical coverage and freeze the contract
Owner: primary; read-only backend audit may be delegated only after Mode A selection.
- Trace all five canonical metrics through `backend/src/repositories/super-admin-dashboard.ts`, its memory equivalent, dashboard domain/service and data-quality suppression.
- Inventory project creation, status/completion and deadline mutation audit records. Establish which intervals can be proven complete. Do not infer history from current state, mutable dates or the absence of an audit record alone.
- Specify additive headline-history types in `backend/src/contracts/super-admin-dashboard.ts` and frontend API types: stable metric IDs, definition version, timestamped nullable counts, source, coverage reason and selected/previous window boundaries.
- Define daily display samples from actual stored observation timestamps, with deterministic last observation per UTC day and a labelled partial current day. Missing days stay null. Current live counts remain independent of historical sample freshness.
- Historical reconstruction is allowed only for proven complete intervals; document unsupported intervals explicitly. No persisted backfill is performed.
Acceptance: spec criteria1–3; an agreed evidence/coverage matrix prevents frontend guesses.

### 2. Add canonical observations and collection lifecycle
Owner: backend slice; depends on task1.
Owned areas: backend history contract/domain/repository/model/service/scheduler, focused backend tests. Primary reserves shared server/bootstrap integration until interfaces are settled.
- Factor or reuse a bounded canonical five-count read; avoid calculating unrelated finance/workforce data for each observation. Apply the same source/suppression rules as headline counts.
- Add observation persistence with actual observed timestamp, UTC collection slot, definition version and nullable metric counts/quality. Unique slot/version identity and atomic insert make retries/multiple processes idempotent without overwriting accepted observations.
- Collect once on service startup and then hourly using injectable clock/timer dependencies. Follow `server.ts` scheduler startup, non-overlap and awaited shutdown conventions; include development startup wiring where appropriate. Do not backdate delayed runs or synthesize missed slots.
- Ensure consistent Mongo observation reads; if transactions are used, preserve replica-set requirements and test them. Memory implementation must follow equivalent semantics.
- Integrate bounded history reads into the existing authorized overview service; GET remains read-only. Where evidence permits reconstruction, use audited historical state and reconcile with canonical observations; otherwise return coverage gaps.
- Keep scheduler failures observable through existing safe logging and history freshness, without bringing down the application or exposing project details.
Acceptance: spec criteria2–5; concurrent collection, partial failures, shutdown and gaps covered.

### 3. Implement five summary-card sparklines
Owner: frontend slice; depends on task1 contract, may run alongside task2 after contract freeze.
Owned areas: dashboard API types, dedicated history view-model/sparkline component, `DashboardOverview.tsx`, scoped dashboard CSS and focused tests. Do not edit backend or unrelated chart implementations.
- Use blue/green/purple/amber/pink-red per-card colors from the reference; retain current compact typography and Lisno controls.
- Render actual timestamp/count sequences with restrained area fills and gap-preserving geometry. Constant zero is a flat line; one sample is a point. No random curves or rescaling count values to imitate the example.
- Provide readable date/count access by keyboard and assistive technology without nesting an interactive chart control inside the existing card link. Keep drilldown accessible and stable.
- Show concise coverage/history-building context when required. Compute comparison only for matching, valid endpoints with sufficient coverage; zero denominator and comparison-off have explicit behavior.
- Handle loading, error, legacy API response and metric-level unavailability. Do not introduce independent per-card network requests.
Acceptance: spec criteria1,2,5,6; cards reflect real data and all existing interactions remain usable.

### 4. Integrate and review
Owner: primary; depends on tasks2–3.
- Integrate scheduler lifecycle and additive contract across runtime entry points. Verify registry/OpenAPI response descriptions where applicable, with no new public mutation endpoint or permission changes.
- Check snapshot-to-headline reconciliation with at least two unequal projects and distinct transitions/deadlines. Confirm data-quality failures never become zero and historical gaps cannot produce a misleading delta.
- Review performance bounds for maximum supported reporting period and previous window. Ensure no unbounded audit replay on overview requests.
- In Mode A, run independent integrity review after writers finish; in Mode B perform the same review inline. Resolve findings before final verification.
Acceptance: spec criteria3–5 and all invariants.

### 5. Verify the integrated result
Owner: verification runner in Mode A; primary in Mode B. Depends on task4.
- Backend focused suites: `super-admin-dashboard.test.ts`, `super-admin-dashboard-domain.test.ts`, relevant new history/scheduler tests and `super-admin-dashboard-mongo.replica-set.test.ts` for new Mongo persistence/concurrency behavior. Cover status changes, completion, revised deadlines, incomplete history, races, gaps, clock boundaries and shutdown.
- Frontend focused suites: dashboard page/view-model/history/sparkline tests plus existing overview/reference chart regressions. Cover zeros, single sample, gaps, partial data, missing previous period, comparison off and older responses.
- Run backend/frontend `npm run typecheck` and `npm run build`; root `git diff --check` and `git status --short`. No lint claim because no lint script exists.
- Render actual AppShell at 2240,1366,1024 and390px with synthetic complete/incomplete histories. Inspect graph proportions, tooltips/exact values, no overflow, keyboard access, focus, drilldown and reporting controls. Store temporary evidence under `/tmp` and stop QA resources.
- Final handoff states exact checks, supported historical coverage and any collection-start limitation. No live migration/backfill, production mutation, commits or deployment.
Acceptance: spec criteria1–7.

## Parallel execution boundaries
After task1 freezes types, backend task2 and frontend task3 can run independently in Mode A. Primary owns shared bootstrap wiring and contract reconciliation; no overlapping writers. Review and final verification follow integrated writes. In Mode B all tasks run inline in the same dependency order. Do not start agents or product edits before the execution-mode gate.

## Operational and rollback notes
Observation collection is new application behavior, not an instruction to run it against production during development. Test with isolated fixtures/databases. Additive history fields and isolated observation storage permit reverting the UI/collector without modifying project or financial data. Do not delete stored observations on rollback. Any deployment/index rollout requirements are reported, not executed here.


## Confirmed implementation contract and coverage
- Canonical counts use the current Project population: total, status completed/active/on_hold, and status not completed with plannedEndAt before observedAt for live overdue. No finance-derived values.
- Existing records do not prove a complete population-wide status/deadline history. No retrospective samples will be manufactured or backfilled; hourly observations establish prospective coverage.
- Additive optional `headlineHistory` contains definitionVersion1, hourly cadence, existing UTC comparison window, and daily current/previous points. Each point carries date, actual observedAt or null, partialDay, observation/unavailable source, five nullable counts and coverage reason. Latest actual observation per day wins; missing days remain gaps.
- Primary owns app/server startup and shutdown integration; backend writer owns canonical reader, history persistence/API and scheduler; frontend writer owns cards, history rendering and focused tests. Browser QA owns temporary harness only.
- Pre-edit worktree evidence saved under `/tmp/lisno-sparkline-baseline/`. Existing dashboard reference edits are preserved.


## Implementation and review evidence
- Added shared canonical five-count helpers, a Mongo observation model with version/hour identity, memory observations, snapshot aggregate collection and additive overview history. GET performs no writes. Collection occurs immediately at backend startup and at hourly boundaries; shutdown awaits active collection. Development uses the same server bootstrap.
- Historical records do not prove full status/deadline provenance; no historical reconstruction/backfill was performed. Before collection begins the UI displays history-building, then actual points/lines as days accumulate.
- Five compact reference-color sparklines preserve gaps and zeros and provide sibling keyboard-accessible UTC history tables. Previous-period changes require aligned coverage. Existing card navigation remains intact.
- Independent integrity review found no confirmed defect. Its timer/reconciliation coverage gaps were addressed with real fake-timer recurring collection tests and direct Mongo overview comparisons before/after transitions; the updated history suites passed7/7.
- Rendered synthetic AppShell QA passed2240/1366/1024/390 widths, all five graphs, missing/legacy/single/flat/zero/gap states, exact UTC values, keyboard History disclosure, comparison toggle, drilldown and CSV export. No overflow or runtime errors; harness favicon404 only. Evidence `/tmp/lisno-sparkline-qa/`; QA resources stopped.
- Existing startup test lacked mocks for seven already registered material models; reproduced its timeout using the original test, then aligned mocks/expected order. All31 startup tests now pass.
- Broader existing Mongo dashboard suite has a finance-baseline failure (45passed/1failed at line497). Reproduced identical failure using the original HEAD dashboard repository implementation in an isolated temporary module; log `/tmp/lisno-sparkline-finance-baseline.log`. Temporary baseline sources removed. No financial formulas modified.
- Final integrated verification: backend57/57 tests across5 files (history, history replica-set, dashboard routes/domain and server); frontend153/153 across9 files (sparkline, overview, page, reference charts, view model, chart data/options/presentation and shared charts). Both workspace typechecks and builds passed; root diff-check passed. Frontend retains existing large-chunk warning (main JS4.42MB).
- Exact final commands/results are recorded in `/tmp/lisno-sparkline-final-{backend-tests,frontend-tests,backend-typecheck,frontend-typecheck,backend-build,frontend-build,diff-check,status}.log`. Ignored outputs: backend/dist, frontend/dist and TypeScript caches. Repository-wide suites not run; known broader finance regression remains separately documented above.
- No dependencies, commits, deployment, seed, migration or live backfill performed. No lint script exists.
