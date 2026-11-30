# Simple Main Line image selections

Date: 2026-11-30
Status: Approved and implemented in Mode A. Verification evidence and known baseline limitations are recorded in the task plan.

## Goal and confirmed direction

Simplify Designer selections to Main Lines with two image uploads, then Client approval of one image. Keep automatically captured selection items and let the Designer add other Main Lines from the project. Remove material dropdowns and per-option Client-note inputs from the new preparation flow.

The user confirmed: **keep two image options; Client chooses one**.

## Current behavior and evidence

- `material-selections-mongo.ts` reads included items from the immutable approved estimate, resolves current Configuration by Main Line ID, and includes only lines with both selection-needed and physical-sample flags enabled. It requires at least two usable saved material rows.
- `material-selections.service.ts` requires each option to reference a saved material before image upload; publication requires two distinct material IDs and images. Therefore hiding dropdowns alone cannot deliver the requested workflow.
- `MaterialSelectionDetail.tsx` exposes two material dropdowns, two Client-note inputs, Save draft, and a later image-upload step. The parent panel has no manual Main Line picker.
- Existing aggregates provide room-specific identity, version checks, immutable submitted rounds, authenticated images, idempotency, and Client-only decisions. Extend these boundaries rather than introducing a separate approval system.
- Physical-sample requirement projection currently iterates source lines. Expanding the candidate source must not accidentally turn every project item into a mandatory requirement.

## Designer and Client experience

### Designer

1. Automatically list the currently eligible Main Lines at Client kickoff, using the existing two-flag rule. Display the Main Line name, room, and concise status once.
2. Opening an item shows **Image option 1** and **Image option 2**, each with a clearly identifiable Upload image control, preview, and draft-only replace/remove controls.
3. Choosing an image creates/saves the draft as needed and uploads it. No preliminary Save draft click or saved-material choice is required. Show progress, successful upload state, and a clear retry for failure.
4. Enable **Send to Client** only after both distinct option slots have successfully stored, readable images. Images identify the proposed choices; no material-catalogue dependency is imposed on new image-only rounds.
5. Add **Add Main Line** above the list. Use a searchable picker of other included Main Lines in this project's approved estimate, showing room context. Include items even when Selection needed is No. Adding an item makes it persist in this project's selection list and opens its image preparation area.
6. Exclude already listed project items from the picker and prevent duplicate additions server-side. Identical Main Lines in different estimate lines/rooms remain distinct. Do not change shared Configuration flags when adding an item.
7. Remove per-option Client-note inputs, long instructions, material dropdowns, repeated material metadata, and the separate Save draft control from new preparation. Retain short reasons for withdrawal/revision because these are audit actions, not per-option Client notes.

### Client

- Show only sent selections with Main Line/room context and two enlargeable images.
- No choice is preselected. Client explicitly selects one and approves; images alone do not trigger approval.
- Keep changes requests, approved read-only state, and revision history. Drafts remain private to the assigned Designer and authorized internal viewers.

## Scope and assumptions

- “Add Main Line” means another item already included in the project's approved estimate, not an arbitrary global catalogue item or a change to quotation scope. This is an explicit assumption for approval.
- Automatic capture retains both existing flags. Manual addition can include any otherwise valid included project Main Line regardless of those flags.
- New image-only options do not require saved Material rows, brands, pack sizes, or material type labels. Configuration Material records themselves are unchanged.
- This supersedes the original requirement to choose two saved material rows for newly prepared rounds. It preserves the confirmed two-image, single-Client-choice behavior.

## State, API, and persistence impacts

- Extend the project-scoped source with addable candidates and explicit automatic/manual selection membership. Candidate reads never create state, history, uploads, or requirements.
- Add project-scoped candidate-read and manual-add operations using existing authentication, canonical route-operation registration, runtime validation, and OpenAPI conventions. Exact routes/DTOs are frozen in the subsequent task plan.
- Manual addition binds the approved estimate line, Main Line, room, and project by stable IDs; the server resolves names and ownership. Use transactional source/assignment checks, version/source tokens, idempotency, audit, and deterministic identity so retries or simultaneous adds produce one item.
- Distinguish new image-only rounds from legacy catalogue-backed rounds using an additive, backwards-compatible discriminator. Existing records without the field retain legacy interpretation. Do not silently reinterpret sent or approved evidence.
- Extend draft initialization/upload so nullable legacy material references do not prevent image-only uploads. Serialize dependent draft creation and uploads in the UI; preserve chosen files across recoverable errors and retry the same command when its result is uncertain.
- Image-only publication validates two correct slots and two stored, readable images. It must not fabricate Material IDs or allow missing-image approval. Preserve immutable submitted options, CAS decisions, audit, compensating storage cleanup, and private image streaming.
- Refresh affected list/detail, workflow, and requirement queries after additions, uploads, publication, and decisions. Server responses remain authoritative.

## Permissions and workflow invariants

| Actor | Allowed behavior |
| --- | --- |
| Assigned active Designer | Read candidates, add project items, prepare/upload/send, and reasonedly revise or withdraw within existing stage rules |
| Project Client | Read sent images; approve exactly one or request changes |
| Other authorized internal viewer | Existing scoped read access only; no new Designer or Client action privilege |
| Unrelated user or project | No candidate, draft, image, or mutation access |

- Completed projects remain read-only. Removed approved-scope items retain history but cannot accept new uploads/actions.
- Automatically required items retain their existing physical-sample submission rule. A manually added item resolves an already-existing physical-sample requirement when applicable, and must not reintroduce the duplicate generic UI.
- Manually adding an item without a physical-sample requirement does **not** introduce a new design-submission blocker. It remains a visible pending Client selection until acted on. No new kickoff-completion gate is introduced.
- Candidate enumeration must never create requirement rows for all project items. Existing deferral history and unrelated checklist behavior remain intact.
- Current internal identity/source data continues to come from latest saved Configuration draft, otherwise active, joined by stable ID. Image-only tokens exclude unused material rows and prices; changes to those values must not invalidate an image-only submission. Approved estimate money and historical submitted images remain immutable.

## Compatibility and failure handling

- Preserve existing catalogue-backed sent/approved rounds, images, labels, notes, chosen option, and events. Legacy detail may remain available in read-only history; new editors do not expose Client-note fields.
- Existing drafts can be transitioned to image-only preparation through an explicit versioned save/initialization operation; do not erase existing images or recorded values merely on page load. A new revision of a historical submitted round uses the new image-only flow while preserving the earlier round.
- Old clients must not overwrite a new image-only round using the old catalogue command shape. Validate supported round mode explicitly and return a refresh-required conflict where needed.
- Handle duplicate/concurrent add, stale source, revoked assignment, unavailable image, failed upload/storage commit, and unknown mutation results without duplicate history or abandoned user input. Reject wrong-project candidate IDs.
- Use additive schema/read compatibility; no live migration or backfill is authorized. If implementation discovers a required data rewrite, stop before executing it and document the evidence and rollback needs. Code rollback must retain new data and refuse unsupported writes safely.

## Visual direction

Compact item list with a clear Add Main Line action and simple expandable image pairs. Reuse existing typography, olive actions, neutral surfaces, and visible focus. Avoid large note forms, nested decorative cards, prices, new fonts/icons, gradients, shadows, and animation. Stack image options on mobile and keep upload/send controls distinguishable from text. Provide loading, empty, permission, conflict, uploading, error, and read-only states.

## Non-goals

No catalogue/configuration edits, new estimate lines, pricing changes, procurement changes, general Design-screen redesign, external notifications, native mobile app work, dependencies unless proven necessary, commits, deployment, production mutation, or backend restart.

## Acceptance and verification

1. Eligible Main Lines appear automatically; new preparation shows exactly two image upload areas with no material dropdowns or Client-note fields and no prerequisite Save draft step.
2. Designer can add a non-selection-needed included project line, upload images, and send it. Refresh/retry/concurrent add creates no duplicate; same-name items in different rooms remain distinct.
3. Client sees only sent options and can approve exactly one. Wrong users/projects, stale decisions, drafts, and missing/corrupt images are rejected server-side.
4. Existing catalogue-backed sent/approved history remains readable and unchanged; new revisions use the simple flow. Changes to unused Material configuration do not invalidate new image-only rounds.
5. Automatic requirements and existing manual-line requirements resolve correctly; optional additions do not create new submission blockers or duplicate generic forms.
6. Focused backend domain/service/HTTP tests plus real isolated Mongo replica tests cover new persistence, candidate scope, concurrent add/decision, rollback, idempotency, upload cleanup, and two asymmetric projects/identities. Registry/OpenAPI inventory checks cover every new route, with known baseline failures distinguished.
7. Rendered Designer/Client tests and desktop/mobile browser checks cover auto/manual items, direct upload/retry, Client choice, history, errors, focus and no overflow. Both workspace typechecks/builds and `git diff --check` pass. Broader tests follow the changed call graph; unrelated baseline failures do not justify scope expansion.

## Open decisions

None remaining for specification approval. Two images are confirmed. Project-approved-scope manual additions and the absence of new blockers for optional additions are explicit assumptions above.
