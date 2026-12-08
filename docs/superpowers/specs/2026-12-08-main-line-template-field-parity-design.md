# Main Line material template field parity

Status: Implemented and verified under approved Mode A.

## Goal
The template downloaded inside a specific Main Line's Material Configuration must contain ready-to-fill technical fields matching that Main Line's material-item screen, including applicable material-type specifications.

## Current behavior and evidence
- `MaterialWorkbookPanel.tsx` obtains the selected Main Line's export data, then invokes `createMaterialWorkbookBuffer` with `includeItems=false` for Download template.
- That generator currently creates one generic M-001 technical block with 15 fixed fields. It does not prepare editable blocks from the Main Line's material types or their additional specification definitions.
- Backend `exportSpecificationReferences` provides references for types used by that Main Line, but the template primarily presents those definitions in Specification Master rather than ready-to-fill entries.
- The material screen now displays 12 fixed technical fields after removal of Product Model, Product Code and Technical Datasheet. New templates still prepare those three removed controls, so field parity is missing.

## Requirements
1. Main Line Download template must prepare technical specification entries matching its material-item screen: Length, Width, Height, Thickness, Diameter, Weight, Technical Rating, Warranty Period, Colour, Finish, Material Grade and Material Composition. Include units for measurement fields.
2. Prepare applicable additional material-type specification entries using the same definition-selection rules as the material form, scoped by category/type and stable identifiers. Do not merge different types into one generic field set or include unrelated Main Lines' definitions.
3. When the Main Line has multiple configured material types, provide clearly linked blank material rows and corresponding specification blocks for those types. Retain category/type context and the Material Row ID relationship. Do not mark these as updates to existing materials or copy saved values into a new-item template.
4. For a Main Line with no configured types, include the 12 common technical fields. The existing type-filter option can supply additional fields when a category/type is chosen; do not guess a material type or fetch unrelated definitions.
5. Field labels, units, required status and allowed choices must match the form. Keep stable field keys for import and make human-readable labels available in the prepared field cells' notes and Specification Master.
6. Do not include Product Model, Product Code or Technical Datasheet in newly prepared template field blocks. Preserve older workbook import compatibility and saved product data; do not delete legacy values from existing records or silently discard them in saved-item exports.
7. Upload must map each technical value to its linked material under the selected Main Line. Catalogue imports retain Main Basket → Sub Basket → Main Line mapping. Blank template scaffolding must not create records or clear existing values.

## Scope and non-goals
Change template generation and only the supporting reference data needed for parity. Retain existing workbook sheets, import preview/apply flow, permissions, version checks, saved-item export compatibility and catalogue hierarchy handling. No changes to the material screen, Super Admin Configuration, pricing, approvals or unrelated UI. No migrations, new dependencies or live imports.

## Assumptions and decisions
Retain the existing Material Configuration and linked Material Specifications worksheets rather than duplicating fields in two editable locations. “Specific Main Line” means its configured material category/type definitions, not every specification in the global catalogue. No additional product decision is required.

## Risks and acceptance criteria
- Test the actual Main Line Download template button through the generated XLSX, not only a standalone generator fixture.
- Two Main Lines with different material types generate the correct separate technical field sets; multiple types within one line remain separately linked.
- A blank Main Line still gets the common 12 fields; selected-type templates include their applicable additional fields.
- Removed product controls are absent from new template entries, while legacy imports and stored product values remain compatible.
- Filling measurement, text and an additional type field survives parse, preview/apply and reopening the correct material. Invalid linkage and incomplete required values produce explicit errors.
- Untouched blank template scaffolding has no persistence effect.
- Run focused frontend/backend tests proportionate to changed paths, typecheck/build, and inspect a workbook captured from the download action. No live customer data is required.
