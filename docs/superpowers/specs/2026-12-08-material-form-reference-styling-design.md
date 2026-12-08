# Material Configuration reference styling

Date: 2026-12-08
Status: Implemented and verified (Mode A)

## Goal
Restyle the existing Main Line Material Configuration form (user image 2) using the compact grouping and hierarchy in image 1. This is a presentation change.

## Evidence
- `ProcurementMaterialConfigurationPage.tsx` renders the page header, workbook toolbar and shared `KnowledgeMaterialModePanel`.
- `KnowledgeMaterialModePanel.tsx` renders a generic Mode header, another Material items heading, category/type grid, separate information fields, and a separate Brands grid with duplicate headings.
- `KnowledgeMaterialDetails.tsx` renders Material Name, SKU, Unit and Image in another three-column grid.
- `knowledge-material-mode.css` supplies shared three-column layout and basic disclosure styling; the separated grids cause unused space and misalignment in the supplied screenshot.
- Technical Specifications already uses a native disclosure. Workbook validation and Apply have recently been simplified and must remain intact.

## Visual requirements
1. Compact breadcrumb/header: Back to Main Lines, Material Configuration, current Main Line name. Preserve navigation and unsaved-change protection.
2. Align workbook actions in a compact wrapping toolbar. Use existing icon assets or small inline SVGs where helpful, without adding an icon dependency. Preserve the instructions control, type filter and compact filename/Apply state.
3. Replace generic Mode/Material items repetition with one clear heading: Add Material, Edit Material or Add Material Variant as appropriate, and a short description.
4. Give Material Information a restrained solid theme-green section header. On wide screens align Category, Type, Name, Code/SKU and Unit in one row; use two columns on medium screens and one on narrow screens. Creation controls, hints and errors remain associated with their fields.
5. Group Brands and Material Image below the primary fields. Remove duplicated Brands heading. Preserve existing brand selection/creation behavior. Style image selection as a clearly actionable upload control; retain existing attachment download/removal behavior and show a local selected-image preview where supported. Any persisted-image preview must use authenticated attachment access and clean up object URLs.
6. Restyle Technical Specifications as a matching compact expansion panel with a trailing disclosure indicator. Preserve all current fields, defaults, validation and automatic expansion for invalid inputs. Do not hardcode the reference's “12 Specifications” badge.
7. Give Description a matching section header and compact textarea. Preserve its existing maximum length; do not invent a 500-character restriction from the mockup.
8. Retain Packaging & Ordering, Stock & Delivery, save actions and saved items. Maintain consistent spacing where they meet the restyled sections.

## Constraints and non-goals
- Reuse Lisno typography, semantic colors and existing controls. Use solid section fills, restrained borders and compact spacing; no gradients, shadows, animation or unrelated redesign.
- Scope styling/markup variants to Procurement Material Configuration so shared Super Admin Configuration screens retain their current appearance and behavior.
- No API, authorization, schema, import/export mapping, financial or persistence changes.
- The reference is visual guidance. Do not restore previously removed Product Model, Product Code or Technical Datasheet inputs. Do not change upload limits to the mockup's 20 MB or add required-field rules based on its asterisks.
- Preserve current field labels where tests/accessibility rely on them unless a purely visual copy change is necessary.

## Acceptance and verification
- At wide desktop width the five primary information fields align; Brands/Image form the next compact row, without the current empty columns and repeated headings.
- At 768px and 390px, controls reflow without horizontal overflow, clipped labels or overlapping actions.
- Add/edit/variant states, dependent category/type/name selection, brand selection, image upload/removal, technical disclosure and save validation still work.
- Workbook upload and Apply remain compact and functional.
- Keyboard navigation follows reading order; inputs retain accessible labels, disclosure state and visible focus; errors remain visible.
- Run focused Material Configuration and workbook component tests, frontend typecheck/build, rendered interaction checks and browser screenshots at desktop/tablet/mobile widths. Inspect screenshots and report any unavailable runtime verification.
- Check final diff hygiene and preserve pre-existing work.

## Risks and assumptions
Shared form components have other consumers; use an explicit presentation variant or Procurement-scoped wrapper rather than global CSS changes. Existing authenticated attachment handling is authoritative. No external assets or new packages are required. Image 1 is a style reference, not authorization to add removed fields or change business rules.

## Open decisions
None. Preserve existing behavior and apply the supplied visual direction only.
