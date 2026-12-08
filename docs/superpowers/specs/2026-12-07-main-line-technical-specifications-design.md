# Main Line specification technical details

Status: Implemented and verified; see the corresponding implementation plan for evidence.

## Goal and scope

Add the fields in `/Users/murthy/Downloads/material_specifications.pdf` inside the existing Add/Edit Specification side panel reached through Main Basket → Sub Basket → Main Line. Use a compact **Technical Specifications** section with existing Lisno form controls. No separate page, new navigation, or surrounding UI redesign.

Location assumption: “inside specification” means the Main Line Specification side panel, not the separate material-type specification-definition dialog. This specification makes that interpretation explicit for approval.

## Current behavior and evidence

- `frontend/src/features/ai-estimator-knowledge/KnowledgeSpecificationBuilder.tsx` renders the existing Specification ContextPanel with item name, brands and brief description, using Done followed by Save Mode.
- `KnowledgeModePanel.tsx` embeds that builder for the selected Main Line. `KnowledgeSectionEditor.tsx` also uses the shared builder.
- `shared/knowledge/knowledgeSpecificationConfiguration.ts` parses and serializes specification entries; technical fields must survive these transformations and backend validation.
- `KnowledgeMaterialModePanel.tsx` separately contains a Technical Specifications heading for dynamic material-type fields. This is a distinct editor and will not be redesigned or replaced by this change.
- The supplied PDF is one table of 15 field names, component types and illustrative examples. It does not define mandatory fields, dropdown option inventories or new approval workflows.

## Fields

| Field | Control | Example hint |
| --- | --- | --- |
| Length | Number and unit | 1200 mm |
| Width | Number and unit | 600 mm |
| Height | Number and unit | 750 mm |
| Thickness | Number and unit | 18 mm |
| Diameter | Number and unit | 20 mm |
| Weight | Number and unit | 25 kg |
| Colour | Editable dropdown | Grey |
| Finish | Editable dropdown | Matte |
| Material Grade | Editable dropdown | Grade A |
| Material Composition | Text | Hardwood |
| Product Model | Text | Model XYZ |
| Product Code | Text | ABC-001 |
| Technical Rating | Number and unit | 230 V |
| Warranty Period | Number and unit | 5 Years |
| Technical Datasheet | File upload | PDF |

Use existing compatible saved options where available. Editable dropdowns allow an actual value without inventing a fixed business taxonomy. Composition uses the PDF's permitted text option. Units stay attached to each numeric value; no automatic conversions. Examples are hints only.

## Behavior and persistence

- Fields are optional because the PDF establishes no required-field rules; existing specifications remain valid without them.
- A provided numeric value must be finite and non-negative and have a unit. Unit-only incomplete pairs show a field error. Text is trimmed and bounded, with matching server validation.
- Store typed technical details on the individual specification entry under its stable ID and existing Main Line/revision context. Do not join by displayed names or share values unintentionally across Main Lines, specifications or tiers.
- Preserve current draft, Done, Save Mode, discard and read-only behavior. Reopening a saved specification shows its saved technical details. Existing name, brands, description and pricing references remain intact.
- Copy-existing-specification behavior copies technical field values consistently; retained file references must remain valid for the same authorized Main Line. Cross-line file references are rejected.
- Datasheet uses authenticated upload/download, opaque attachment IDs and Main Line ownership checks. Reuse compatible storage infrastructure, enforce PDF signature/type and existing size limits, display filename and a view/download action. Do not store public URLs or file bytes in specification JSON.
- Backend contracts/validation and shared serialization accept the optional technical object without weakening unknown-field or attachment ownership validation. Preserve legacy entries without rewriting them.

## UI constraints and non-goals

- Compact two-column form on wide panels, one column on narrow screens, existing labels/focus/error styles and an accessible upload button.
- No new dashboard, master-management workflow, material mode change, pricing formula, approval requirement, estimate/client amount change, bulk import or migration.
- No automatic PDF import: the document defines fields to implement, not sample records to create.
- No changes to the separate Material Configuration technical-specification engine or unrelated screens.

## Risks and verification

Primary risks are serializer field loss, accidental sharing between records, attachment permission mismatch and impact on existing draft/copy behavior. Verify:

1. All 15 fields appear in the existing specification side panel and save/reopen correctly.
2. Two different specifications/Main Lines retain independent values and file ownership.
3. Blank technical fields preserve existing entries; malformed pairs and invalid uploads show useful errors.
4. Existing name/brand/description, pricing references, copy, discard and read-only behavior still work.
5. Authenticated PDF view/download works; unauthorized or wrong-Main-Line attachments fail.
6. Rendered keyboard and narrow-width checks, focused frontend/backend regressions, typechecks, builds and diff hygiene pass.

No live data changes, seeding, backfill, deployment or service restart are included. No new dependencies are expected. There are no additional workflow decisions; dropdown values remain user-enterable because the PDF supplies examples rather than exhaustive choices.
