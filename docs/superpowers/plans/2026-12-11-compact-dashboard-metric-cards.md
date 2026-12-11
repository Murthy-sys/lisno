# Compact dashboard metric cards: task plan

Status: specification and task plan approved; Mode A selected. Implemented and verified.

Specification: [Compact dashboard metric cards](../specs/2026-12-11-compact-dashboard-metric-cards-design.md).

## Tasks
1. **Capture baseline.** Primary records dirty paths and the existing target diff, preserving the completed chart and sparkline changes. Measure collapsed card height at a fixed desktop viewport using the real AppShell and synthetic data.
2. **Compact styles.** One frontend owner edits `frontend/src/features/admin/dashboard/dashboard-reference-overview.css`: approximately10px padding,30–32px icon tiles,20–22px icons,24px values,30px plots and tighter heading/context/History spacing. Preserve readable labels, colors, focus and responsive reflow. Touch `DashboardOverview.tsx` only if existing markup prevents the required layout. No backend or calculation changes. Covers acceptance criteria1–3.
3. **Rendered verification.** Compare before/after at matching viewport/zoom; target25–30% lower collapsed height without fixed-height clipping. Check2240/1366/1024/390px, long headings, larger counts, single-point/history-building and populated histories. Verify keyboard History expansion, scrolling of exact values and card navigation. Expanded content may increase height naturally. Covers criteria1–3.
4. **Focused checks and handoff.** Run frontend `npm run typecheck`, existing `DashboardHeadlineSparkline.test.tsx` and `DashboardOverview.test.tsx`, plus root `git diff --check` and `git status --short`. Inspect scoped diff; report measured size reduction, checks and remaining limitations. No new tests for CSS implementation details, dependencies, commits or deployment.

## Ownership and execution
Keep one parent task in progress: compact metric cards. Primary owns baseline, integration, documents and final review. The stylesheet is a single-writer slice. In Mode A, one implementation agent may own styles while a separate QA agent owns only a temporary browser harness; final QA runs after style edits finish. Do not split overlapping CSS work. In Mode B perform all tasks inline. Keep temporary artifacts under `/tmp` and stop QA resources afterward.


## Verification record
- Only the card selectors in `dashboard-reference-overview.css` changed. Smaller padding/gaps,32px icon tiles/22px icons,24px values,30px plots and tighter heading/context/History spacing preserve all data and controls.
- Matching-view measurements:2240/1366/1024 collapsed cards135.80px to101.80px (25.04% shorter);390px cards103px to83px (19.42% shorter). No fixed heights.
- Browser QA passed all four widths: populated/single/history-building, long labels and999,999,999 counts, keyboard History expansion/collapse, exact timestamps, card drilldown and no overflow/clipping. Additional missing/flat/zero/gaps/legacy/comparison-off/export regressions passed. Synthetic AppShell only; favicon404 was the sole console issue. Browser/server stopped.
- Existing focused frontend suites DashboardHeadlineSparkline and DashboardOverview:23/23 tests passed. Frontend typecheck and root diff-check passed. Parent inspected scoped CSS diff and final screenshot. No backend changes, dependencies, commits or deployment. Full suites/build not rerun for this CSS-only change.
- Baseline CSS/status under `/tmp/lisno-compact-cards-baseline/`; rendered evidence under `/tmp/lisno-sparkline-qa/compact-{before,after,expanded,stress}-{2240,1366,1024,390}.png`, `compact-results.log` and `compact-regression.log`.
