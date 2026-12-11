# Apex net project activity chart

Status: cancelled by user. Existing chart retained.

## Goal and approved interpretation
Replace the Super Admin overview's Project activity trend chart with an ApexCharts area chart matching the supplied positive/negative reference. The user selected option2: net activity equals projects created minus projects completed for each UTC day.

## Current evidence
- `DashboardOverview.tsx` renders `projectActivityDataset` through the existing ECharts-based `DashboardDataChart`.
- `dashboardChartData.ts` exposes creation/completion event counts with existing period and unavailable-data handling.
- Frontend uses React19 and ECharts6; ApexCharts/react-apexcharts are not installed.
- Official Apex documentation supports threshold0 with separate above/below colors for line/area charts: https://apexcharts.com/docs/options/plotoptions/line/ . A reported null-data/threshold rendering issue requires explicit missing-data browser verification: https://github.com/apexcharts/apexcharts.js/issues/5209 .

## Requirements
1. Replace only this overview chart; retain other charts, summary cards and Lisno application theme.
2. Title: **Net project activity**. Subtitle: **Projects created minus projects completed by UTC day.** One net-count series; no cash-flow title, currency, monthly labels or sample values.
3. Calculate each day from the existing authoritative event dataset. Positive means more created than completed; negative means more completed than created. Neither color implies project success/failure or financial performance.
4. Match reference presentation: smooth filled area, green above zero (`#00E396`), red below zero (`#FF4560`), no visible heavy stroke or persistent dot markers, clear zero baseline and light horizontal grid. Integer count axis, actual selected UTC dates, no zoom. Preserve compact dashboard proportions and responsive height rather than hardcoding the reference image size.
5. Use `apexcharts` and `react-apexcharts` in a dedicated lazy-loaded chart component. Verify compatible pinned versions and package terms before adding dependencies; update only relevant manifests/lockfiles. Keep ECharts for other charts. No dependency installation during specification stage.
6. Preserve actual zero and negative values. Missing/suppressed source values yield unavailable net values, never zero; chart segments must not bridge gaps. Apply any required workaround within this component without fabricating points, crossing signs incorrectly, or altering exact displayed counts. Verify smooth interpolation does not create false sign regions between same-sign observations.
7. Tooltip and accessible Show values table expose UTC date, created count, completed count and net count. Signed values and labels convey direction without relying on color. Retain existing loading/error/empty/partial-data states and keyboard access.
8. Update overview report/export data so the displayed net metric is available and reconciles exactly; preserve existing created/completed source columns and other exports. Reporting-period changes and refresh update the graph; comparison toggle must not change daily net calculations.
9. Respect reduced-motion preferences and clean up chart instances on unmount. Keep chart-library loading failures recoverable with exact values available.

## Scope and non-goals
Frontend chart component, derived dataset, overview integration, related export integration and targeted tests/styles. No backend/API changes, persistence, historical backfill, financial calculations, risk semantics or modifications to other chart tabs.

## Assumptions
User's choice2 authorizes the net-event metric, including negative counts. Reference colors override green-only chart styling for this panel. Supplied monthly cash-flow data is illustration only. Existing UTC calendar filling is reused only where its completeness rules establish zero events.

## Risks
Additional chart library increases bundle size: lazy-load and verify production output. Threshold rendering and smooth curves may misrepresent nulls/signs: test real renderer with positive-only, negative-only, mixed signs, zero crossings and gaps. Preserve React19 compatibility, stable component lifecycle and accessible table when graphics are unavailable.

## Acceptance criteria
- Actual daily created3/completed1 renders net+2; created0/completed2 renders-2; equal counts render0; missing operand remains unavailable.
- Reference-style green/red area crosses the correct zero boundary with no fabricated events or gap bridging.
- All-positive, all-negative, all-zero, single-day, empty and partial histories render correctly with exact tooltips/table.
- Existing reporting controls, refresh and exports work; other dashboard graphs are unchanged.
- Desktop/tablet/mobile rendering has no clipped labels, overflow or keyboard regressions.
- Focused dataset/component/overview/export tests, frontend typecheck/build and diff hygiene pass.

## Approval boundary
Specification only under AGENTS.md. Separate task plan follows approval; no code or dependency changes yet. No deployment or external publication is included.
