# Two image options for each material row

Date: 2026-11-30
Status: Approved and implemented in Mode A; verification evidence is recorded in the companion task plan.

## Goal

Correct the Designer selection layout so every saved material item has its own two image options. Keep the UI simple.

```
Material selections                       [Add Main Line ▾]

POP false ceiling · Kitchen
Laminate   [Upload Option 1] [thumb]   [Upload Option 2] [thumb]
ACR        [Upload Option 1] [thumb]   [Upload Option 2] [thumb]
```

## Current behavior and evidence

- `MaterialSelectionDetail.tsx` renders one Main Line pair, with a different material assigned to each option.
- `contracts/material-selections.ts` and the domain/service store two options and one selected option per Main Line round. Configured preparation requires two distinct material IDs.
- `material-selection-requirements.ts` derives completion from that Main Line's latest round.
- `ProjectMaterialSelectionsPanel.tsx` uses a native select and displays a pending count beside it.

Therefore two images for every material requires a focused backend/contract adjustment as well as the layout correction. Adding more upload buttons alone would attach images to the wrong approval scope.

## Requirements

1. Keep Main Line and room as a compact group heading. Under it, list every saved material item from that exact Main Line, one row each. Lead with its material type name. Use brand/description only to distinguish rows with the same type; do not merge distinct saved IDs by label.
2. Every row has Upload Option 1 and Upload Option 2. Each button has its own adjacent thumbnail after upload. Thumbnail click opens the existing accessible image popup.
3. Offer both images for the same saved material item. Remove the previous requirement to choose two different materials for a Main Line. One saved material can have its own two-image pair; three saved materials produce three rows.
4. Retain the existing send action at the row level. Client sees submitted rows, selects one of that row's two images using radio buttons, and approves that row. Choices for different material rows are independent. Approved rows are read-only.
5. Keep Add Main Line in the top-right corner, using a Tailwind-styled button/dropdown with a visible downward indicator rather than the browser-native select. Exclude already listed automatic/manual Main Line selection IDs. Preserve room distinctions, loading/error handling, keyboard operation, single-flight add and exact retry behavior.
6. Remove the Designer header pending count. Add no explanatory panels, large placeholders, price fields or new notes fields. Keep existing secondary actions and history collapsed. Wrap rows cleanly on mobile.

## Scope, data and compatibility

- Interpret a material row as one saved Material item, identified by its stable item ID, within the project's approved estimate line/Main Line/room. Two entries with the same material-type label remain distinct records.
- Extend selection persistence/API to retain separate image pairs, status, versions and approval/revision history per material row. Freeze exact additive shapes in the task plan. Maintain memory/Mongo parity and route-operation/OpenAPI coverage for affected endpoints.
- Preserve both automatic eligibility flags, latest saved Configuration source, approved-estimate membership and existing manual Main Line additions. Manually added Main Lines with no saved materials retain their existing single generic two-image row. Automatic missing/invalid materials show a concise correction state. No price dependency.
- Required Main Lines complete when all their applicable material rows are approved. Optional manual additions create no new design-submission blocker. Preserve reasoned deferral and signoff behavior.
- Existing submitted/approved Main Line rounds remain immutable and readable in history; do not reinterpret one old approval as multiple material approvals. Existing approved legacy rounds remain honored until an explicit revision. Pending submitted legacy rounds retain their original review/withdraw path; new preparation after withdrawal/revision uses separate material rows.
- Existing draft images must not be silently copied into new per-material pairs. Preserve them as prior evidence when starting the corrected preparation through an explicit mutation. No data backfill or destructive migration.
- Retain authenticated image access, type validation, compensating cleanup, actor permissions, source fencing, CAS/idempotency, explicit confirmation of changed bindings and safe retained-file retries. Client cannot see private drafts or change material bindings.

## Non-goals and constraints

No Configuration-editor redesign, procurement changes, unrelated features, new dependencies, backend service restart, deployment, or live data mutation. Reuse existing UI tokens and popup. Keep changes limited to the selection flow and its completion calculation.

## Acceptance and verification

- Two saved material rows each show two independent upload controls and up to two thumbnails; uploads cannot overwrite another row or room.
- Client radio groups and approvals are independent per row; completing one row does not complete another required row. Approved evidence remains read-only.
- Existing Main Line-level approvals and images remain readable and unchanged; new per-row preparation cannot falsely inherit their approvals.
- Styled dropdown excludes listed entries, works with keyboard, and adds once. Designer header shows no pending count.
- Focused service/route/real-Mongo and rendered frontend regressions verify identities, completion, compatibility, retries and permissions; typechecks/builds and desktop/mobile popup/accessibility checks pass.

Main risk: confusing the old Main Line-level approval with new per-material approvals. Keep explicit stable identities and separate historical evidence. No open product decisions under the per-saved-item interpretation above.
