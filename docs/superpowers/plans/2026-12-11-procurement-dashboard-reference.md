# Procurement dashboard reference redesign: task plan

Status: complete. Approved Mode A implementation, integrity review and integrated verification finished.

Specification: [Procurement dashboard reference redesign](../specs/2026-12-11-procurement-dashboard-reference-design.md).

## 1. Baseline and contract agreement
Owner: primary. Capture dirty paths and per-target diffs before writers. Inspect procurement role landing, dashboard contract/service, ECharts runtime and KPI markup. Freeze stable stage keys and summary/distribution shape using existing server status decisions; keep display labels separate. Define explicit project-stage Purchase orders semantics, unique upstream union, completed-project distinction, other/needs-review buckets and exact authorized population. Record chart props, export columns, and source-review states before parallel implementation. Preserve current 28-day Asia/Kolkata boundaries and independent KPI month selection.
Acceptance: spec criteria 2, 3, 6. No workflow, payment or access rule changes.

## 2. Authoritative dashboard projections
Owner: backend slice. Own `backend/src/contracts/procurement-dashboard.ts`, `backend/src/services/procurement-dashboard.service.ts`, related focused backend tests and `shared/procurement/dashboard.ts` exports if needed. Add stable stage keys and current summary/distribution using the existing classification path. Every project belongs to one distribution bucket, counts reconcile, and unknown sources remain explicit. Preserve scoped project list, weekly distinct IDs, pipeline membership and canOpen. Coordinate any route inventory/schema update with primary only if response shape requires it; do not change endpoint operations or query semantics.
Verification: extend `backend/tests/procurement-dashboard.replica-set.test.ts` for unequal categories, duplicate activity, prepared-only and assigned overlaps, completed versus procurement complete, source conflicts, timezone edges, two asymmetric actors and empty data. No migrations or writes outside isolated test databases.
Acceptance: criteria 2, 3, 6.

## 3. Reference chart components
Owner: frontend charts slice. Own new procurement chart components/options, their tests and chart-local styles; do not edit dashboard page/router/shared KPI. Reuse existing ECharts runtime.
- Stage donut: center total, adjacent counts/percentage legend, reference stage color roles, explicit extra stages and reconciliation.
- Weekly handled curve: smooth shape-preserving green line/area, measured markers, dark-green numeric callouts, four exact date ranges and integer axis. No columns, overshoot or fabricated values.
- Upcoming horizontal bars: named stages/icons, values at ends, integer axis and light grid. True zero has no fake bar. No numbered-axis substitute.
Keep exact values and authorized project drill-down available through compact keyboard-operable controls; preserve no-data/error and reduced-motion behavior. Use agreed typed props so chart work can proceed against fixtures while backend projection is implemented.
Verification: option and rendered interaction tests covering nonuniform values, zero, empty, extra/review stages, long names, tooltip values, keyboard data access and drill-down.
Acceptance: criteria 1–4, 6.

## 4. Page composition, controls and export
Owner: primary/integration slice. Own `ProcurementProjectsDashboard.tsx`, its tests, `procurementProjectsDashboard.css`, procurement-specific role landing changes in `frontend/src/app/router.tsx` and router tests. Own any optional scoped presentation prop in shared `KpiPanel.tsx`/`KpiScore` and related regression tests. Do not globally restyle shared components.
Integrate compact header, fixed Last 28 days indicator, five summary cards, approximately 64/36 table/donut row, equal lower chart row and compact performance footer. Implement search, stable-key stage filter, name sorting, count feedback and View actions honoring canOpen. Separate ID column; preserve missing values and source-review visibility; fix sticky-header clipping. Keep table overflow contained.
Add scoped export helper/tests: downloaded report contains loaded snapshot summary/distribution, week/pipeline counts and filtered project rows with server timestamp/timezone/filter context. Prevent spreadsheet formula injection and revoke object URLs. No external publication.
Preserve authorized query keys, stale/error/retry behavior, existing KPI computation and independent month controls. Other role landing and Super Admin procurement/vendor overview stay unchanged.
Acceptance: criteria 1–4, 6.

## 5. Integration and integrity review
Owner: primary, then independent integrity reviewer in Mode A. Wait for all writers, inspect complete diff and reconcile contract/fixture changes. Review bucket partition, stable IDs, stage versus order semantics, scope isolation, export values, privacy/authorization, accurate zeros, smoothing, missing states and cross-role regressions. Resolve findings before final verification. Primary owns all shared-file reconciliation; agents must not overwrite one another.
Acceptance: criteria 2, 3, 6.

## 6. Verification and visual matching
Owner: verification runner after review in Mode A; primary performs equivalent checks in Mode B.
- Focused backend procurement dashboard replica-set tests; backend typecheck/build for changed contract/service.
- Focused frontend procurement dashboard, chart, export, router and KPI regression tests; frontend typecheck/build.
- Render actual role shell with isolated synthetic API fixtures at 2240, 1366, 1024 and 390px. Inspect screenshots against reference graph types, colors, labels, callouts, donut center/legend, proportions and compact density. Do not accept substitute chart types.
- Exercise search/filter/sort/View, chart drill-down/Show values, export contents, KPI month/breakdown, keyboard focus, long content, zero/empty, source review, loading/error/stale and denied states. Confirm no page overflow, clipped table rows or console errors. Check another role's KPI unchanged.
- Run `git diff --check` and inspect `git status --short`. No repository lint script; do not claim lint passed. Report exact checks and any failures/unrun checks.
- Temporary browser evidence/logs under `/tmp`; stop QA servers and retain no runtime artifacts as product files. No commits, deployments, seeds or production actions.
Acceptance: all six specification criteria.

## Dependency order and parallel ownership
One parent task: Procurement reference dashboard. Task 1 precedes all writers. Tasks 2 and 3 can run independently after contract/props are agreed; primary may implement bounded page/export work concurrently in task 4 against those types. Shared contracts stay with backend owner, router/KPI/shared integration stay with primary. Task 5 follows all writes; task 6 follows resolved review. In Mode A use native subagents for backend/charts and sequential integrity-review/verification roles. In Mode B complete the same order inline.

## Rollback and limitations
Changes are additive read-only response projections and scoped frontend presentation. No persistent data rollback is needed. Reverting only this task's files/deltas restores the existing dashboard. Keep current reference-stage labels where accurate, but never copy mock counts, unsupported previous-period deltas or invented historical snapshots. No new chart dependency is planned.

## Verification evidence
- Independent integrity review: no blocking findings; stable stage/source mapping, authorized population, CSV safety and chart interpolation reviewed.
- Frontend procurement page/charts/export plus shared KPI regression tests: 27 passed.
- Backend procurement replica-set tests: 5 passed; focused OpenAPI/schema assertion: 1 passed.
- Frontend and backend typecheck/build passed; git diff --check passed. Existing frontend large-bundle warning remains; no dependencies changed.
- Full router suite: 147 passed, 8 failed. Full API-docs suite: 83 passed, 6 failed. An isolated committed-HEAD baseline reproduced the same failure names/counts; these unrelated failures were not changed.
- Browser screenshots at 2240/1366/1024/390 under `/tmp/lisno-procurement-reference/visual/`; actual AppShell with synthetic authorized fixtures, no live API calls. Parent inspected final 1366 screenshot. Shared vendor table overrides were isolated to restore compact rows and one-line headers.
- Browser controls verified: search/filter/sort, authorized View/drilldown, keyboard Show values, CSV filtered rows versus snapshot totals, KPI previous month and breakdown. No page overflow or application exceptions reported.
- No deployment, commits, new packages, migrations, backfills or production mutations. Local test/build/visual artifacts remain ignored or in `/tmp`.
- Final browser state checks passed for populated, empty, denied, source-review, loading and error. Browser closed; temporary QA server shutdown requested.
