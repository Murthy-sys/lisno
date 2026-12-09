# Remove project-only execution cost from Procurement bidding

Date: 2026-12-09
Status: specification awaiting approval.

## Goal and evidence

Remove the screenshot's entire “Project-only execution cost” section from the web Procurement bidding page. `frontend/src/features/procurement/ProcurementBasketScopePanel.tsx` currently renders it as a details block containing explanatory text, the project rate editor and an adjusted execution total.

## Scope and requirements

- Remove that details block, its heading, explanatory text, rate, Edit action and adjusted execution total from this page.
- Remove imports/local values made unused by this removal, without removing shared permission/locking logic needed by automatic mode selection.
- Retain Sub-vendor/In-house radio controls, automatic saving/calculation, Default bidding reference prices/totals and approved customer amounts.
- Preserve PMC amount presentation and existing saved project overrides. This is a presentation removal, not a database deletion or a change to backend calculations, APIs or other screens.
- This request supersedes the earlier requirement to retain the project-cost editor on this bidding page.

## Constraints and risks

The file already contains uncommitted work. Preserve its existing automatic-mode implementation and all other dirty/untracked files. Do not delete the reusable base-rate editor or shared styles merely because this one consumer is removed. No migration, configuration change, dependency, deployment or live-data mutation is needed.

## Acceptance and verification

The shown section and its Edit action are absent from the bidding page. Radio switching, configured bidding amounts and approved customer totals continue working. Existing focused ScopePanel/Workspace tests and frontend typecheck should verify the bounded change; update only assertions tied to the removed UI. Inspect the rendered page when feasible and run `git diff --check`.

## Open decisions

None. Only the section identified in the screenshot is removed.
