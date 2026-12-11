# Admin dashboard reference implementation plan

Specification: [Approved design](../specs/2026-12-11-admin-dashboard-reference-design.md)

## Status and boundaries
Specification and plan approved. Mode A selected. Implementation and verification completed. Baseline captured in `/tmp/lisno-dashboard-reference-baseline/`; only the approved specification and plan were untracked at implementation start.

One parent task: implement and verify the approved Admin dashboard reference redesign. Frontend only; no API, financial, authorization or persistence changes. Preserve other dashboard tabs and lower operational sections.

## Dependency-ordered tasks

### 1. Capture baseline and settle integration interfaces
Owner: primary agent. Dependencies: plan approval and execution-mode selection.
- Capture current dirty paths and per-target diffs before assigning writers; reconcile any intervening work.
- Inspect DashboardOverview, SuperAdminDashboardPage, DashboardMetricStrip, DashboardDataChart, chart datasets, shared ChartFigure and shell CSS together.
- Capture current rendered dashboard in the actual Super Admin shell, using safe local fixtures if live authentication is unavailable.
- Define overview-specific chart presentation options and component props so other module charts retain their current defaults. Keep status/metric IDs and navigation targets stable.
- Set the overview composition to five cards and two three-panel rows, with operational sections below. Do not add an inert aggregation control.
Acceptance: spec AC1–5 integration boundaries identified; no data-source substitutions.

### 2. Implement chart datasets and reference chart components
Owner: chart implementation slice. Depends on task 1.
Owned paths: new overview-specific reference chart/data files and their tests in `frontend/src/features/admin/dashboard/`. If existing shared dataset/chart files need edits, the primary agent assigns those paths exclusively before editing; no overlapping writers.
- Reuse existing chart runtime and accessible value-table infrastructure.
- Implement compact activity line/area, current-stage donut and vertical grouped comparison bars through overview-specific presentation options/components.
- Add cumulative selected-period completion counts, stage-distribution bar and comparison-derived insights.
- Preserve unavailable/suppressed history, reconcile stage totals, and handle zero denominators and comparison-off states explicitly.
- Cover unequal values, zero events, missing/partial data and unavailable comparison history in focused tests. Avoid invented historical status changes or decorative sparklines.
Acceptance: AC2–4; exact values and semantics are preserved.

### 3. Implement page composition and scoped styling
Owner: layout implementation slice. Depends on task 1; may run in parallel with task 2 after interfaces are settled.
Owned paths: `SuperAdminDashboardPage.tsx`, `DashboardOverview.tsx`, overview-specific stylesheet, and layout tests. Primary agent owns integration into existing shared CSS/imports and any shared metric renderer changes unless explicitly reassigned.
- Compact approvals banner and combine reporting metadata/controls into a responsive toolbar.
- Render five current-portfolio metrics with existing icon primitives and Lisno typography/colors.
- Arrange the six approved overview panels in reference order and preserve lower finance/workforce/heatmap/priority/action/payment sections.
- Keep export, approval actions, refresh, reporting period, comparison toggle and detail navigation functional.
- Scope style overrides to the Super Admin overview and account for actual shell selector specificity. Preserve keyboard focus and avoid page-level overflow.
- Use five metric columns and three chart columns where content fits, then two/one-column responsive layouts.
Acceptance: AC1, AC5–6; other roles and tabs remain unaffected.

### 4. Integrate and verify user-facing behavior
Owner: primary agent. Depends on tasks 2 and 3.
- Review all changes against the approved spec and resolve integration issues.
- Add/update focused page and chart interaction tests for the five metrics, panel ordering, valid cumulative totals, comparison toggling, preserved detail targets and lower operational content.
- Exercise populated/empty approvals and loading, error, unavailable and zero-value states.
- Verify report/export compatibility; do not silently remove available metrics from exports or alter financial calculations.
Acceptance: AC1–5 covered by meaningful regressions.

### 5. Independent review and final verification
Owner: primary agent in Mode B; integrity reviewer followed by verification runner in Mode A. Depends on all writers completing task 4.
- Review for fabricated values, misleading labels, suppression bypasses, cross-tab styling regressions and permission/navigation changes.
- Run focused frontend tests for changed datasets/charts/page and existing related regressions.
- Run `cd frontend && npm run typecheck` and `cd frontend && npm run build`.
- Run rendered checks at 2240, 1366, 1024 and 390 pixels inside the actual shell. Inspect screenshots against image 1; check legends, labels, compact heights, overflow, keyboard focus and reporting/drilldown interactions.
- Run `git diff --check` and inspect final `git status --short`.
- Report exact results, unrun checks and limitations. Temporary screenshots/logs stay outside tracked product sources. No lint claim, commit, push, deployment or production mutation.
Acceptance: AC6–7 plus final reconciliation of AC1–5.

## Parallelism and ownership
Only tasks 2 and 3 can run concurrently, after task 1 establishes exclusive file ownership and component contracts. They must not edit each other's files or revert unrelated changes. Integration, integrity review and final verification are sequential. Mode B performs all tasks inline. Mode A uses native agents only for the independent slices and proportionate review/verification.

## Rollback and dependencies
No new package or migration is expected. Rollback is limited to the task's scoped frontend changes; preserve baseline edits and do not reset the worktree. Any requirement for backend history or a new KPI definition is outside this plan and must return to specification review rather than being improvised.

## Implementation and verification record
- Implemented five project metrics, compact approvals/reporting controls, six reference overview panels and preserved supporting sections. Scoped presentation options keep other chart consumers unchanged.
- Added cumulative completion history and stage/insight components. Reports retain finance values and include current status counts and cumulative history.
- Integrity review found a stage-label contrast defect when zero stages were omitted; corrected foreground colors using stable stage IDs rather than rendered position.
- Final focused regression command: `cd frontend && npm test -- src/features/admin/dashboard/SuperAdminDashboardPage.test.tsx src/features/admin/dashboard/dashboardViewModel.test.ts src/features/admin/dashboard/dashboardChartData.test.ts src/features/admin/dashboard/DashboardReferenceCharts.test.tsx src/features/admin/dashboard/ExecutiveDashboardCharts.test.ts` — 115 tests passed across five files.
- `npm run typecheck`, `npm run build` (frontend) and `git diff --check` passed. Build retains large-chunk warnings. Logs: `/tmp/lisno-dashboard-reference-final-{tests,typecheck,build}.log`.
- Rendered synthetic-data QA passed in the real AppShell at 2240/1366/1024/390 pixels with no page overflow. Six states checked: zero portfolio, partial data, previous unavailable, legacy response, loading and error. Comparison toggle, seven-day selection, refresh announcement, active-stage drilldown, exact-value tables, CSV export and keyboard Space toggle passed. Screenshots/logs are temporary under `/tmp/lisno-dashboard-reference-qa/`. Supplied current screenshots served as baseline because writers started before a genuine before capture. Live backend data was not used; zero-portfolio fixture retains historical events.
- No new dependencies, backend changes, migrations, production writes, commits or deployment. Full frontend/backend suites not run; focused tests cover the changed frontend behavior. No repository lint script.

## Chart visual correction plan

Status: revised specification and task plan approved; Mode A selected. Chart visual correction implemented and verified. Previous verification records above describe the earlier version. Baseline dirty paths and patch captured in `/tmp/lisno-chart-correction-baseline/`.

Source: the approved **Visual correction: chart colors and patterns** section in the linked specification.

### 1. Capture current baseline and establish palette ownership
Owner: primary agent. After execution-mode selection, capture dirty paths, relevant diffs and rendered baseline at matching viewport dimensions. Preserve all existing dashboard work.
- Define overview-only named colors: created/current/planning blue, completed-activity/active purple, previous-period light blue, on-hold amber, completed-stage green and cumulative orange.
- Establish one stable series/stage mapping used by chart options and DOM legends; do not rely on filtered array position or change shared application theme colors.
- Agree component interfaces and exclusive paths before assigning parallel work.
Acceptance: palette scope and data invariants from the revised spec are explicit; other tabs and supporting charts keep their existing appearance.

### 2. Implement chart options and chart-specific regression tests
Owner: chart slice. Depends on task 1.
Owned areas: `DashboardDataChart.tsx`, a small overview palette helper if needed, and focused chart-option tests. No page/style edits by this slice.
- Add reference blue/purple solid activity lines, bounded smoothing, outlined markers and subtle area fades; preserve null gaps and exact tooltips.
- Apply stable stage colors and readable interior donut percentage labels without distorting values or slice angles.
- Style grouped bars blue/light-blue, add consistent value labels and axis headroom, and retain readable category wrapping.
- Style cumulative counts orange with an area fade and valid-final-value callout. Never display a callout for an unknown final observation.
- Keep changes opt-in for overview presentation; existing callers retain defaults.
- Test option semantics, series/legend color mapping, zeros, missing final observations, incomplete totals and default presentation isolation.
Acceptance: specified colors, patterns and labels reflect real data without changing calculations.

### 3. Implement chart composition and legend styling
Owner: presentation slice. Depends on task 1; may run alongside task 2 after interfaces are agreed.
Owned areas: `DashboardReferenceCharts.tsx`, `dashboard-reference-overview.css`, and presentation-specific tests. Primary owns any required `DashboardOverview.tsx` integration.
- Reuse the shared overview palette for stage bar segments and legends using stable IDs.
- Place the activity legend below its plot and comparison swatches at the upper right.
- Add lightweight local SVG heading icons and compact heading/plot spacing. Adjust bar/plot proportions to the reference at matching widths.
- Make drilldown/value controls visually quieter while preserving visible, labelled keyboard access; do not hide essential controls behind pointer-only interactions.
- Preserve contrast on all stage labels, responsive reflow and lower operational sections.
Acceptance: compact reference composition and consistent legends; no unrelated styling regression.

### 4. Integrate, compare and correct
Owner: primary agent. Depends on tasks 2 and 3.
- Inspect the complete diff and reconcile palette/component interfaces.
- Compare rendered screenshots against the reference in the real Super Admin shell at matching desktop dimensions, plus 1366, 1024 and 390 pixels.
- Verify all five chart types, stage-only cases, comparison off, zero values, partial data and unknown cumulative tails.
- Exercise accessible exact-value controls, chart drilldowns, reporting selection and refresh; retain exports and existing lower sections.
Acceptance: every visual correction in the revised spec is represented, with actual-data differences explicitly distinguished from styling differences.

### 5. Review and final checks
Owner: primary in Mode B; independent integrity reviewer then verification runner in Mode A. Depends on all writers finishing task 4.
- Review for chart misrepresentation, null-gap bridging, false final callouts, inconsistent colors and cross-tab changes.
- Run focused reference/options/dataset/page tests, `cd frontend && npm run typecheck`, `cd frontend && npm run build`, and `git diff --check`.
- Complete rendered interaction/contrast checks and save temporary artifacts outside tracked product sources.
- Report exact checks, remaining limitations and affected files. No deployment, dependency installation, migrations, commits or production changes are planned.

### Execution and parallelism
Keep one parent task in progress: chart visual correction. Only chart-options and presentation slices may run concurrently, with exclusive ownership established first. Primary owns shared integration decisions and working documents. Review and final verification occur sequentially after integration. Mode B executes the same tasks inline. Do not reuse earlier verification results as proof that the corrected version passes.


### Chart correction final verification
- Implemented overview-only reference colors, smooth activity lines with outlined markers and area fills, stable stage colors and percentages, vertical comparison bars, and an orange cumulative count callout. Shared application controls and supporting chart presentation remain unchanged.
- Final narrow-layout corrections preserve all line symbols, inset donut labels, and hide segment text below 36px while retaining exact values in legends/tables.
- Independent integrity review found no confirmed data or functional defects. Final rendered review passed at 2240, 1366, 1024 and 390px, with no page overflow. Comparison toggling, active-project drilldown, complete cumulative callout and missing-tail suppression passed. Synthetic AppShell data only; live backend data was not exercised. Temporary screenshots: `/tmp/lisno-chart-color-qa/overview-{2240,1366,1024,390}.png` and `missing-tail-chart.png`. QA server/browser stopped.
- Final focused regression run passed 135 tests across eight files: SuperAdminDashboardPage, dashboardViewModel, dashboardChartData, DashboardReferenceCharts, ExecutiveDashboardCharts, dashboardOverviewOptions, DashboardReferencePresentation and shared charts tests.
- Frontend `npm run typecheck`, `npm run build` and root `git diff --check` passed. Build retains the large-chunk warning (main JS 4.41 MB). Logs: `/tmp/lisno-chart-correction-final-{tests,typecheck,build,diff-check,status}.log`; ignored build output: `frontend/dist/`.
- Full frontend suite not run. No backend or financial logic changes, dependencies, migrations, production writes, commits or deployment. No lint script exists.
