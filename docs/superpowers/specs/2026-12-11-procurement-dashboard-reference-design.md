# Procurement dashboard reference redesign

Status: approved.

## Goal
Match the supplied Procurement dashboard reference composition and graph types while retaining Lisno theme, compact typography, real data, and current authorization. User explicitly requires the same graphs without substitution.

## Current evidence
- The screenshot belongs to the procurement role landing in `frontend/src/app/router.tsx`, rendering `ProcurementProjectsDashboard` and shared `KpiPanel`. `ProcurementDashboardPage` is a separate Super Admin vendor-directory overview and is out of scope.
- `ProcurementProjectsDashboard.tsx` currently renders a full-width project table, custom ECharts spatial weekly columns, numbered pipeline bars, and repeated data buttons.
- GET `/procurement/dashboard` returns scoped projects, four seven-day handled-project buckets, four upstream pipeline buckets, source-review IDs, server time and Asia/Kolkata timezone. It supports no period query or previous-period snapshot.
- Backend `procurement-dashboard.service.ts` determines project statuses and unique project IDs per weekly bucket. Sources are submitted awards, issued orders and recorded inspections. A project can occur in several weeks; weekly counts cannot be summed as distinct projects across the period.
- Project status is currently a display string. Stable categorization must originate in the backend for consistent summary cards, filters and stage distribution; labels must not become identity keys.
- Existing ECharts runtime is sufficient for the reference donut, filled line and horizontal bar chart. No Apex, MUI or additional chart dependency is needed.

## Scope and presentation
1. Compact header with existing procurement identity/status, reference subtitle, Last 28 days indicator and functioning Export report action. Preserve Lisno dark-green primary actions, established font and subdued page surfaces. Match reference layout, alignment and relative graph sizes; avoid unrelated visual effects.
2. Five compact summary cards: Total projects, Procurement ready, Purchase orders, In pre-procurement, Completed. Purchase orders represents projects currently at the purchase-order stage, not number of order documents; make this explicit in accessible description. No fabricated historical percentage comparisons. Snapshot cards describe current scoped portfolio.
3. Desktop main row approximately 64% project table and 36% stage donut. Table columns: Project, Project ID, Current stage, Last procurement activity, Actions. Search by name/number, stage filter, name sorting and explicit View links respecting canOpen. Keep missing ID/activity readable and accessible. Fix sticky-header clipping. Preserve bounded scrolling or pagination for long lists with count feedback.
4. **Projects by stage:** same donut graph as reference, total projects in center, adjacent colored legend with counts and percentages, matching stage color roles. Include every returned project once; retain additional stages/Needs review explicitly instead of forcing the reference's sample categories. The reference's illustrated counts do not reconcile to its total, so use real reconciled values rather than copying its numbers or wedge sizes.
5. **Projects handled · last 28 days:** replace spatial columns with the reference green smooth line, translucent green area, circular measured points, dark-green numeric callouts, integer vertical axis and four date-range labels. Use existing unique project counts per week. Shape-preserving smoothing must not imply negative counts or overshoot observed extrema. Keep zero values and exact tooltips. No sample series or synthetic events.
6. **Upcoming projects:** reference horizontal bars, named stage labels and small existing/code-native icons at left, values at bar ends, integer axis/light vertical grid. Use Estimation, Estimation approval, Design approval and Initial client payment buckets. Show zero as zero without a fabricated visible bar. No numbered-axis substitute. Match reference semantic color roles with readable contrast.
7. Two lower graphs share an equal-width desktop row with aligned heights. Preserve chart drill-downs to authorized projects; move repeated data buttons into compact keyboard-operable Show values/details rather than duplicating bulky tiles below each graph. Exact accessible values remain available if rendering fails.
8. Compact Personal performance footer: existing score, progress indicator, KPI heading, independent reporting-period control and Show breakdown. Preserve KPI calculations, requests and interactions; style only this procurement instance, not every role's KPI panel.
9. Responsive stacking on tablet/mobile, readable labels, no page-level horizontal overflow. Compact controls keep adequate hit areas, keyboard focus, semantic headings/tables and reduced-motion support. Preserve loading, empty, error, stale and permission states.

## Data/API and invariants
- Add stable backend project stage keys (with explicit other/needs-review handling) and authoritative current summary/stage buckets if needed, aligned in shared types and route contract. Derive from the existing status/source-of-truth path, not a second workflow calculation. Distinguish completed projects from procurement-task completion.
- Pre-procurement count is the unique union of existing pipeline project IDs. All summary and donut values use the same authorized project population and server response. Stage distribution totals equal that population. Use stable IDs for navigation and joins.
- Existing handled-project dates stay Asia/Kolkata with exact server-defined boundaries. Last 28 days remains a fixed indicator because the endpoint has no alternative periods; do not add a nonfunctional dropdown. KPI period remains independent.
- Previous-period comparisons are unavailable and omitted. No history collection/backfill or invented trend percentages in this redesign.
- Export report downloads the loaded authorized snapshot with current summary, full stage distribution, handled-week counts, upstream counts and filtered project table; record server timestamp, timezone and filters. Escape spreadsheet-formula cells. Match screen values and label export scope.
- Preserve operation authorization, assigned/prepared project access, canOpen semantics, source-review visibility, loading failures and current workflow decisions. No payment, award, readiness or KPI rule changes.

## Approach and boundaries
Extend existing ECharts runtime and procurement feature components; split chart options/presentation where useful. Use scoped CSS and a procurement-only header/KPI wrapper. Backend changes are read-only projections/contracts, with matching test fixtures and shared exports; no persistence/schema migration, seed or production write. Super Admin dashboard, vendor screens and cancelled Apex/MUI tasks remain unchanged.

## Risks and mitigations
- Ambiguous status labels: stable server keys with explicit fallback and partition tests, never name-based joins.
- Snapshot versus period confusion: clear snapshot captions and fixed handled-period label; no unsupported comparison claims.
- Shared role shell/KPI regressions: isolate styling and test another role retains its existing behavior.
- Chart accuracy and accessibility: exact-value table, no zero bars/fabricated data, inspect smoothing and real rendered charts.
- Wide table/legend on narrow viewports: responsive composition and contained table scrolling.

## Acceptance criteria
1. Reference graph types, labels, numeric callouts, donut center/legend and desktop composition are implemented exactly as specified; no column-chart or numbered-axis substitutes.
2. All five cards, donut, table, weekly curve, pipeline and export reconcile to authoritative authorized data, including unequal stage counts, zero/empty and needs-review cases.
3. Search, stage filter, sort, View, chart drill-down, export and KPI controls work with keyboard access; no permission leakage or workflow behavior change.
4. Screenshot review at 2240, 1366, 1024 and 390px confirms compact layout, readable real-content labels, no clipping and preserved Lisno theme.
5. Focused backend projection/authorization and frontend component/export/chart tests pass, plus affected typechecks/builds and git diff --check. No lint claim without a lint script.
6. No new chart packages, data migrations, production actions or unrelated screen modifications.

## Open decisions
None blocking this specification. The reference is the visual target; actual authorized data determines values, categories and whether data is unavailable. Unsupported period comparisons are deliberately omitted.

## Approval boundary
Specification only. Task plan follows approval; no implementation changes in this stage.
