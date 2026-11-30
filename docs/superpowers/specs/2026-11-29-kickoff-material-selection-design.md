# Client kickoff: Main Line material selection

Date: 2026-11-29
Status: Approved and implemented on 2026-11-30 in Mode A. Targeted checks and builds passed; full-suite baseline failures and verification limits are recorded in the [task plan](../plans/2026-11-29-kickoff-material-selection.md).

## Goal and confirmed interpretation

At Client kickoff, automatically show eligible project Main Lines to the assigned Designer. The Designer offers exactly two saved material options, uploads an image for each, and sends them to the project Client. The Client views the images and finalizes exactly one option per project item.

The user clarified that materials saved against a Main Line belong to that same Main Line. Resolve options using that stable Main Line ID; do not introduce cross-Main-Line links or a project-wide material catalogue picker.

## Current behavior and evidence

- Overview saves `selectionNeeded`, but its OpenAPI description explicitly says it is configuration metadata with no selection/workflow effect. See `shared/knowledge/knowledgeSectionPayload.ts`, `KnowledgeOverviewPanel.tsx` and `backend/src/openapi/ai-estimator-knowledge.ts`.
- The Design question is `designRules.answers.physicalSampleApproval`. `shared/knowledge/designRules.ts` currently describes a Physical Selection Sheet requirement before design submission, with reasoned deferral available.
- `backend/src/domain/design-requirements.ts` projects per-estimate-line requirements from Design answers. It does not read `selectionNeeded` or material options.
- `design-requirements.service.ts` currently permits the assigned Designer to approve the physical-sample requirement. Clients only see `clientFinishApproval`. These generic actions cannot enforce a one-of-two material choice.
- `design-requirements-mongo.ts` derives stable estimate-line/Main-Line identities and assigned actors. `resolveCurrentMainLineDesignRules` reads the latest saved draft, otherwise active revision, but currently loads only the Design section.
- `AiEstimatorKnowledgeRevision.materialItems` stores stable-ID material rows; legacy `material` normalizes to a single row. Category-only switches preserve those rows. The Configuration workspace shows only Mode for Material category, so the new workflow must not assume every Main Line exposes Overview and Design simultaneously or change its category automatically.
- `ProjectWorkflowPanel`, `WorkflowStageActions` and `ProjectDesignRequirementsPanel` already support Designer/Client project workflow displays. Authenticated upload/storage patterns exist in upload middleware and `workflow-evidence-storage.ts`.
- The worktree was clean during initial discovery. Earlier completed Material functionality is the baseline.

## Eligibility and source of truth

1. Both saved flags must be Yes: Overview `selectionNeeded === true` and Design `physicalSampleApproval === true`. Missing flags mean No; malformed current source produces an explicit configuration issue.
2. Include only items included in the project's approved estimate scope, joined by stable estimate-line ID and Main Line ID. Show room context. Two rooms using the same Main Line remain separate project-item choices; never merge by name.
3. Show eligible items automatically when Client kickoff becomes available, and keep their material-selection section reachable afterward until resolved. No manual task creation or duplicate tasks on refresh.
4. Read flags and material rows from the same Main Line's current saved draft revision when present, otherwise its saved active revision. Do not borrow another line's rows or fall back to an older revision if current values are missing.
5. An option is a saved material row, identified by Main Line ID plus material-row ID. Display its description, brand, material type and pack size. Two different saved rows may share a material-type label or differ only in brand/pack; they must have distinct IDs.
6. Resolve dropdown labels from valid saved references. Missing, removed, archived or incompatible sources are explicit issues. Fewer than two usable rows disables sending and directs the Designer to have Configuration corrected. No fabricated options or free-text material substitutes.

## Designer experience

- Add a compact **Material selections** section in the Designer project's Client kickoff view, using the established workflow styling. Keep a persistent entry to pending selections after kickoff.
- List each eligible item once with Main Line name, room and status: Needs options, Awaiting Client, Changes requested, Approved, or Configuration needs attention. Open an item to prepare its two options.
- Each option has a dropdown of that same Main Line's saved material rows, a preview of description/brand/type/pack, one required uploaded image and an optional Client-visible note. No price field or amount appears.
- Save an incomplete draft; enable **Send options to Client** only when there are exactly two distinct valid rows and both images are ready. Draft notes and images are not exposed to the Client.
- After sending, show the submitted pair readonly. A correction creates a new revision through an explicit withdrawal/revision action, never edits the already submitted snapshot. Approved rounds are readonly; a reasoned replacement request creates a new round while preserving the prior decision.
- On conflicts or upload/save failures, retain local work, show a clear retry/refresh path and never silently select another material. Uncertain retries reuse their idempotency key.

## Client experience

- The Client project screen shows **Material selections awaiting your approval**, linked from the Client kickoff view. Only published rounds for that Client's project are visible.
- Present two options together on wide screens and vertically on narrow screens: image with enlarge action, description, brand, material type, pack size and Designer's Client-visible note.
- Use a single radio group, with no default selection. **Approve selected material** requires one selected option and readable images. Clicking an image only enlarges it; it does not approve.
- The Client may request changes with a reason if neither option is suitable. This records a decision and returns the item to the Designer without choosing a material.
- Once approved, show the single chosen option, approval timestamp and readonly revision history. Hide approval/edit controls for acted rounds. Neither the Designer nor Super Admin can finalize on the Client's behalf in this feature.
- Do not expose internal Design notes, catalogue prices, stock settings, private storage references or another project's media.

## Workflow integration and compatibility

The new flow becomes the authority for physical-sample approval on items meeting both flags. Sending options does not count as approval. Client approval resolves that item's physical-sample requirement; generic Designer `approve`/`complete` calls must not bypass the choice requirement. Unrelated `clientFinishApproval`, shop drawing and other checklist obligations retain their existing behavior.

Introduce no new blocker on completing the kickoff meeting itself. Preserve the existing design-submission boundary and reasoned during-project deferral: pending selection blocks submission unless explicitly deferred under the established authorized flow. A deferral remains pending selection for Client purposes and never records a chosen material.

Existing events, published plans, signed-off work and approved estimates remain immutable. An old Designer checklist approval is retained as history but is not fabricated into a Client material choice. Existing in-progress eligible items without a recorded Client choice appear pending for future actions; do not reopen completed projects or reverse completed stages. Unaffected items retain their old checklist behavior.

Changing Configuration must not rewrite submitted images/options or prior Client approvals. Before draft save/publication, validate current source versions. If a pending round's relevant flags, same-line material identities or option content change, mark it as needing Designer review and require a new published round before approval. Unrelated price changes must not create material-selection revisions. A later Configuration edit does not silently replace an already finalized choice; any replacement requires a new explicit round. Removed estimate lines remain visible in history but cannot receive new decisions.

## Data and API impacts

Extend the project design-requirements feature with a dedicated, versioned material-selection aggregate rather than encoding option/image data in free-text checklist notes. Keep it connected to the existing requirement and submission projection, so there is one authoritative completion result.

Store project ID, approved estimate/line identity, Main Line ID, relevant configuration source token, aggregate version and ordered rounds. Each submitted round freezes two option snapshots: row ID, source revision, descriptive labels, Client-visible note and image ID/hash. Record immutable submission, withdrawal, changes-requested and approval events with actor ID, timestamp, request digest and idempotency key. Each round has at most one final Client decision and one chosen option ID; two concurrent approvals cannot both succeed.

Required authenticated API operations under the existing project workflow namespace:

- GET material-selection list/detail with role-filtered current state, source readiness, revisions and allowed actions.
- Designer draft save, image upload/removal, publish and reasoned revision/withdrawal actions, all scoped to a project item/round.
- Client approve-one or request-changes commands against a specific published round/version.
- Authenticated image reads scoped to the same authorized project and round; drafts accessible only to authorized staff.

Use runtime schemas, canonical route-operation authorization and OpenAPI inventory together. Backend services own eligibility, source freshness, assignment checks and action availability. Align memory and Mongo repository paths when extending their contracts. Commit approval, requirement resolution and audit atomically with transactional CAS; identical retries return the recorded result, conflicting retries fail safely. Published media/metadata cannot be overwritten.

## Permissions, uploads and failure behavior

| Actor | Access |
| --- | --- |
| Assigned active Designer | Read eligible project items; prepare/upload/publish/revise options; cannot approve for Client |
| Project's active Client | Read published options/images; approve one or request changes for current pending round |
| Super Admin | Existing scoped Configuration management and operation-authorized oversight; no implicit Client approval |
| Other users | No new access; preserve existing scoped read permissions without exposing draft/private data |

Use existing storage abstractions and signature validation for JPEG, PNG and WebP images, bounded by the configured upload limit. One image per option keeps the first iteration simple. Validate project/round authorization before accepting media, clean temporary files on cancellation, and compensate permanent object storage if metadata persistence fails. Keep original approved evidence while referenced by history; replacing a draft image must not delete published evidence.

Loading, empty, source-issue, unavailable-image, denied, stale and failed-save states must be explicit. Disable mutation controls when current authorization/source cannot be confirmed. Scope query keys and drafts by actor/project/item/round; clear incompatible state on project or identity changes. Refresh Client/Designer selection, workflow and requirement queries after actions. Reuse current project action surfaces to make pending items discoverable; external email/SMS delivery is outside this feature.

## Approach and constraints

Recommended: extend the existing project requirements/workflow UI with a dedicated material-round model and service. This preserves existing submission/defer rules while providing immutable option snapshots and media authorization.

Alternative: a separate standalone material approval workflow would duplicate eligibility, project access and submission status. It is not selected because it risks inconsistent completion states.

Scope is web Designer/Client workflow plus required backend/shared contracts and same-Main-Line source projection. Add contextual help under the existing Design question explaining the two-flag trigger and same-line materials. Do not redesign Configuration category navigation, change Work pricing/estimate amounts, add cross-line linking, physically certify sample delivery, automatically order stock, or add native mobile screens. Older clients must not bypass the new backend approval rule.

## Risks, rollout and recovery

- Stale Configuration or duplicate line labels can apply a choice to the wrong item: use stable IDs, relevant-source tokens and asymmetric-room tests.
- Existing checklist actions could bypass Client choice: enforce the new rule in services, not UI visibility alone.
- Retries/concurrent decisions can duplicate approvals: use CAS, immutable events and idempotency inside transactions.
- Media access can leak drafts or another project's images: authorize every read/write and test cross-project identities.
- Historical digest/approval changes can invalidate issued work: preserve original serialization and snapshots; new optional source fields must not change legacy digest behavior accidentally.

No production migration/backfill, deployment or backend restart is authorized. Derive pending rows on read without creating history. New records arise only from explicit Designer/Client actions. Rollback removes new UI entry points and disables new writes while preserving stored history/media; do not roll back to a version whose generic approval endpoint would bypass an outstanding material-selection obligation.

## Acceptance criteria

1. At kickoff, only included project lines with both flags Yes appear automatically, using the same Main Line's saved material rows; room-specific items stay distinct.
2. Fewer than two usable saved rows, duplicate row selection, missing images, removed references and stale sources prevent publication with actionable errors.
3. Designer can save drafts, upload one image per option and publish exactly two options without prices; Client cannot see drafts.
4. Client can view/enlarge both images and finalize exactly one option. Designer, unrelated Client and stale/concurrent second approval are rejected server-side.
5. Client changes requests and Designer revisions preserve old images, submitted details and decisions; acted rounds have no action controls.
6. Client choice resolves the matching physical-sample requirement; generic checklist actions cannot bypass it. Existing submission/deferral rules and unrelated workflows retain their behavior.
7. Current internal sources refresh from latest saved draft/active by stable ID; submitted and approved snapshots, approved estimate amounts and past workflow events remain unchanged.
8. Upload validation, cleanup, authorized streaming, retries and project/identity switches are verified; no personal files or live data are used in tests.
9. Focused domain/service/API, memory/Mongo parity and replica-set concurrency tests pass, including two unequal projects, two rooms and two material rows. Rendered Designer/Client tests, desktop/mobile browser and accessibility checks, typechecks/builds and diff hygiene pass.

## Assumptions and open decisions

Assumptions for approval: both flags are required; each included estimate line/room gets its own decision; two options means two distinct saved rows rather than necessarily two distinct material-type labels; kickoff surfaces the task without adding a new meeting-completion gate; existing reasoned deferral remains available. These follow the requested flow and existing workflow boundaries. No unresolved data-linking decision remains after the user's clarification.
