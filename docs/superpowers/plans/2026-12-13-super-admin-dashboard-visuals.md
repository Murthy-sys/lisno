# Super Admin Overview visual redesign

[Approved specification](../specs/2026-12-13-super-admin-dashboard-visuals-design.md)

All component paths below are relative to `frontend/src/features/admin/dashboard/`. Acceptance numbers refer to the specification.

## 1. Confirm the baseline and shared decisions

Primary owns the integration. Record initial status and target diffs before editing. Capture the existing Overview with synthetic data and compare with the supplied reference. Trace the rendered component paths from SuperAdminDashboardPage through DashboardOverview, dataset visibility, chart options and drilldowns. Identify shared consumers before editing. Record which values are snapshots, observed history and period events. Confirm the planning and budget sources, active status label, accessible history destinations and exact currency formatting. Set shared theme, stage colors, breakpoints, chart heights, tooltip and legend conventions in dashboardOverviewPalette.ts and the Overview stylesheet. Freeze these interfaces before parallel work. Covers acceptance 1–3.

## 2. Build the Overview

After step 1 the following ownership boundaries permit parallel work in Mode A. In Mode B use the same boundaries sequentially. Primary owns all shared files, fixtures, CSS, integration tests and changes to component interfaces. Each other owner edits only the listed components and matching focused tests. Coordinate additional shared needs through primary.

| Owner | Files and outcome | Acceptance |
| --- | --- | --- |
| Primary | DashboardOverview.tsx, dashboard-reference-overview.css and dashboardOverviewPalette.ts. Compose five headline metrics, three chart rows, priority and operations row, then client and payment summaries. Preserve filters, history access, permission checks, destinations and focus restoration. Integrate the role donut with linked counts and a fallback when counts fail to reconcile. Keep responsive changes scoped to Overview. | 1, 2, 3 |
| Main charts | DashboardDataChart.tsx, dashboardOverviewOptions.test.ts. Refine Overview-only UTC activity lines and fills, stage donut and grouped bars. Preserve other chart modes. Handle sparse ticks, endpoint collisions, hidden comparisons, partial data, exact values and activation. Exercise cumulative and expense datasets where they use this renderer. | 1, 2, 3 |
| History and insights | DashboardHeadlineSparkline.tsx and DashboardReferenceCharts.tsx plus their tests. Preserve actual observations, gaps and partial-day indications. Render accurate running completions, proportional segments, consistent stage legends and actionable insights. Keep zero and missing distinct. | 1, 2, 3 |
| Calendar and finance | DashboardActivityHeatmap.tsx and the Overview-specific recorded cost path in ExecutiveDashboardCharts.tsx plus their tests. Preserve UTC alignment, keyboard date selection, legend and exact values. Use only dated ledger expenses for the curve. Pass snapshot budget presentation needs to primary. | 1, 2, 3 |

No new dependencies, server changes, permission changes or historical extrapolation. Keep application data, reporting and query behavior intact.

## 3. Integrate and compare

Primary integrates after all slices finish. Reconcile stage colors, line weights, spacing, chart baselines and responsive legends across panels. Verify that on-hold and overdue history remain reachable. Compare against the supplied screenshot at 1920 and 1440 pixels, then inspect 1280, 1024, 768 and 390 pixels. Check desktop density, narrow layouts, touch targets, table alternatives, contrast, clipped labels and page overflow. Correct mismatches and repeat affected checks. Covers acceptance 1–3.

## 4. Verify and hand off

After integration, perform integrity review followed by final verification after corrections. Mode A uses independent integrity_reviewer and verification_runner roles in sequence. Mode B performs both inline. Covers acceptance 1–4.

- Exercise dense, sparse, single-point, missing, partial, stale, empty and all-zero data, long names, unequal role counts, two distinct project budgets and overspend. Compare exact table values, tooltips and visible totals with source fixtures, including unavailable history and comparison denominators of zero.
- Exercise period selection, comparison toggle, drilldown and return focus, keyboard navigation, touch selection, reduced motion, loading, retry, refresh, restricted actions, report export and unaffected module tabs. Inspect browser console and network failures. Use synthetic data and keep captures outside the repository.
- From frontend run `npm test -- src/features/admin/dashboard`, `npm run typecheck` and `npm run build`. Run broader frontend regression tests if shared chart behavior changes. From the repository root run `git diff --check` and `git status --short`. Review the final diff against the original dirty paths.
- Report visual comparisons, exact results, unverified states and temporary output locations. Revert only the scoped presentation edits if rollback is needed. No deployment or live data changes.
