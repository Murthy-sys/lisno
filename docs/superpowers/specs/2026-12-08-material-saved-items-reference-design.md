# Material Configuration Saved Items table styling

Date: 2026-12-08
Status: Implemented and verified; Mode A

## Goal
Match the supplied Saved Items reference within Procurement Material Configuration, without adding the reference's Add Material button.

## Current behavior and evidence
`KnowledgeMaterialItemsTable.tsx` renders the Saved items heading/count and Description, Brand, Material type, Pack size, MOQ and Actions columns. It has Details, Add variant, Edit and Remove handlers with permissions and busy-state guards. Details expands saved specifications and delivery information. There is no search control. `knowledge-material-mode.css` uses the existing shared table presentation. The preceding approved form styling is already present as uncommitted work and must be preserved.

## Scope and requirements
- Apply this presentation only within the compact Procurement Material Configuration form, including its Super Admin route. Preserve the default shared Configuration table.
- Keep Saved Items and the actual item count on the left; add a labelled Search materials field on the right, as in the reference. Filter loaded rows case-insensitively by description, displayed brand and material type; clearing search restores all rows. Show matching/total count while filtered and a clear no-results state.
- Use the current Lisno green theme for the table header and action accents, compact aligned rows, subtle borders and readable bold descriptions. Follow the reference's structure using established theme styling, without new shadows, gradients or oversized rounding.
- Keep the existing columns and conditional pricing behavior. Do not invent sample data or replace stored descriptions with other fields.
- Style Details as an outlined control with expansion indicator, followed immediately by Edit (pencil) and Delete (trash) icon buttons with accessible item-specific names. Remove Add variant from this compact table. Preserve existing edit/remove handlers, confirmation behavior, keyboard operation, focus indication, permissions and disabled states.
- Do not add an Add Material button to Saved Items. Preserve the existing form's Add Item submit action.
- Expose existing Remove functionality as the Delete icon beside Edit in the main action row, only where removal is currently permitted. Do not duplicate it inside expanded Details.
- Preserve expanded detail content, incomplete indicators, attachment access and saved specifications. Search is presentation-only and must not mutate records or discard unsaved editor changes.
- On small screens, wrap the heading/search and retain a keyboard-accessible horizontally scrollable table without page overflow.

## Non-goals and impacts
No API, persistence, pricing, validation, master-data, workbook or permission changes. No dependencies. No changes to the previously approved material entry form beyond wiring the scoped table presentation.

## Assumptions and risks
The reference's search field is included in the request. The latest user correction overrides the reference's Add Variant button: actions are Details, Edit and Delete. Main risks are shared-table style leakage, unstable row identities while filtering and action regressions; keep stable item IDs and existing callbacks.

## Acceptance criteria
1. Saved Items resembles the supplied reference and contains no Add Material button.
2. Search works for description, brand and type with clear count/empty behavior.
3. Details, Edit and Delete retain their existing behavior and permissions; Add variant is absent from the compact table.
4. Shared Configuration retains its existing presentation.
5. Desktop and narrow layouts, keyboard access and focused table/form regressions are verified; frontend typecheck/build and diff hygiene pass.

## Open decisions
None. Scope is limited to this table and its search/action presentation.
