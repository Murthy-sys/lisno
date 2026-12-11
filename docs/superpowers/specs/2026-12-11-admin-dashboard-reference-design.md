# Admin dashboard reference redesign

## Goal
Match the first supplied dashboard image's composition, density, hierarchy and chart presentation on `/admin/dashboard`, using Lisno theme colors and actual application data. The remaining supplied images document the current UI.

## Current evidence
- Worktree was clean at discovery on 11 December 2026.
- `DashboardOverview.tsx` renders two headline metrics, activity/status/comparison charts, followed by finance, workforce, heatmap, priority projects and operational actions.
- `SuperAdminDashboardPage.tsx` owns reporting controls, queries, approvals and navigation.
- `superAdminDashboardApi.ts` exposes current project totals by status, daily trends, optional period comparisons and data-quality states. It does not expose historical portfolio completion percentages or historical active/on-hold snapshots.
- Existing chart components and shared shell styles must be considered together; isolated styling is insufficient to verify the supplied current UI.

## Scope and proposed UI
1. Compact approval banner with established icon treatment; preserve populated approval actions and empty state.
2. One responsive reporting toolbar containing role, updated/observed timestamps, period selection, comparison checkbox and refresh. Preserve export access.
3. Five equally ranked metrics: Total projects, Projects completed, Projects active, Projects on hold, Live overdue projects. These are current portfolio counts, clearly distinguished from period activity.
4. First desktop chart row: project activity line/area chart, current-stage donut with count/share legend, and vertical grouped current/previous activity bars.
5. Second desktop chart row: cumulative completed-project activity, horizontal stage-distribution percentage bar, and key insights derived from available comparison metrics and live overdue counts.
6. Preserve finance, workforce, heatmap, priority projects, payment and operational actions below the reference overview, with consistent compact styling. Do not remove existing access paths.
7. Keep Lisno typography and green brand controls. Apply the reference's panel grouping, icon placement, chart proportions and spacing, without introducing a new icon dependency, excessive shadows or decorative animations.

## Data semantics and explicit reference exceptions
- Reference numbers, sparkline shapes and percentage changes are examples, never fixtures for production.
- The cumulative chart is labelled **Cumulative projects completed in selected period**, with a count axis calculated by summing valid daily completion events from the selected window. It is not a historical portfolio percentage and does not display the sample's 68%.
- Current status cards cannot show historical deltas or sparklines unless matching historical series exist. Available event sparklines must explicitly describe their event/window; otherwise omit them.
- Insights compare matching current and previous event metrics. A zero previous denominator displays an accurate textual change instead of infinity. Turning comparison off removes comparison claims.
- Stage percentages use current stage counts and their reconciled total. Preserve existing unavailable/suppression behavior; never convert missing data into zero.
- Retain UTC reporting-day semantics and explicit timezone labels. No change to date aggregation or financial calculations.

## Invariants / non-goals
No backend contract, persistence, authorization, KPI/risk definition, finance logic or workflow mutation changes. No new dependencies expected. Other dashboard module tabs and other role dashboards retain their behavior. Approved records, query invalidation, permission-aware links and export functionality remain intact.

## Interaction and responsive requirements
- Use the existing charts and accessible value tables; retain keyboard equivalents for chart drilldowns.
- Reporting controls, refresh, export and detail navigation remain operable with pending/error feedback.
- Desktop uses five metrics and two three-column overview rows; narrower layouts reflow to two then one column without clipped labels or page-level horizontal overflow.
- Compact chart heights replace the current unusually tall panels. Keep visible keyboard focus, readable legends and meaningful loading/empty/error states.
- Any daily/weekly selector must aggregate actual buckets consistently; do not add an inert selector just to imitate the screenshot.

## Risks and mitigation
Shared shell CSS may override local styles: validate inside the real Super Admin shell. Chart shape changes can break drilldown targets: retain stable metric/status IDs and test interactions. Missing history can mislead: use the explicit cumulative-count and no-fabricated-delta rules above. Existing operational content must remain reachable below the overview.

## Acceptance criteria
1. Reference hierarchy is recognizable: compact banner/toolbar, five metrics, and six overview chart/insight panels in the specified order.
2. Current values reconcile with API data, including zero, unavailable, incomplete and comparison-disabled states.
3. Vertical comparison bars, activity chart, donut and stacked distribution share consistent labels and accessible exact values.
4. Cumulative counts equal valid selected-period completion events; insights use the corresponding comparison metric only.
5. Existing approvals, export, filters, refresh, drilldowns and lower operational sections remain functional.
6. Rendered checks at 2240, 1366, 1024 and 390 pixels show readable content and no unintended overflow; keyboard and loading/error states are checked.
7. Focused frontend regression tests, frontend typecheck/build and `git diff --check` pass. Final handoff distinguishes verified results from any remaining limitations.

## Assumptions and open decisions
Assume the existing Lisno color theme remains authoritative, with image 1 defining layout and visual hierarchy. Preserve lower sections rather than deleting functionality absent from the reference crop. Approval of this specification accepts the truthful cumulative-count substitution for unsupported historical percentages. No other open product decisions.

## Approval boundary
Specification only. The separate task plan and implementation follow the repository approval gates.

## Visual correction: chart colors and patterns (11 December 2026)

Status: revision approved. The user explicitly permits the reference chart palette. This supersedes the earlier assumption that all overview charts should use Lisno greens; navigation and application controls retain the Lisno theme.

### Evidence
The implemented overview still sets green chart series in `dashboard-reference-overview.css`. `DashboardDataChart.tsx` uses straight lines, a dashed completion series, hidden donut percentage labels, and a fixed pale-green previous-period color. The supplied current screenshot confirms these differences and excessive chart-panel height relative to the reference.

### Required corrections
- Activity: blue created-project series and purple completed-project series; solid, smoothly joined lines, prominent circular markers with light outlines, subtle area fades, faint horizontal grid and bottom legend. Interpolation must not overshoot into negative counts; tooltips retain exact daily values and missing days remain gaps.
- Stage donut and distribution bar: stable Planning blue, Active purple, On hold amber, Completed green mapping. Use the same colors for marks and legends regardless of omitted zero categories. Donut percentages appear inside positive slices when readable; exact counts/shares remain available in the legend and table. Do not distort slice angles to fit text.
- Comparison: blue current-period bars and light-blue previous-period bars; visible values above bars, square legend swatches at upper right, readable wrapped category labels, reference-like bar widths and axis headroom.
- Cumulative: orange line, outlined circular markers, orange-to-transparent area fill and a final-value callout when a valid final observation exists. Keep the approved count-based title/axis; the reference's 68% is not an available historical metric.
- Reduce unused vertical space and align plot heights/heading areas to the reference's two compact chart rows. Add matching lightweight chart-heading icons using existing/local SVG primitives. Keep exact-value and keyboard drilldown controls accessible without their current prominent link row dominating the chart.
- Preserve responsive layouts and adequate contrast, including labels over blue/purple/green fills. Use a dedicated overview palette so supporting finance/workforce charts and other tabs do not inherit unrelated colors.

### Scope, risks and acceptance
Presentation correction only: no changes to metrics, aggregation, APIs, permissions or financial logic. Preserve existing worktree changes and prior functionality. No invented snapshot sparklines or sample deltas; actual data determines curve peaks and bar heights, so geometry cannot reproduce the example's different observations exactly.

Accept when the five chart types visually match the specified reference palette, line/fill/marker/label patterns and compact proportions; marks and legends agree by stable series/stage ID; missing and zero data remain accurate; desktop/mobile screenshots in the real shell show no clipping; focused chart/page regressions, typecheck and build pass. Visual comparison must use matching viewport dimensions. No dependencies or migration expected.

Open decisions: none. The user's latest instruction resolves the palette choice. Per the repository workflow, this revised specification is approved before updating the task plan and implementation.
