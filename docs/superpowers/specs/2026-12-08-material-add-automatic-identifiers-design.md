# Automatic identifiers for added Excel materials

Status: Implemented and verified (Mode A).

## Goal
For operation `add`, users leave both `id` and `Material Row ID` blank and enter only material details. The system manages identifiers automatically.

## Evidence
- `frontend/src/features/procurement/materialWorkbook.ts` currently accepts an add only when the hidden saved `id` is blank; an exported/copied saved ID triggers the reported error in both Main Line and catalogue parsers.
- `materialWorkbookSheets.ts` already accepts an omitted Material Row ID, and uses supplied references to join the separate Material Specifications sheet.
- Backend workbook validation distinguishes additions from updates and requires updates to identify an existing saved item. These identity protections must remain.

## Scope and behavior
1. Both identifier cells may be blank for a new material. Generate a unique workbook-local reference internally when absent, without requiring users to type one.
2. For explicit `add`, discard any leftover hidden saved `id` before constructing the import command. Backend Apply generates the saved material identity through the existing creation path; never overwrite the copied source item.
3. Retain valid supplied workbook-local references for compatibility with prepared templates and linked specification rows. Generate missing references without collisions with supplied references.
4. Updates continue using their exported saved ID, including duplicate/update-target checks. Do not infer an update from an explicit add.
5. Main-sheet technical columns stay attached to their own material row. Preserve existing explicit links for additional specification-sheet rows. Never guess which material an unlinked child specification belongs to; retain a precise linking error for ambiguous/missing child references.
6. Adjust import guidance/errors to explain automatic add IDs and saved update IDs. Do not tell users to supply IDs for ordinary additions.
7. Apply consistently to Main Line and catalogue imports and supported workbook versions. Keep existing hierarchy, technical, numeric, role, authorization, preview, transaction, audit and retry validation.

## Non-goals and constraints
No unrelated UI changes, columns deleted, material data corrections, live imports, migration, backend restart, new dependencies or permission changes. Preserve the existing dirty worktree and all previous changes. The pending category-index migration is a separate previously documented operational step.

## Acceptance criteria
- Two new material rows with both ID cells blank preview and apply as distinct new items.
- An explicit add copied from an exported item, with a stale hidden ID, creates a new item without changing the original.
- Internally generated row references do not collide with supplied references; explicit child-specification links still target the correct rows.
- Main-sheet technical values remain associated correctly with multiple new rows.
- Update behavior, missing/duplicate update-ID errors and import retry behavior remain correct.
- Focused parser/import tests and affected typechecks pass; additional backend regression checks run if creation handling changes.

## Risks and compatibility
A saved item ID and workbook-local reference serve different purposes. Strip saved IDs only for explicit add commands at workbook parsing; preserve backend command validation. Blank child-sheet references cannot reliably identify parents in a multi-material workbook and will not be assigned by row order.

## Open decisions
None. The user's confirmation establishes both identifiers are optional inputs for additions. Specification and task plan approved; Mode A selected.
