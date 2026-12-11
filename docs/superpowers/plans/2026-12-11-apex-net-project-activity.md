# Apex net project activity: task plan

Status: cancelled by user after the package licensing clarification. Draft data changes removed; existing UI retained; no dependencies installed.

Specification: [Apex net project activity chart](../specs/2026-12-11-apex-net-project-activity-design.md).

## Dependency-ordered tasks

### 1. Capture baseline and confirm the Apex integration
Owner: primary. Before writers, capture dirty paths and relevant file diffs, including previous dashboard/card work. Inspect package compatibility and published package terms for the chosen ApexCharts/react-apexcharts releases. Pin compatible versions in frontend/package.json and its lockfile after execution approval; no other dependency changes. Confirm threshold-area behavior with the actual installed renderer, particularly nulls and smooth zero crossings. Keep the implementation limited to this overview panel and lazy-load its renderer.
Acceptance: approved scope, isolated package changes, React19 compatibility and a supported signed-area rendering approach.

### 2. Derive the net dataset and update export coverage
Owner: data slice; depends on task1 interface agreement.
Owned files: dashboardChartData.ts and its focused tests. Add a separate net-project-activity dataset using the existing projectActivityDataset calendar and availability semantics. Each net value equals created minus completed only when both source counts are available, safe nonnegative integers. Preserve zeros and missing operands; prevent unsafe arithmetic. Keep the original two-series dataset unchanged because cumulative completions and other charts depend on it.
Expose date/created/completed/net values for accessible tables and overview exports; retain existing source exports. Coordinate a clear helper interface with the renderer. Verify totals using unequal positive/negative examples, missing days, suppressed sources, zero and single observations. Do not alter other tabs' datasets.
Acceptance: spec criteria1,3,4; no duplication or change to backend-derived events.

### 3. Implement the Apex area panel
Owner: chart slice; depends on task1 and the agreed dataset interface, may run alongside task2.
Owned files: dedicated net-activity component/renderer and tests, plus component-local styles if required. Use lazy react-apexcharts, a recoverable loading/error boundary and the existing ChartFigure exact-value pattern. Match green/red threshold0 area, smooth shape, no heavy outline or persistent markers, clear zero baseline, integer axes and UTC dates. Avoid duplicate title/subtitle inside the plot.
Tooltip/table expose real counts and signed net values; color is supplementary. Preserve null gaps and handle all-positive, all-negative, all-zero, single-day, partial and empty cases. Verify no smoothing overshoot creates false sign regions; use an accurate rendering adjustment if Apex's default interpolation misrepresents the data. Respect reduced motion and unmount cleanup. Keep exact values usable when the renderer fails to load.
Acceptance: spec criteria1–3,5.

### 4. Integrate the overview and reports
Owner: primary; depends on tasks2–3.
Owned files: DashboardOverview.tsx, SuperAdminDashboardPage.tsx if needed, related integration tests and shared stylesheet only when necessary. Replace only the overview activity panel with the new component. Preserve original projectActivityDataset for cumulative completions and other consumers. Ensure reporting period/refresh update the net graph and comparison toggle does not alter it. Confirm exported overview data includes the displayed net values alongside original created/completed values. Preserve all unrelated work.
Acceptance: spec criterion4 and scope invariants.

### 5. Review and verify
Owner: independent reviewer then verifier in Mode A; primary sequentially in Mode B. Depends on completed integration.
- Review missing-data propagation, signed arithmetic, UTC boundaries, interpolation/threshold fidelity, lazy-load isolation, cleanup and export reconciliation.
- Run focused dataset, chart, overview, page and export tests; frontend npm run typecheck and npm run build; git diff --check and git status --short. Inspect lockfile diff and build chunk output.
- Render the actual AppShell at2240/1366/1024/390px with synthetic positive-only, negative-only, alternating signs, exact zero crossings, all-zero, single-day and null-gap datasets. Confirm green/red boundaries, no bridged gaps or false sign regions, readable axes/tooltips, keyboard Show values and no overflow. Check period change, refresh, comparison and export.
- Save temporary visual evidence under /tmp and stop QA resources. Report exact results, bundle impact and any limitations. No deployment, commits, backend/data migration or production actions.
Acceptance: all six spec criteria.

## Ownership and parallelism
Keep one parent task in progress: Apex net activity. In Mode A, data and isolated renderer slices may run concurrently only after interface agreement; package/lockfile edits, overview integration and shared styles stay with primary. QA can prepare an isolated synthetic harness while writers work, but final checks run after integration. No overlapping writers. Mode B follows the same sequence inline.

## Rollback and constraints
The existing ECharts activity dataset remains intact. Reverting the new component/integration and isolated dependencies restores the prior panel without changing records or formulas. Do not alter existing chart consumers to work around Apex-specific behavior. If package compatibility/terms or renderer behavior cannot satisfy the approved requirements, report concrete evidence before choosing a materially different library or metric.

## Execution evidence
- Initial dirty paths and full patch captured in `/tmp/lisno-apex-baseline/`.
- Registry compatibility check: `apexcharts` 8.10.0; `react-apexcharts` 2.2.1 accepts React >=16.8.0 and Apex >=5.10.1. Neither reports an MIT license; both reference their LICENSE.md.
- Official https://apexcharts.com/license/ requires Community eligibility or a suitable paid license. User clarification requested before installation; no package or lockfile changes made.
- Data helper work is isolated from current UI/export dispatch until renderer integration.
