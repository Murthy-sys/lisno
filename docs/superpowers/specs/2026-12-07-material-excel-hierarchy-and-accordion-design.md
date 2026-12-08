# Material Configuration: Excel technical fields and expansion panel

Status: Implemented and verified under Mode A. See the task plan for exact evidence and verification limits.

## Goal
Make Material Configuration technical fields straightforward to fill through Excel and group the same UI fields in one compact, Lumo-styled Technical Specifications expansion panel.

## Current behavior and evidence
- `frontend/src/features/procurement/materialWorkbook.ts` provides separate Main Line and catalogue workbooks. Catalogue rows already have Main Basket, Sub Basket and Main Line columns; Main Line workbooks carry their destination ID in metadata.
- `materialWorkbookSheets.ts` lists the 15 fixed technical fields in Specification Master. A blank template currently has only headers in Material Specifications, so the editable technical fields are not immediately apparent.
- Saved specification rows join to their material through Material Row ID. Backend workbook preview/apply resolves catalogue hierarchy and persists material details through the existing material service.
- `KnowledgeMaterialModePanel.tsx` currently renders Technical Specifications as a static MaterialFormSection.

## Requirements
1. Include ready-to-fill technical specification entries in downloaded templates using the existing Material Specifications sheet and Material Row ID relationship. Use the same labels and field meanings as the form: length, width, height, thickness, diameter, weight, technical rating, warranty period, colour, finish, material grade, material composition, product model, product code and technical datasheet. Measurement entries include units.
2. Export saved values and provide blank entries for missing optional technical fields so users can update them without constructing field keys themselves. Blank entries must not clear saved values or create materials by themselves.
3. Catalogue import maps each material row by Main Basket → Sub Basket → Main Line, then links its technical rows by Material Row ID. Keep Sub Basket blank only for a direct Main Line. Missing, conflicting or ambiguous hierarchy must produce a row-level preview error, never choose another line. Preserve destination-bound Main Line imports and existing workbook compatibility.
4. Use existing brand/product association for product fields. A technical datasheet cell uses an existing authorized PDF attachment reference; Excel does not upload local file paths or embed a new upload mechanism.
5. Wrap all existing Technical Specifications form fields in one keyboard-accessible expansion panel titled **Technical Specifications**, initially collapsed. Opening it shows the current fields and brand behavior. Preserve entered values across collapse/expand; reveal the section when its validation errors need attention.
6. Reuse existing Lumo theme tokens and expansion-panel styles, compact spacing and responsive field layout. No new styling framework or dependency.

## Scope and non-goals
Only Procurement Material Configuration, its Excel template/export/import mapping and focused regression coverage. Do not add technical fields back to Super Admin Configuration. Do not change pricing, approval workflows, material type selection, finance or other sections.

## Data/API and compatibility
Reuse existing technicalDetails and product storage, workbook sheets, preview/apply checks and stable IDs. No schema migration or live data correction. Retain permissions, revision conflict checks and attachment ownership validation. Existing populated workbooks remain accepted. Template sample/link instructions must make it clear how additional material rows receive their own technical entries without importing sample data.

## Risks and verification
- Duplicate Main Line names across baskets: verify a two-basket case and ambiguous/missing paths.
- Technical rows applied to another material or brand: test distinct row IDs and brand/product selectors.
- Template blanks clearing values: test template/export round-trip, zero numeric values, optional blanks and no-op import.
- Expanded UI losing unsaved data or hiding errors: rendered toggle, keyboard, validation and narrow-width checks.
- Verify real XLSX generation → parsing → preview/apply → reload for representative measurement, text and product fields, and confirm all 15 fields are represented.

## Acceptance criteria
- Users can identify and fill every technical field in the downloaded Excel without inventing specification keys.
- Uploaded values appear under the correct basket/sub-basket/Main Line and material; invalid mapping is explicitly rejected.
- Existing values survive blank optional cells and export/import round-trips.
- Technical Specifications is a compact, accessible expansion panel matching the existing Lumo theme.
- No unrelated Configuration or workflow changes.

## Assumptions and open decisions
Use the existing multi-sheet workbook format instead of adding duplicate technical columns. The existing catalogue upload handles multi-line hierarchy mapping; destination-bound uploads remain scoped to their selected Main Line. No additional product decision is required.
