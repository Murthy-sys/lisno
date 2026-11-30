# Link configured materials to Designer selections

Date: 2026-11-30
Status: Approved and implemented in Mode A. Scoped verification complete; see the task plan for exact results and known baseline limitations.

## Goal

When an included project Main Line has **Selection needed = Yes** in Overview and **Physical sample approval = Yes** in Design, automatically show that Main Line and its saved Material items in the Designer selection screen at Client kickoff. The Designer adds images against actual material options; the Client chooses one of two offered options.

This corrects the previous simple-image specification's removal of material linkage. Keep its simple upload interaction, manual Main Line addition, no per-option Client-note fields and no prerequisite Save draft.

## Current behavior and evidence

- `backend/src/repositories/material-selections-mongo.ts` already evaluates both flags against the latest saved draft revision, otherwise the active revision, using the Main Line's stable ID and included immutable approved-estimate scope.
- That adapter resolves saved Material rows, but filters incomplete descriptions/brands/types/pack sizes from its legacy usable-material list.
- `backend/src/services/material-selections.service.ts` returns `availableMaterials` to internal users. Its new `image_only` rounds deliberately initialize `materialItemId` and material metadata to null.
- `frontend/src/features/workflow/MaterialSelectionDetail.tsx` renders two generic upload slots without consuming `availableMaterials`.
- Therefore automatically capturing a Main Line currently does not link its saved material records to the Designer's offered options. Missing prices do not explain this image-only behavior.
- These are code findings, not verification of the user's live POP Gypsum Configuration or project flags.

## Requirements and UX

1. Automatic eligibility remains the conjunction of the two flags above. Material verification-before/after-delivery fields are separate and do not determine Designer selection eligibility.
2. Within each eligible Main Line/room, automatically load all saved Material items belonging to that same Main Line. No cross-line lookup by name or global catalogue substitutes.
3. Display a compact list with description, brand, material type, pack size and MOQ where recorded. Missing values are explicit; no prices or per-option Client-note fields.
4. Preserve the previously confirmed two-option, single-Client-choice flow. With exactly two selectable saved materials, prefill both image options automatically. With more than two, list all and let the Designer choose two through simple row controls, without material dropdowns. Do not silently choose the first two or send every item to the Client.
5. Each offered option shows its linked material description/type and relevant metadata beside its image upload. Uploading initializes/saves the chosen bindings as needed; no separate Save draft action.
6. On eligible automatic items, zero or one selectable material produces a clear missing-options state. Show all saved rows, including incomplete rows, with specific correction guidance rather than silently omitting them. Missing price, delivery verification settings, lead time or stock-check settings do not prevent selection. A stable material ID, description, resolvable brand and material type identify a selectable material; missing pack size/MOQ are shown explicitly rather than hiding it.
7. Keep Add Main Line for other included approved-estimate lines. Manually added lines use their own saved materials when available. Existing direct-image preparation remains available for manually added lines with no saved materials; partial configured lists are shown explicitly, never silently replaced with invented material entries.
8. Client sees only the two submitted material/image options and explicitly approves one. No preselected choice. Keep image enlargement, changes requests, revision reasons and read-only approved evidence.
9. Automatic required items and manual additions with an existing physical-sample requirement retain existing workflow checks. Optional manual additions create no new submission blockers.

## Data, API and compatibility

- Keep stable project, approved estimate line, room, Main Line and Material item IDs across read, upload, publication, decision and history. Same Main Line in different rooms remains distinct.
- Extend the existing project selection DTO/source projection to expose all saved material rows, nullable missing metadata and per-row usability/issues. Preserve the legacy catalogue DTO/token interpretation for existing records; freeze exact additive API shapes in the task plan.
- Persist the actual Material item ID and server-resolved metadata snapshot for each newly linked option. The server validates membership, distinctness and current selectable details; it does not trust names or metadata from the browser.
- Initialize/update linked drafts via explicit versioned, idempotent commands. Reads must not mutate drafts or create history. Keep the existing first-upload sequencing and retained-file retry.
- Link source validation to the actual current materials and relevant identity fields. Price-only or unrelated procurement-field edits must not invalidate selection. Reordering rows must not rebind an image to another material. A changed binding requires a new upload or explicit image reconfirmation; never silently relabel an existing image.
- Submitted/approved image-only and catalogue rounds retain original images, names, chosen option, actors and timestamps. No retrospective binding or rewriting of approval evidence. New revisions use the corrected material-linked preparation where saved materials exist.
- Existing editable unlinked drafts may show proposed matches but require explicit confirmation before binding already uploaded images. Mere page load cannot claim an old image represents a newly linked material.
- Material deletion or relevant metadata changes during preparation fail safely with refresh guidance. Publication/Client decisions must not approve a stale or mismatched material/image pair. Previously approved snapshots remain readable.
- Preserve source fencing, assignment checks, CAS, immutable audit/history, strict validation, duplicate prevention, image validation/private storage and compensating cleanup.

## Permissions

Assigned active Designer prepares and sends within existing project/stage scope. Only the project Client decides. Other authorized internal viewers retain read-only access. Unrelated actors/projects cannot read candidate details, drafts or images. Completed projects remain read-only. Frontend visibility follows backend available actions.

## Assumptions and decisions

- The user's “physical verification needed” refers to Design's existing physical-sample approval flag, not the two Material delivery-verification fields.
- All saved material records must be visible; only two are offered to the Client, consistent with the user's explicit earlier confirmation. Exactly two selectable records are prefilled, more than two require an explicit Designer choice.
- Main Lines remain scoped to included approved-estimate project items. This correction does not add arbitrary global Configuration lines to a project.
- Missing Material prices must not block Designer selection. This task does not change the separate Configuration form/completeness rules.

## Scope and non-goals

Scope: Material selection source projection, additive shared contracts, draft/material binding, Designer/Client rendering, affected workflow synchronization and focused tests.

Non-goals: Configuration editor redesign or price removal, procurement, financial calculations, new notification flows, general Design redesign, dependencies, live data repair/migration/backfill, backend restart, commits or deployment. Preserve existing unrelated work.

## Risks and mitigation

- Wrong material/image pairing: bind stable IDs, validate server-side, and require explicit confirmation for pre-existing unlinked uploads.
- Lost historical meaning: preserve submitted snapshots and legacy modes, never rebind history on read.
- Unintended gates: retain automatic eligibility and optional manual semantics; candidate enumeration alone creates no requirements.
- Stale/duplicate writes: preserve source tokens, version checks, idempotency and transactional audit; retain retry commands/files in UI.
- Incomplete saved records: show row-specific issues; price and unrelated procurement completeness are not selection gates.

## Acceptance criteria and verification

1. An approved-project POP Gypsum line with both flags Yes and saved Laminate/ACR items automatically displays both linked options with image uploads. A missing price does not hide ACR.
2. Each flag combination is tested independently; only Yes/Yes automatically captures the Main Line. Manual Add Main Line still works without changing Configuration flags.
3. All saved rows appear; 0/1/2/more-than-2 selectable materials produce the defined states. Duplicate names and different rooms remain distinct by ID.
4. Upload, retry, send and Client approval preserve material/image bindings; no dropdown, Client-note input or prerequisite Save draft appears.
5. Wrong-project/cross-Main-Line material IDs, duplicate choices, revoked access, stale versions/sources and missing images are rejected. Test with asymmetric projects/actors and real replica-set transactions for changed persistence paths.
6. Submitted image-only/catalogue history remains unchanged. Existing unlinked uploads are not silently rebound. Relevant material changes invalidate editable bindings safely; price-only changes do not.
7. Required-versus-optional workflow behavior, legacy deferrals and query refresh remain correct.
8. Focused backend/HTTP/source/replica and rendered frontend tests, both typechecks/builds, desktop/mobile keyboard/accessibility checks and `git diff --check` pass. Distinguish known baseline API-documentation failures. No backend restart or live mutation.

## Open decisions

None required before approval with the assumptions above. If the user intends all saved items to be sent to the Client instead of two options, that explicitly replaces the earlier two-option requirement and requires updating this specification before implementation.
