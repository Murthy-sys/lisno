# Budget filter icon-only: task plan

Status: specification approved; task plan pending approval.

Source: [approved specification](../specs/2026-12-11-budget-filter-icon-only-design.md).

1. Capture current target diff. Update only More filters summary in SuperAdminProjectBudgets.tsx: existing filter icon plus accessible name/title, including active-filter count. Remove visible label.
2. Scope CSS to this disclosure: compact icon-sized target, hide shared/native chevron markers while preserving focus and native details behavior. Preserve filter popup and surrounding controls.
3. Verify rendered accessible name, expand/collapse and unchanged lifecycle filter; run relevant existing list tests and git diff check. No backend or dependencies.

Owner: one frontend implementer; no overlapping slices. Mode A uses a bounded writer then proportional independent review/verification; Mode B inline. Preserve existing dirty work. Report checks and limitations; no deployment/commit/data actions.

## Completed
Approved Mode A. Icon-only summary implemented with accessible name/title and active count, scoped36px control, hidden shared/native chevrons. Existing list regression updated. Independent review found no defects. 19 list tests, frontend typecheck and diffcheck passed. Logs `/tmp/filter-icon-{tests,typecheck}.log`. Build and separate browser QA not run for this bounded control change. No backend/data/dependency changes; earlier redesign preserved.
