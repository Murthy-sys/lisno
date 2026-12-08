# Technical specifications in Material Configuration

Status: Implemented and verified; see task plan for results and verification limits.

## Goal

Show the requested technical specification inputs directly in the Material Configuration form shown by the user, under its existing Technical Specifications heading. Save and reopen those values on the material item, and support the same values in Excel. Keep the screen compact and otherwise unchanged.

Remove the technical-specification feature recently added to the separate Configuration editor. Technical specifications belong in Material Configuration only; restore Configuration's original screen and functionality.

## Current behavior and evidence

- `KnowledgeMaterialModePanel.tsx` renders its Technical Specifications heading but only renders inputs when a saved material-type definition is available. The screenshot has no selected category/type and shows an empty section.
- The previously implemented 15-field component, `KnowledgeTechnicalSpecifications.tsx`, is mounted in `KnowledgeSpecificationBuilder.tsx`, a different Main Line pricing specification editor. That does not satisfy the requested Material Configuration location.
- `MaterialMasterSelect.tsx` uses a searchable combobox for Material Type, disabled until a category is chosen. Its current presentation looks like a text input.
- Material item details already contain brand/product fields and saved dynamic specifications. Excel currently maps those dynamic definitions; it must also cover the requested fixed technical fields when no definition has been configured.

## Required behavior

1. Display these fields directly in this form: Length, Width, Height, Thickness, Diameter, Weight, Colour, Finish, Material Grade, Material Composition, Product Model, Product Code, Technical Rating, Warranty Period and Technical Datasheet.
2. Render the section without requiring the administrator to create or activate a material-type specification definition first. Existing material category/type selection requirements for saving an item remain intact.
3. Measurements use a number and unit. Colour supports editable choices; Finish and Material Grade use selection controls consistent with the existing technical editor. Composition, model and code accept text. Datasheet accepts PDF uploads through authenticated material attachments.
4. Fields are optional unless an existing applicable definition requires a value. Do not insert example values or turn blank values into zero.
5. Save/reopen/edit/copy values against the correct material and brand using existing stable IDs. Keep existing dynamic specification values and additional fields intact. Do not display competing editable copies of an equivalent field; use explicit mappings where an existing field is reused, never guessed record joins by name.
6. Restore recognizable Material Type dropdown presentation, including a dropdown indicator and selectable options. Preserve search, category filtering, selected values, keyboard navigation, permissions and explicit add-type action. Typing must not silently create a new type.
7. Keep Excel template/export/import aligned with these same fields even without an active dynamic definition. Use the existing Material Specifications sheet and preview/apply flow. Preserve legacy files, omitted update values and unchanged import no-op behavior. Keep the Product Code selector distinct from the technical Product Code value.
8. Validate measurements and PDF references on the backend. Datasheets must belong to the destination Main Line; do not accept external URLs or local paths from Excel.
9. Remove the recently added technical-field UI, Configuration-specific datasheet actions and their wiring from the Main Line Configuration Specification editor. Remove code, route inventory entries and tests that exist solely for that misplaced feature when unused. Reuse shared field/validation code for Material Configuration where appropriate. Preserve the original pricing, brands, specification editing, copy and save behavior.
10. Do not delete user data or uploaded files. If misplaced technicalDetails values have already been saved, retain only the compatibility needed to avoid dropping them or blocking ordinary Configuration edits. Do not expose them as Configuration inputs or copy them into new Configuration specifications. No live cleanup or automatic reassignment to materials is included.

## Integration approach

Reuse the existing technical field component and value validation where appropriate in Material Configuration, extending material-item persistence and workbook mapping rather than adding another editor or workflow. Reuse existing product properties where they represent the same value; establish explicit precedence for legacy saved values before implementation. Remove the recent misplaced feature from Configuration while retaining original Main Line pricing specifications and their saved data. Do not move or delete existing records.

## Scope and non-goals

- Scope: Material Configuration form, its material-item save/read validation, authenticated datasheet references and Excel parity, Material Type dropdown presentation, and removal of the recently misplaced technical feature from Configuration.
- No pricing, approvals, procurement execution, category/type catalogue publication or financial behavior changes.
- No unrelated layout redesign, dependencies, migration, backfill, live data changes or service restart.

## Risks and constraints

The main risk is duplicating values already stored in product details or dynamic fields. Resolve this with explicit field mapping and regression coverage, preserving saved data and version checks. Backend permissions remain authoritative. Optional new properties must be backward compatible. Preserve existing dirty worktree changes.

## Acceptance and verification

- The exact Material Configuration screen shows all 15 fields in its existing section, including when no dynamic definition exists.
- Configuration no longer shows the recently added technical fields or datasheet actions. Its original specification edit/copy/save behavior passes regression tests, including records containing legacy technicalDetails without destructive cleanup.
- Material Type is visibly a dropdown and supports category-scoped selection with keyboard and mouse.
- Two materials with different types/brands retain independent values after save and reopen; existing dynamic fields and product values survive.
- A real generated Excel file can be edited, parsed, previewed and applied; reopen shows the same technical values. Unchanged import is a no-op and omitted values remain saved.
- Invalid measurements, non-PDF datasheets and cross-Main-Line attachments fail clearly without partial writes.
- Run focused frontend/backend tests, typechecks, builds, and rendered/browser checks on this actual form at desktop and mobile widths. Report any unrun check explicitly.

## Open decisions

No product decision is required. The implementation plan must settle the exact backward-compatible field mapping and workbook keys after inspecting the relevant persistence paths; it must not introduce automatic definition creation or activation.
