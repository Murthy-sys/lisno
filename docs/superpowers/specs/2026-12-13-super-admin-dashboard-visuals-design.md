# Super Admin dashboard visual redesign

## Goal and scope

Match the supplied screenshot's chart quality, visual hierarchy and information density on the Super Admin Overview using Lisno's existing theme. The reader should immediately see project mix, changes over time, financial position and decisions requiring attention. Preserve the surrounding shell, filters, reporting, exports, drilldowns and permission checks. Other tabs and roles stay unchanged.

## Current evidence

In frontend/src/features/admin/dashboard/, SuperAdminDashboardPage.tsx owns queries and navigation. DashboardOverview.tsx already composes headline history, activity, lifecycle, comparison, cumulative completions, stage distribution, insights, expenses, workforce, heatmap and action sections. Workforce uses a total ring and relative role bars. The current headline set includes on-hold and live overdue. DashboardReferenceCharts.tsx, DashboardHeadlineSparkline.tsx, DashboardActivityHeatmap.tsx, dashboardChartData.ts and the echarts directory provide chart behavior and data. Scope styling through dashboard-reference-overview.css and dashboardOverviewPalette.ts.

superAdminDashboardApi.ts defines history for total, completed, active, onHold and liveOverdue, with missing and partial observations. Daily trends contain posted ledger expenses but no historical budget. The image shows a falling cumulative line and illustrative values. Use its composition and rendering quality while enforcing actual metric definitions.

## Design contract

- Wide desktop starts with five equal, compact summaries. Show Total projects, In planning, Active, Completed and Cost budget. Use existing stage terminology and targets. Keep on-hold in both stage views and overdue in insights and operations. Preserve access to both indicators' history and drilldowns. Use strong numerals, custom outline symbols, compact context and aligned trailing mini area plots. Only draw actual observations and supported comparisons. Planning and budget get current snapshot context when history is absent.
- First chart row uses approximately 36/29/35 percent of usable width. Plot UTC creation and completion series with distinct strokes, restrained translucent fills, light horizontal rules, sparse date ticks, and collision-aware endpoint labels. Use smooth interpolation bounded by observations where appropriate. Pair a large stage donut with a centered total and aligned count/share legend. Use grouped current and previous bars with readable category labels, baseline zero and value labels, honoring comparison off.
- Second row shows cumulative completions starting from the selected period, proportional horizontal stage segments and three concise insights with comparison context and real destinations. Running totals never fall. Preserve small nonzero slices, list zero categories in legends, suppress labels that cannot fit. Stage totals, color keys and shares must agree across views.
- Third row shows a finely drawn recorded-expense area with clearly separate current cost budget and remaining or overspent figures, a workforce donut by role with active total and linked count legend, and a seven-row weekday heatmap with intensity scale, selectable dates and exact values. Only show parts of a whole when the source reconciles. Retain available role counts when distribution is incomplete. Distinguish zero, missing and outside-period dates.
- Follow with priority projects and operational actions side by side, then client counts and payment confirmation. Preserve project identity, risk order, progress, actual due dates, queue refresh and permitted links. Keep important actions visible without opening charts.
- Align panel headings, internal gutters, legends and plot baselines. Use existing warm surfaces, dark text, forest and olive with restrained gold and a distinct theme-compatible secondary series. Reserve risk colors for their meaning. Use fine separators and subtle tonal fills without heavy decoration. Avoid clipped labels, oversized whitespace, ornamental data or static screenshot substitutes.
- Prefer existing ECharts and SVG components with Overview-specific options over a new chart dependency. Reflow to two columns then one based on usable space. Adapt tick density and move legends below plots. Preserve readable mobile tables or scoped scrolling. Provide keyboard and touch equivalents to pointer interactions, exact values, visible focus, accessible chart summaries and data tables. Honor reduced motion.

## Invariants and risks

Use existing authorized responses and stable IDs. Preserve query keys, period and comparison state, stale/partial warnings, loading, retry, empty, restricted and unavailable states. Preserve original units, integer paise and exact INR detail alongside compact lakh labels. Never infer historical values from current totals, bridge unavailable samples, or substitute a different metric. No changes to contracts, permissions, business rules, persistence, migrations or external services. Historical budget and planning series would require separately verified data. Main risks are misleading comparisons, shared style leakage and chart collisions on resize. Rollback is limited to Overview presentation changes.

## Acceptance and verification

1. Compare rendered Overview side by side with the supplied image at 1920 and 1440 widths. Verify hierarchy, plot occupancy, line and fill quality, stroke contrast, label placement, legends and all five content bands. Inspect 1280, 1024, 768 and 390 widths for clipping, overflow, focus and readability.
2. Exercise dense, sparse, single-point, zero, missing, partial, long-label and unequal-value fixtures. Verify points, segment proportions, cumulative totals, heatmap days, exact amounts and comparison deltas against source data and tables. Test two unequal project budgets including overspend.
3. Exercise date filters, comparison toggle, chart detail, keyboard, touch, return focus, reporting, refresh, denied access and failure recovery. Confirm unrelated tabs and roles are unchanged.
4. Run focused dashboard presentation, chart, interaction and page tests, frontend typecheck and build, browser console and network checks and repository hygiene. Resolve visible mismatches before handoff.

## Assumptions and open decisions

The screenshot sets the visual target. Existing terminology and data availability govern labels and series. No unresolved decision blocks this frontend scope.
