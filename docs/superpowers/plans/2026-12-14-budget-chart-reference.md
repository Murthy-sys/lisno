# Budget usage chart reference implementation plan

[Approved design](../specs/2026-12-14-budget-chart-reference-design.md)

## 1. Establish the comparison baseline

Primary owner captures git status and existing diffs for all targets before editing. Inspect the existing dashboard-budget-history rendering path in frontend/src/features/admin/dashboard and the synthetic dashboard QA fixture. Capture the current chart at its actual desktop width and at the reference aspect ratio. Record the source image dimensions of 1364 × 702 and compare at equivalent scale. Agree on the chart-only styling boundary and responsive sizing before splitting work.

## 2. Match the chart artwork

Renderer owner handles DashboardDataChart.tsx, dashboardOverviewPalette.ts and focused renderer tests. Scope all changes to dashboard-budget-history. Preserve existing daily data, exact tooltips, shared zero baseline, gaps and reduced-motion behavior.

- Use smooth monotone olive and dashed gold lines, independent translucent fills, dashed horizontal guides and light-centred ring markers. Select visible markers by width without removing observations.
- Size rupee ticks from actual values. Verify ₹0 through ₹6L for a ₹5.8L peak. Include both endpoint dates and avoid tick collisions.
- Draw larger closing markers and two matching pointer labels. Clamp and separate labels while preserving point coordinates. Omit missing endpoints. Test zero, equal and crossed series, reversals and incomplete history.

Covers design criteria 1 and 2.

## 3. Match layout and controls

Presentation owner handles DashboardBudgetUsage.tsx, dashboard-budget-usage.css and DashboardBudgetUsage.test.tsx. Match the icon, title, right-aligned Show values control, legend samples, warm canvas and spacing. Replace fixed sizing with responsive chart dimensions. Allow header wrapping and reduce label density on narrow screens. Retain accessible names, keyboard operation, daily values, balances and overrun content. Primary owner coordinates any necessary shared header changes in the renderer with its owner.

Covers criteria 1 through 3. Steps 2 and 3 can run in parallel after step 1 with separate file ownership. In inline mode complete them sequentially.

## 4. Integrate and verify

Primary owner checks the integrated chart against the supplied image side by side using synthetic reference-shaped data. Use the existing QA harness and add fixture-only cases if needed. Check the actual dashboard panel at desktop, tablet and mobile widths. Inspect screenshots for colour, proportions, markers, callout placement, axes and clipping. Verify flat ₹5,75,178 usage with ₹0 payments, both zero, close endpoints, missing values and unavailable coverage. Exercise 7, 30 and 90 days, keyboard and pointer controls, exact values and reduced motion. Check console errors and horizontal overflow. Correct discrepancies and repeat the affected checks.

Run npm test -- src/features/admin/dashboard, npm run typecheck and npm run build from frontend. Run git diff --check and git status --short. Verify other charts and financial data are unchanged. Report results and any remaining visual differences. Keep screenshots and build output outside tracked files.

Covers criteria 1 through 4. No backend, API, dependency, financial calculation or unrelated dashboard changes. Rollback is limited to the scoped frontend changes.
