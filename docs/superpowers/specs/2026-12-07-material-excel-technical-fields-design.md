# Material Configuration Excel technical-field parity

Status: Implemented; focused verification passed. See task plan for evidence and limits.

## Goal

Make Material Configuration's Excel template, export and import support the same technical specification fields as the form, including the 15 fields from `material_specifications.pdf`. Keep the existing workbook and preview/apply UI; no unrelated screen changes.

## Evidence and distinction

- `shared/knowledge/materialConfigurationWorkbook.ts` defines a Material Configuration sheet and a linked Material Specifications sheet with Material Row ID, Specification, Value, Unit, Brand and Product Code.
- `frontend/src/features/procurement/materialWorkbookSheets.ts` creates and parses those sheets; Specification Master currently describes the applicable saved material-type definitions.
- `backend/src/services/material-workbook-labels.ts` maps specification values to the applicable definition and validates choices, scope and units. Export currently emits only populated specification values.
- Material Configuration uses material-type specification definitions. The recently added Main Line Specification `technicalDetails` object is a separate record shape. Excel must update the material records shown in Material Configuration, not silently overwrite Main Line pricing specifications.

## Requirements

1. Keep the current hierarchy: Main Basket → Sub Basket → Main Line → material record. Preserve existing Main Line workbook and catalogue workbook behavior and stable update identifiers.
2. Expose the same applicable technical fields in template/reference data and export: Length, Width, Height, Thickness, Diameter, Weight, Colour, Finish, Material Grade, Material Composition, Product Model, Product Code, Technical Rating, Warranty Period and Technical Datasheet.
3. Reuse the existing Material Specifications sheet rather than introduce a second competing technical-data worksheet or JSON-only entry requirement. Numeric fields use Value and Unit; choices/text retain their form meaning. Product Code used to identify a brand/product row remains distinct from a Product Code specification value.
4. Use the applicable saved material-type field definitions as source of truth. Resolve by stable field identity with the existing unambiguous label handling. Do not automatically create, activate or overwrite material-type definitions from arbitrary Excel headings. Unsupported fields produce an explicit preview error instead of being silently discarded.
5. Template/reference content makes available fields, formats, allowed values and units clear. Empty optional cells are not converted to zero or illustrative PDF defaults. Existing files remain accepted; omitted fields preserve saved values on update.
6. Export populated values and their units so an unchanged export/import is a no-op. Import changes appear in the existing preview and persist to the same material/form record after Apply. Keep per-brand values distinct.
7. Datasheets in Excel use an opaque saved attachment reference, with a readable filename where supported. New PDF bytes are uploaded through the existing form, not embedded in Excel or fetched from a URL/local path. Validate attachment ownership and type before Apply; reject cross-Main-Line references. Unchanged references survive round-trip.
8. Preserve add/update operation rules, authorization, stale-source checks, row-level errors, atomicity and current workbook size/row limits. Do not change pricing, approvals, quantities or shared Configuration unrelated to submitted fields.

## Assumptions and non-goals

- “Update material types by importing Excel” means update the selected material type and its material specification values through the existing material import flow. Editing/publishing the material-type definition catalogue is not requested.
- No new navigation, toolbar, import-history panel, generic Excel engine, dependencies or live migration.
- Existing fields with equivalent semantics should be mapped using the current definition, not duplicated or joined solely by a guessed name.

## Risks and acceptance checks

- Prevent drift between UI values and spreadsheet values, duplicate product-code meanings, dropped optional values, incorrect unit conversion and cross-record file access.
- Test template field visibility and numeric/unit, choice/text and attachment export/import round-trips.
- Test two different material types and two Main Lines, including distinct brands/products, to detect value leakage.
- Verify unchanged exports are no-ops; partial updates retain omitted values; old workbooks remain compatible; unknown fields, mismatched units and invalid file references yield row-specific errors.
- Verify Apply then reopen in Material Configuration shows the imported values.
- Run focused workbook/parser/replica-set tests, affected typechecks/builds and a rendered preview/apply check using isolated data. No live data mutation or service restart is included.
