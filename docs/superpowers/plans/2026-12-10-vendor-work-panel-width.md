# Vendor View Work panel width implementation plan

Date: 2026-12-10
Status: Approved Mode A implementation completed and verified

Approved specification: [Vendor panel 60% width](../specs/2026-12-10-vendor-work-panel-width-design.md).

## Scope and ownership

Primary agent owns the single implementation file: `frontend/src/features/vendor/vendorWorkPanel.css`. Preserve all existing dirty/untracked work. Shared drawer styles, staff screens, APIs and workflow behavior remain unchanged.

## Dependency-ordered tasks

1. After execution authorization, capture current worktree status and the target file's existing contents/diff. Recheck the shared drawer width rule and existing 767px mobile breakpoint.
2. Add a vendor-only contextual wide-drawer `inline-size: 60vw` override for viewport widths of 768px and above. Keep the existing full-width mobile behavior. Do not change fonts, spacing or shared width tokens.
3. Verify the rendered drawer at 390, 768, 1440 and 1920px: expected widths approximately 390, 461, 864 and 1152px respectively. Check long content, internal scrolling, visible close controls and no page overflow. Confirm staff drawer sizing remains unchanged and both vendor entry points use the same panel.
4. Run `cd frontend && npm run typecheck`, `cd frontend && npm run build`, and `git diff --check`. Review the task-only diff against the captured baseline. Report actual checks, any limitations and generated temporary artifacts; remove only task-created disposable browser fixtures/screenshots.

## Acceptance and verification

The panel occupies exactly 60% of the viewport at widths of at least 768px, without the fixed desktop cap, and remains full-width below 768px. Use rendered measurements with synthetic data and basic open/close interaction checks. No new unit tests are necessary for this CSS-only change; no live updates or uploads are needed.

## Execution boundaries

Tasks are sequential because this is one localized CSS change. There are no independent implementation slices that justify parallel writers. If Mode A is chosen, delegate an independent verification check only when useful; keep the stylesheet under one owner. In Mode B, perform all work inline.

No dependencies, database changes, migrations, commits, pushes or deployment. Rollback removes only the new width override, preserving the prior panel styling and unrelated work. No unresolved business decisions.


## Completion evidence

Only application change: five-line vendor-specific media override in `vendorWorkPanel.css`. Original target captured at `/tmp/lisno-panel-width-before.css`; unrelated work preserved.

Synthetic browser verification using the actual ContextPanel and styles measured:
- 390px viewport: 390px panel.
- 768px viewport: 460.8px panel, right aligned.
- 1440px viewport: 864px panel.
- 1920px viewport: 1152px panel; staff comparison remains 720px.

No page overflow; long content scrolls inside the panel. Open/close/reopen passed. Stable tablet screenshot inspected. Both vendor entry points were confirmed by code inspection to use the shared vendor panel; full route workflows were not repeated for this CSS-only change. No product console errors; synthetic harness favicon returned404.

Independent review, frontend typecheck, frontend production build and `git diff --check` passed. Existing build chunk-size warning remains. No unit tests added or run for this CSS-only change. Logs: `/tmp/lisno-panel-width-{typecheck,build,diff-check,final-status}.log`; ignored build output is `frontend/dist/`. Task-only browser fixtures/screenshots removed; browser and Vite server stopped. No deployment or live data changes.
