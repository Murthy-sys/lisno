# Compact material selection rows

Date: 2026-11-30
Status: Approved and implemented in Mode A; scoped verification complete. See matching task plan for evidence and limitations.

## Goal

Simplify Designer and Client material selections to compact rows with inline images and actions. Add no unnecessary UI content.

## Current behavior

`ProjectMaterialSelectionsPanel.tsx` uses expandable Main Lines and a separate add picker. `MaterialSelectionDetail.tsx` repeats saved material details in large upload cards. `MaterialSelectionImage.tsx` already provides authenticated image loading and a popup, but uses a large preview and separate Enlarge button. Existing candidate filtering already excludes listed selection IDs.

## Requested layout

- One visible row per existing Main Line/room selection: **Item name | Upload Option 1 + thumbnail | Upload Option 2 + thumbnail | action/status**.
- Keep each linked material's name next to its option so the uploaded image is identifiable. Remove duplicated saved-material summaries, large placeholders, and pack-size/MOQ descriptions from the normal row.
- Clicking a thumbnail opens the existing image popup. Each upload button opens the file picker; replacing an image uses the same compact control.
- Client rows show the two thumbnails with radio buttons beside them and an Approve action. The Client selects exactly one option. Approved rows show the result read-only.
- Place **Add Main Line** as a dropdown in the top-right corner. Choosing an available entry adds it through the existing API. Exclude automatically populated and manually added entries using stable selection IDs; distinguish eligible same-name items by room.
- Keep all rows directly visible. On narrow screens, wrap controls within the same item grouping without horizontal overflow.

## Scope and assumptions

This is a frontend presentation change. “Item” means the current Main Line/room selection, retaining two material alternatives and one Client approval per selection. Exactly two saved materials remain automatic; where more exist, retain only the compact controls necessary to choose two. No new explanatory sections, fields, dependencies, backend/API changes, or data migration.

Preserve existing upload validation, image confirmation when bindings change, retries, authorization, source/version checks, send action, immutable approvals, and revision history. Secondary existing revision/change actions stay in a compact disclosure; errors appear only when relevant. Preserve manual additions and incomplete-material handling.

## Acceptance and verification

1. Designer rows contain item name, two upload controls, adjacent thumbnails, and the existing send/status action without duplicate material summaries.
2. Thumbnail popup works with mouse and keyboard, Escape closes it, and focus returns to the thumbnail.
3. Client radios permit one choice; approval stays disabled until a choice and loaded images are available. Approved items remain read-only.
4. Top-right dropdown excludes listed IDs, adds once, and preserves existing error/retry handling.
5. Desktop/mobile rendered checks and focused workflow tests pass, followed by frontend typecheck/build and diff hygiene.

Risks are limited to accidentally dropping existing guards during layout changes or breaking keyboard/focus behavior. Extend the existing components and controls; do not rewrite workflow logic. No open product decisions under the row interpretation above.
