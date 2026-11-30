# Simple Main Line image selections: task plan

Date: 2026-11-30
Status: Implemented and verified in approved Mode A. Focused tests, typechecks, builds and browser checks passed; four pre-existing API-documentation failures remain, documented below.

Source of truth: [Approved specification](../specs/2026-11-30-simple-image-selection-design.md).

## Outcome and invariants

Designer sees automatically eligible project Main Lines, can add other included approved-estimate Main Lines, uploads two images directly, and sends them for the Client to choose one. New preparation has no material dropdowns, Client-note inputs, or separate Save draft step.

Preserve project/room identity, immutable approved estimate scope, Client-only choice, private drafts/images, published history, version/source checks, idempotency, transactional audit and storage cleanup. Manual additions do not edit Configuration or create submission blockers where no physical-sample requirement already exists. No migration, live-data mutation, backend restart, deployment, dependencies, or unrelated feature work.

## Ownership and execution boundaries

| Owner | Scope |
| --- | --- |
| Primary | Baseline, source interpretation, public contract in `backend/src/contracts/material-selections.ts` and `shared/projects/materialSelections.ts`, integration, documents, browser QA |
| Backend implementer | Material domain/model/repositories/source/service/routes, physical-requirement integration, route-operation registry/OpenAPI, backend regression tests |
| Frontend implementer | Material panel/detail/image/API/CSS and tests; affected workflow fixtures/query refresh only where required |
| Integrity reviewer | Read-only integrated review of scope, permissions, history, concurrency, uploads, requirements and Client behavior |
| Verification runner | Final integrated commands after writers/review finish; no product-source edits |

Capture existing dirty paths and target contents before writers start. Much of this feature is already uncommitted from prior approved tasks; preserve those changes. Keep one parent task in progress. Backend and frontend can run in parallel only after task 2 freezes the shared contract. Backend persistence/service work is a dependent slice with one owner, not overlapping writers.

## Task 1: Capture baseline and verify extension points

Owner: primary. Dependencies: task-plan approval and execution-mode choice. Acceptance: AC2–AC6.

- Capture status, full tracked diff, and untracked target contents.
- Trace approved scope for v3, v2 and legacy estimates through `material-selections-mongo.ts`; preserve existing proof/snapshot checks and source fencing.
- Identify the separation between all approved candidates, automatic items, persisted manual items, and items requiring physical approval. Candidate reads must not generate aggregates or requirements.
- Trace draft creation, source tokens, upload replay/cleanup, old catalogue PUT behavior, and Client history filtering before extending them.
- Confirm generic requirement projection and duplicate-row suppression for an explicitly added item with an existing physical requirement.
- Inspect the current UI controls and role styling; reuse the simple item list and clear olive action styling rather than add another workflow screen.

## Task 2: Freeze the shared contract and compatibility rules

Owner: primary. Depends on task 1. Acceptance: AC1–AC6.

### New project-scoped operations

All paths below are relative to `/api/v1`. Reuse existing authenticated envelopes and errors.

| Method/path | Request | Response and semantics |
| --- | --- | --- |
| `GET /projects/:projectId/material-selections/available-main-lines` | No mutation body | `MaterialSelectionCandidatesView`: `projectId`, `canAdd`, `issues`, `items`. Each candidate contains `selectionId`, `lineItemId`, `mainLineId`, `lineName`, `roomId`, `roomName`, `sourceToken`. Exclude current automatic/persisted items; assigned Designer scope only. Register this static path before `/:selectionId` |
| `POST /projects/:projectId/material-selections` | `selectionId`, `sourceToken`, `expectedVersion: 0`, `idempotencyKey` | Existing detail envelope, extended as below. Atomically add the candidate and initialize an image-only draft; exact replay returns the same aggregate. A competing add cannot create a duplicate; return an explicit conflict for a distinct stale command |
| `POST /projects/:projectId/material-selections/:selectionId/image-draft` | Existing base command: `expectedVersion`, `sourceToken`, `idempotencyKey` | Detail envelope. Initialize an automatic item's draft or explicitly transition a current legacy draft into image-only preparation. Never edit a submitted/acted round; those require the existing revise action |

### Additive types and legacy behavior

- Add round `optionMode: "catalogue" | "image_only"`. Public responses normalize it explicitly; absent stored fields mean legacy `catalogue`.
- Keep fixed option IDs `option-1` and `option-2`, opaque images, and existing nullable material fields for legacy compatibility. New image-only options need no material references; new option notes are empty. Preserve previously recorded values/images when transitioning an editable legacy draft instead of erasing them on read.
- Detail exposes authoritative `origin: "automatic" | "manual"` and `requiresPhysicalApproval: boolean`; persisted manual provenance remains auditable even if current Configuration later enables automatic capture.
- Add `initialize_images` to available actions where appropriate. Candidate view `canAdd` and item actions come from the backend; UI role checks are not enforcement.
- Existing upload/remove/read URLs and multipart field `image` remain unchanged. Existing publish/approve/request-changes/withdraw/revise actions remain; new revisions initialize image-only options.
- Existing `PUT .../:selectionId/draft` remains for valid legacy catalogue commands but rejects writes to image-only rounds. Do not let an older client change the new round's mode or options through the old payload.
- Maintain separate, explicit source-token inputs for catalogue and image-only semantics. Catalogue history retains its interpretation; image-only tokens exclude unused material configuration and prices. An initialization response supplies the current token/version needed by the subsequent upload.
- Idempotency digests bind actor, project, selection, operation and complete command. Strict validation rejects spoofed names/ownership, unsupported fields/modes and malformed image slots.

Deliverable: aligned exported types, endpoint schemas and state-transition notes before backend/frontend writers start. Routine internal naming adjustments may be reconciled centrally without changing approved behavior.

## Task 3: Extend source projection and transactional state

Owner: backend implementer. Depends on task 2. Acceptance: AC2, AC4–AC6.

Affected areas: Material domain/model, `material-selections-mongo.ts`, memory/types adapters and focused tests.

- Build candidates from included immutable approved estimate lines, not mutable draft lines or the entire catalogue. Resolve current Main Line identity from latest saved draft/active by stable ID; preserve room/line separation.
- Separate automatic eligibility from manual selection membership. Optional candidate enumeration must not add all candidates to the normal selection list or requirement projection.
- Keep image-only candidates usable without saved Material rows or valid unused brand/type data. Relevant identity/approval/source problems still fail explicitly.
- Preserve deterministic aggregate identity, add manual provenance and round-mode invariants, and align memory/Mongo behavior.
- Implement atomic manual-add and image-draft initialization/conversion with source/assignment fencing, CAS and appended audit events. Race two adds for one line and verify one aggregate. Do not duplicate an automatic item when it becomes manually requested or vice versa.
- Preserve old submitted/approved option mode, fields, images and decisions byte-for-byte. Retain history for removed-scope items but reject further preparation.

## Task 4: Implement image-only lifecycle and API protection

Owner: backend implementer. Depends on task 3. Acceptance: AC1–AC4, AC6.

Affected areas: Material service/router/OpenAPI, canonical operations and backend tests.

- Add candidate, manual-add and initialization endpoints under existing project authorization. No Super Admin or internal observer gains Client decision or Designer preparation privileges.
- Permit direct image upload into an image-only draft without `materialItemId`; retain legacy validation for catalogue rounds. Publish only with the two correct slots and readable stored images.
- Keep signature/size limits, authenticated image reads, draft privacy, upload authorization before accepting content, transactional commit checks, replay after publication, and compensating cleanup.
- Validate old-client writes against stored round mode and return a safe refresh conflict rather than corrupting a new draft.
- Maintain single Client choice and immutable revisions. Verify repeated and competing decisions, approval versus changes/withdrawal, stale source, missing images, and failed metadata/storage paths.
- Register/document the three new operations and updated DTOs. Assert the route inventory delta and request schemas without fixing unrelated baseline documentation defects.

## Task 5: Preserve requirement and submission behavior

Owner: backend implementer. Depends on tasks 3–4. Acceptance: AC5–AC6.

- Update `material-selection-requirements.ts` to consider actual selection membership and physical-approval applicability, not every available candidate.
- Automatically required items retain their physical-sample gate and existing reasoned deferral history.
- A manually added item with an existing physical-sample requirement links to that same requirement, so Client approval resolves it and the frontend does not render a duplicate generic form.
- A manually added item without such a requirement remains an optional pending selection and creates no new submission blocker.
- Preserve unrelated requirement digests, completed-project behavior, and no extra kickoff gate. Test each automatic/manual/physical-flag combination.

## Task 6: Build the simple Designer and Client flow

Owner: frontend implementer. Depends on task 2; may run alongside tasks 3–5 using agreed mocks. Acceptance: AC1–AC5, AC7.

- Present one Main Line/room row per item, concise status, two image upload areas, and Send to Client. Remove new preparation's catalogue controls, Client notes and Save draft step.
- File selection orchestrates initialization if needed, then uploads using the returned round/version/token. Serialize dependent writes, retain the selected file through recoverable failures, reuse uncertain command keys, and show truthful upload/error/disabled states. Do not initialize or convert drafts merely by viewing them.
- Add a searchable Main Line picker with room context, empty/error/retry states, clear Add action and no arbitrary catalogue/free-text creation. Refresh candidate/list caches after an add and open the returned item without duplicate UI rows.
- Keep identities scoped by actor/project/item/round; reject mismatched responses, remove protected content on access loss, and invalidate selection/workflow/requirement queries after changes.
- Client views two images and explicitly chooses one. Preserve enlarge/focus behavior, request changes and read-only history. Render legacy metadata/notes only as historical information, never new note inputs.
- Use scoped styles, visible button boundaries, neutral surfaces and compact spacing. Stack images on narrow screens, allow long Main Line/room labels, and retain keyboard/accessibility states.
- Update affected workflow/enterprise fixtures narrowly for the new candidate read; do not hide unexpected requests globally.

## Task 7: Integrated integrity review

Owner: primary and read-only integrity reviewer in Mode A. Depends on tasks 3–6. Acceptance: AC1–AC7.

- Review source membership, tokens, auto/manual deduplication, required-versus-optional semantics, backwards-compatible modes and old-client rejection.
- Review role/project isolation, active assignment revocation, draft/media confidentiality, transaction races, idempotency and storage cleanup.
- Review first-upload initialization and retry closure for stale versions, duplicate uploads, retained files and misleading success messages.
- Reconcile contracts and final diffs against baseline; resolve findings before final verification. Freeze writers afterward.

## Task 8: Verification and handoff

Owner: primary; verification runner after integrity review in Mode A. Depends on task 7. Acceptance: all criteria.

### Automated checks

Backend focused starting command:

```sh
cd backend
npm test -- tests/material-selections.test.ts tests/material-selections-routes.test.ts tests/material-selections.replica-set.test.ts tests/design-requirements.test.ts tests/design-requirements.replica-set.test.ts tests/route-operation-registry.test.ts tests/quotation-openapi.test.ts
npm run typecheck
npm run build
```

- Extend these suites or add narrowly named suites for new commands/modes. Use isolated real Mongo replica tests for concurrent add and approval, source fences and rollback; use two unequal projects and distinct Designer/Client identities.
- Verify legacy v2/v3 approval lineage, historical catalogue rounds, wrong-project candidate IDs, revoked assignment/deleted Client, missing or spoofed images, duplicate commands and mode-incompatible old-client writes.
- Run targeted `api-docs.test.ts`/authorization inventory checks and affected design-submission/signoff tests identified by the actual call graph. Compare known baseline failures rather than widening scope.

Frontend focused starting command:

```sh
cd frontend
npm test -- src/features/workflow/ProjectMaterialSelectionsPanel.test.tsx src/features/workflow/materialSelectionsApi.test.ts src/features/workflow/ProjectDesignRequirementsPanel.test.tsx src/features/workflow/ProjectWorkflowPanel.test.tsx
npm run typecheck
npm run build
```

- Add coverage for candidate search/add, first-upload initialization, no note/dropdown/Save draft controls, saved image-only revision, legacy history, stale/unknown outcomes, project switching, permission loss, and optional-versus-required task display. Run affected Client/Designer/transport suites when integration changes require them.
- Keep full repository reruns proportional to changed contracts; the specified focused, replica, integration, typecheck and build checks are required. Use bounded test workers to avoid the previously observed simultaneous-Mongo fixture overload.

### Browser and final evidence

- Use real components with synthetic fixtures for desktop/mobile automatic item upload, manual item addition, two images/send, Client choice, read-only history, revisions, errors/retry and keyboard navigation. Supplement with isolated backend HTTP/storage/replica evidence; do not restart or mutate the user's existing backend.
- Inspect screenshots, accessible names/focus, image dialog, contrast and horizontal overflow. Check loading, empty, permission and narrow-screen states. No private/user files in QA.
- Run `git diff --check`, compare changed paths to baseline, and move temporary harness/screenshots/logs outside product source. Stop only task-owned temporary processes.
- Update this plan with exact commands/results, any skipped or unrun checks, baseline failures, generated artifacts, compatibility/rollback limits and runtime restart needs. No migrations, seeds, deployment, commits, or customer communication.

Acceptance mapping: task 6 and upload tests cover AC1; source/add/concurrency tests cover AC2; authorization/media/Client tests cover AC3; round-mode and token regressions cover AC4; requirement projection tests cover AC5; replica/HTTP/inventory checks cover AC6; rendered/browser/typecheck/build/hygiene cover AC7.

## Execution choice

No product implementation or subagents before the user selects execution mode. In Mode A, bounded source/security and frontend interaction audits may run independently first; backend/frontend writers then own separate paths after the contract is settled. Integrity review precedes final verification. In Mode B, perform equivalent work inline without implementation subagents.


## Implementation evidence (2026-11-30)

Tasks 1–8 completed in approved Mode A. Final integrated evidence follows; no remaining implementation blockers.

- Shared public contract exported by `backend/src/contracts/material-selections.ts` and `shared/projects/materialSelections.ts`.
- Backend source uses separate automatic members and manual candidates from approved estimate lines. New image-only tokens exclude catalogue materials/prices; legacy catalogue tokens retain their previous digest. Stored round mode and manual origin are additive; no migration required.
- Three new operations registered and documented: candidate GET, manual-add POST, and image-draft POST. Direct uploads initialize on the first file selection, with existing authenticated storage and CAS/idempotency protections.
- UI has two image options, Add Main Line search, explicit expand/collapse affordances, and no material selects, per-option Client notes, or Save draft. Approved Client selections and previous revisions remain readable.
- Integrity review identified a legacy pre-round deferral compatibility issue. The corrected projection accepts a matching legacy digest only before initialization; tests cover preservation, changed-source invalidation and round-bound behavior. No remaining review blockers.
- Task baseline and incremental diff: `/tmp/lisno-simple-image-selection-baseline/`. Twenty-one source/test paths changed from the captured baseline; previous unrelated dirty work preserved.

Final focused commands passed:

```sh
cd backend
npm test -- tests/material-selections.test.ts tests/material-selections-routes.test.ts tests/material-selections.replica-set.test.ts tests/design-requirements.test.ts tests/design-requirements.replica-set.test.ts tests/route-operation-registry.test.ts tests/quotation-openapi.test.ts --maxWorkers=2
# 7 suites, 127 tests passed
cd ../frontend
npm test -- src/features/workflow/ProjectMaterialSelectionsPanel.test.tsx src/features/workflow/materialSelectionsApi.test.ts src/features/workflow/ProjectDesignRequirementsPanel.test.tsx src/features/workflow/ProjectWorkflowPanel.test.tsx --maxWorkers=2
# 4 suites, 66 tests passed
```

Browser validation used real components with synthetic APIs/storage in an isolated preview, not live project data. Passed first-upload initialization, two uploads/send, room search/manual addition, retained-file retry, Client choice, enlarge/Escape/focus restoration, immutable approved view, legacy revision display, keyboard picker and loading/empty/error/denied states. Desktop 1440px and mobile 390px/320px inspected; no horizontal overflow. Axe WCAG 2A/AA/2.1AA checks returned no violations for the inspected Designer and Client states. The preview/browser were stopped. Harness, screenshots and evidence are under `/tmp/lisno-simple-image-selection-qa/`.

No dependencies, lockfile changes, commits, deployments, backend restart, migrations, seeds, backfills, live-data writes or external notifications. Existing backend must be restarted by the user to load the new APIs. Full repository suites and production/live-service integration were not run; focused replica-set and HTTP tests provide persistence/API evidence. Ignored `backend/dist` and `frontend/dist` may be produced by builds.


Final adjacent checks and builds:

- `cd backend && npm test -- tests/api-docs.test.ts tests/design-signoff.test.ts tests/design-signoff.replica-set.test.ts --maxWorkers=2`: signoff 15/15 passed; API docs 80/84 passed. The same four pre-existing failures remain: Mode default enum, Knowledge schema `required: []`, stale overall route count (expected 610, now 623 including this task's three routes), and stale Knowledge count (expected 80, actual 83). Prior baseline already had these failures; no unrelated fixes made.
- `cd backend && npm run typecheck`: passed.
- `cd backend && npm run build`: passed.
- `cd frontend && npm run typecheck`: passed.
- `cd frontend && npm run build`: passed, existing large-chunk warning remains.
- `git diff --check`: passed. `git status --short` captured; no staging/commits.
- Final logs: `/tmp/lisno-simple-image-selection-verification/`. No lint script exists, so lint was not run. Full repository suites were not repeated.
