# Simplify Material Configuration Excel columns

Status: Implemented and verified. Desktop Excel interaction remains unverified.

## Goal
Match newly downloaded Material Configuration Excel templates to the existing material item form, removing duplicate and internal columns without changing the form or existing saved materials.

## Current behavior and evidence
- `frontend/src/features/procurement/materialWorkbook.ts` builds v5 headers from legacy fields plus extended fields. This exposes both legacy `leadTime` and `Lead Time Days`, generic `Specification`, `clearFields`, and `Brand Products`.
- `shared/knowledge/materialConfigurationWorkbook.ts` includes `packQuantity` in legacy fields and `Pack Unit` in extended headers. Legacy pack quantity is a JSON quantity/unit object.
- `KnowledgeMaterialModePanel.tsx` uses Lead time (days), a numeric Pack quantity, Material Unit for its contents, and a separate Pack Unit selector for the container. Thus retaining one Pack Unit matches the UI; it is not the contents unit.
- `recordMaterialWorkbookReference` already accepts a new unique workbook-local text ID, such as M-001. This differs from the saved database item ID; add operations must not reuse a saved item ID.

## Requirements and scope
1. Add operations may use a new unique Material Row ID. Do not require it to exist in the database or exported materials. Preserve uniqueness within the workbook and links from additional specification rows; clarify validation and instructions so these IDs cannot be confused with hidden saved update IDs. Updates retain their original saved identities.
2. New Main Line and catalogue templates/exports expose only Lead Time Days, matching the existing whole-number UI field. Remove legacy leadTime from new-format columns; preserve historical saved values and old-format reader compatibility.
3. Keep exactly one Pack Unit column matching the UI container selector. Replace the legacy packQuantity JSON cell in the new format with numeric Pack Quantity. Resolve the contents unit from Material Unit using the established UI mapping and validation, without conversions or invented units. Reject missing/invalid unit context when quantity is entered. Do not add a second pack/contents-unit column.
4. Remove the generic Specification, clearFields and Brand Products columns from newly generated material sheets. Preserve the explicit technical specification columns, hierarchy dropdowns and additional type-specific specification sheets. The Specification key column on the linked specification sheet is not the obsolete generic JSON column and remains necessary.
5. Omitted/blank update fields retain existing saved data. Removing Brand Products from the template must not erase saved brand/product information or break linked technical specifications on export/reimport. Keep existing supported old workbook readers, including legacy clearing/product payloads, rather than altering historical formats.
6. Update workbook instructions and import preview labels to match the simplified columns. New-value master creation, linked hierarchy selection, permissions, transaction boundaries, preview signatures and retry semantics remain intact.

## Non-goals
No material form redesign, no new master permissions, no pricing changes, no removal of technical fields, no database migration, no live import or service restart. No automatic hierarchy creation or material-unit conversion.

## Approach and API/data impacts
Introduce a versioned simplified workbook format so new headers do not invalidate older saved files. Map user-friendly columns to existing API fields and details. If pack-unit resolution requires server-side named-unit resolution, extend only the workbook import mapping and preserve normal material validation. Do not modify underlying saved material schemas merely to simplify Excel.

## Assumptions and constraints
The request to remove Specification concerns the generic material-sheet column, not the explicitly requested technical columns or linked specification field keys. Pack Unit is retained once because it represents an existing UI field. Material Row ID remains workbook-local, while hidden saved IDs remain update-only. No quantity/unit metadata is inferred from labels.

## Risks and failure handling
Avoid silently losing brand/product data or historical lead-time values on roundtrip. Reject duplicate local IDs, orphan linked rows, invalid numeric pack quantities and unresolved contents units with row/column diagnostics. Preserve rollback and signed-preview checks for changes that reach Apply.

## Acceptance criteria
- Actual downloaded Main Line and catalogue XLSX files contain one Lead Time Days, one Pack Unit and numeric Pack Quantity; no legacy leadTime, generic Specification, clearFields or Brand Products columns.
- All explicit technical specification columns and linked hierarchy dropdowns remain present.
- A new add row with a new unique local ID previews/applies successfully; duplicate local IDs and references to nonexistent local rows fail clearly. Updates still use original saved IDs.
- Pack quantity imports match UI-created materials using the selected Material Unit and Pack Unit, including fractional quantities where the selected unit permits them.
- Export/reimport leaves omitted saved product/specification and legacy values unchanged; prior workbook versions remain readable.
- Focused generated-XLSX/parser/rendered-download and backend mapping tests, affected typechecks/builds and diff hygiene pass. Spreadsheet desktop checks are reported separately if unavailable.

## Open decisions
None. This scope follows the existing UI and preserves old-format compatibility.
