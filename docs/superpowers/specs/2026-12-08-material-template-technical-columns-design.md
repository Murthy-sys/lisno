# Material template explicit technical columns

Status: Implemented and verified under approved Mode A.

## Goal
Expose every technical field shown in the Material Configuration form as an individually named column in the main Material Configuration worksheet, and import those values into the matching material fields.

## Current behavior and evidence
- The previous template implementation prepares technical fields as rows in a separate Material Specifications worksheet using Specification / Value / Unit headers.
- `shared/knowledge/materialConfigurationWorkbook.ts` defines the existing main-sheet fields and extended headers; they do not contain the individual technical columns.
- `frontend/src/features/procurement/materialWorkbookSheets.ts` prepares the 12 common technical field rows and links them by Material Row ID.
- The user's screenshot shows that a generic Specification column does not satisfy the requested visible field layout. The preceding implementation verified the separate-sheet representation, not this column layout.

## Requirements
1. Main Line and Material Configuration catalogue templates expose these 20 columns in the main worksheet, in form order:
   Length, Length unit, Width, Width unit, Height, Height unit, Thickness, Thickness unit, Diameter, Diameter unit, Weight, Weight unit, Technical Rating, Technical Rating unit, Warranty Period, Warranty Period unit, Colour, Finish, Material Grade, Material Composition.
2. Use the existing technical field keys and validation internally. Numeric values, units and text must survive download, edit, preview, apply and reopen. Respect the form's applicable configured choices for fields such as Material Grade.
3. Populate these columns when exporting existing values wherever the material row identifies them unambiguously. Preserve existing brand-specific values and selectors; never flatten conflicting brand values into a single misleading value.
4. New templates present the common fields in the main sheet without requiring users to locate technical.* rows. Keep additional type-specific specifications on the established linked specification sheet.
5. Preserve Main Basket / Sub Basket / Main Line mapping, Main Line metadata, Material Row ID links, permissions and stale-version checks.
6. Accept existing workbook formats and historical technical rows. If both a column and a linked row provide the same technical field, accept equivalent values but report conflicting values explicitly, without silent precedence.
7. Blank optional values preserve saved data; an untouched template cannot create or clear material records. Units alone must not silently overwrite a saved measurement.
8. Continue excluding the removed Product Model, Product Code and Technical Datasheet technical controls from new templates. Preserve historical saved product data and legacy import support.

## Scope and non-goals
Scope: workbook headers, generation/export, parsing/mapping, instructions and focused regression tests. Reuse existing technical specification persistence and validation. No form redesign, main Configuration changes, new dependencies, live imports, migrations, restarts or deployment.

## Assumptions and decisions
- The screenshot requests separate visible columns in the primary material sheet; merely documenting the existing child sheet would not address the issue.
- Examples shown as placeholders in the UI are guidance, not default saved values.
- Existing brand-aware child rows remain available where necessary to preserve multiple products' distinct technical values.
- No unresolved product decision is required for this correction.

## Risks and compatibility
Header changes can break strict workbook parsing. Explicitly recognize old and new layouts. Avoid duplicate/conflicting technical sources, blank-value clears and incorrect hierarchy joins. Reuse current API payloads where possible; no database shape change is intended. Rollback is a code rollback, with existing saved data retained.

## Acceptance and verification
- Capture actual XLSX bytes from the rendered Download template action and assert all 20 named columns in the main worksheet for Main Line and catalogue templates.
- Enter all 12 values and all eight units; parse and verify preview/apply/reopen field parity on an isolated test database.
- Test two different Main Lines, applicable type-specific fields, existing exports, multi-brand preservation, legacy layouts, duplicate conflicts, invalid units/values, blanks and stale metadata.
- Run focused frontend/backend checks, affected typechecks/builds and git diff --check. No live customer data changes.
