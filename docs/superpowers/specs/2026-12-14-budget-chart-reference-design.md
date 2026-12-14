# Budget usage over time chart

## Goal and visual reference

Match the user's 1364 × 702 reference in Super Admin → Financial overview → Budget usage over time. Use the image as the visual acceptance target for the chart at equivalent display width. Preserve all financial data and controls.

## Current evidence

In frontend/src/features/admin/dashboard, DashboardBudgetUsage.tsx supplies daily values to DashboardDataChart.tsx with a fixed 176 px plot height. The budget series use end steps, solid gridlines and no two-series area shading. dashboardOverviewPalette.ts maps payments to teal. The surrounding dashboard grid can render the panel at about 400 CSS pixels wide on desktop. The reference uses smooth olive and gold curves, translucent fills, ring markers and two end labels.

## Presentation requirements

- Match the warm off-white canvas, spacing and roughly 1.94:1 overall chart proportion where space permits. Reserve approximately the lower 54% of the chart height for the plotting area with room beneath for dates. Scale to the available panel width. Avoid stretching the surrounding dashboard.
- Use the outlined olive ascending-bar icon beside the bold dark title. Place the compact bordered Show values control with a downward chevron on the right. Match the left-aligned second-row legend with an olive solid sample for Budget used and a golden dashed sample for Actual vendor payments.
- Draw a solid olive curve (approximately #50751B) and a dashed golden curve (approximately #E9AF00) of comparable weight. Use smooth monotone interpolation between consecutive known daily values, with no overshoot. Keep horizontal runs flat. Use subtle translucent olive and gold fills fading toward the baseline. Each line shares the same zero-based rupee axis and retains its independent height.
- Use light-centred circular markers with coloured rings and a fine light outer edge. Space visible markers at meaningful date intervals, approximately eight per line at reference width, with larger final markers. Retain every daily observation for interaction.
- Show two matching coloured callouts with bold light text and a small pointer above the closing markers. Format compact Indian amounts, for example ₹5.8L and ₹3.4L. Keep labels inside the panel and separate coincident or near-equal values without moving the underlying points. A missing closing value has no numeric callout.
- Use faint dashed horizontal guides, understated left and bottom axes and dark readable labels. For a ₹5.8L maximum use ₹0 through ₹6L at ₹1L intervals. Adapt ticks to actual values, including smaller balances and zeros. Use day and abbreviated month labels, roughly eight at reference width with both endpoints visible.
- At narrower widths preserve hierarchy, readable text and unclipped markers. Reduce tick and marker density and wrap the header if necessary. Keep keyboard access, exact daily values, hover and touch inspection, accessible series names, distinguishable line styles and reduced motion.

## Scope, assumptions and constraints

Limit changes to this chart and its scoped styles and tests. Extend the existing chart renderer using the budget dataset ID. Preserve all other charts, period selection, opening and closing balances, verified coverage, recorded expenses, project overruns, permissions and navigation. No backend, API, ledger, data, query, dependency or migration changes.

Reference dates and figures are illustrative. A ₹5,75,178 closing usage displays ₹5.8L, while actual payments of zero display ₹0. Never manufacture growth, move transactions between dates, hide reversals or connect missing values. Exact monetary values remain available in the table and tooltip. No open product decisions.

## Acceptance and verification

1. Compare a rendered chart with a synthetic reference-shaped series against the supplied image at equivalent width. Check title, legend, line and dash weights, fills, marker spacing, endpoint callouts, axes and overall proportions.
2. Verify real-data shapes including flat usage with ₹0 payments, two zeros, overlapping endpoints, crossed lines, reversals, missing dates, partial coverage and unavailable history. Ensure labels remain legible and no chart element clips.
3. Exercise 7, 30 and 90 days, Show values, keyboard and pointer interaction. Verify desktop, tablet and mobile screenshots, console errors, accessible names and horizontal overflow.
4. Run focused dashboard regressions, frontend typecheck and build, and check the diff for unrelated changes. Rollback is confined to the frontend chart presentation.
