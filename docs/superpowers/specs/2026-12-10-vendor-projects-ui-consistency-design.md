# Vendor All Projects UI consistency

Status: Approved. Task plan approved and Mode A selected; vendor-only presentation implemented and locally verified. Not deployed.

## Goal

Make the vendor All Projects list and its project-detail sections visually consistent with the existing vendor My work screen. Preserve compact fonts and spacing. The user's latest instruction explicitly limits changes to vendor screens.

## Current behavior and evidence

- `frontend/src/features/execution/ExecutionWorkspace.tsx` uses the vendor reference heading, icon, teal Refresh button, tinted disclosure header/count badge, bordered section body, coordinated filters, table and footer.
- `frontend/src/features/vendor/VendorProjectsPage.tsx` currently uses a plain heading, outlined Refresh button and a standalone project table/filter layout.
- `VendorProjectDetailPage.tsx` reuses the vendor assignment table but has a different page heading, summary, filters and section framing.
- `vendorProjects.css` defines a separate presentation. My work's established styles live in `vendorWork.css`; existing vendor SVG icons are available in `VendorExecutionIcon.tsx`.

## Scope and requirements

1. Change only vendor All Projects list/detail presentation. My work supplies the reference; do not redesign My work, Payments, staff screens or global styles.
2. Match My work's compact page-header hierarchy, decorative icon treatment and teal Refresh control. Retain the actual All Projects/project name and project number.
3. Group the project list inside an initially expanded section with a tinted header, chevron/icon, appropriate title and existing API-backed project count badge. Match the reference section border, background, spacing and footer treatment.
4. Group the selected project's vendor work in the same section style, retaining its project identity, existing Your work counts and vendor-only assignment table. Collapsing the section must not clear filters or drafts or change access.
5. Match search icon/input styling, labels, select sizing, button treatment, table headers, row padding, dividers and pagination spacing. Keep existing filter options, table columns, count meanings and actions.
6. Keep existing compact sizes: page title up to24px, section title18px, body/controls12–14px. Do not enlarge typography or add excessive spacing on wide screens.
7. Reuse existing vendor style tokens/classes and inline SVG icons where safe, with scoped overrides in vendorProjects.css. Do not modify shared rules in a way that changes other pages. No dependencies, animations or new image assets.
8. Do not manufacture dashboard totals or duplicate the My work metric cards using a partial project page. Use only existing correctly scoped counts; this is visual consistency, not additional analytics.
9. Preserve all routes, query keys, data fetching, permissions, server ownership checks, search/filter/page behavior, stale/denied guards, work-update actions and draft preservation. Keep Project notices removed.
10. Maintain keyboard-operable disclosures, accessible control names, focus visibility and loading/empty/error states. At narrow widths, wrap headers/filters and retain horizontal table access without whole-page overflow.

## Expected files

- `frontend/src/features/vendor/VendorProjectsPage.tsx`
- `frontend/src/features/vendor/VendorProjectDetailPage.tsx`
- `frontend/src/features/vendor/vendorProjects.css`
- Their existing two test files for relevant disclosure/rendered interaction coverage.

Reference-only: ExecutionWorkspace.tsx, vendorWork.css and VendorExecutionIcon.tsx. Avoid changing those files unless a genuinely necessary, vendor-only additive adjustment is identified during planning; no shared/global restyling is authorized.

## Non-goals and compatibility

No backend, API, database/index/configuration, finance/workflow, native or other-role screen changes. No new project data or permissions. No changes to vendor Payments, My work behavior or photo/update flows. No production deployment, commits or live data mutations.

## Risks and preservation

CSS reuse must not introduce selector collisions or double padding. Disclosures must retain stable mounted state so closing/reopening does not reset filters or interfere with open work dialogs. Count badges must distinguish unavailable/loading from zero. Preserve every existing dirty/untracked change; capture current target copies and edit incrementally. Rollback affects only this task's presentation edits.

## Acceptance and verification

- All Projects and vendor project details visibly share My work's heading, section, toolbar, table and footer styling while retaining their own content.
- Compact text and spacing remain readable at390,768,1440 and wide desktop widths; no unintended page overflow.
- Keyboard collapse/expand, filters, pagination, View Details and existing work-panel access still function. Search/filter values survive disclosure toggling.
- Run focused vendor project tests plus relevant My work/Payments regressions, frontend typecheck/build and git diff hygiene. Inspect actual rendered screenshots with synthetic data.
- Verify no application sources outside the scoped vendor presentation files changed. Report any unrun checks or pre-existing failures without claiming them passed.

## Decisions

No open business decisions. All Projects includes both the vendor list and its vendor-only project-detail presentation. The latest vendor-only restriction takes precedence over any broader visual changes. Create the separate task plan only after this specification is approved.
