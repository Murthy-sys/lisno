# Link configured materials to Designer selections: task plan

Date: 2026-11-30
Status: Specification and plan approved; user selected Mode A. Tasks 1–6 complete; implementation and scoped integrated verification finished. Four pre-existing API-documentation test failures remain outside scope. Baseline: `/tmp/lisno-linked-selection-baseline/`.

Source of truth: [Approved specification](../specs/2026-11-30-linked-selection-materials-design.md).

## Outcome and constraints

At Client kickoff, included approved-project Main Lines with Overview Selection needed Yes and Design Physical sample approval Yes show their own saved Material items. Exactly two selectable materials prefill the two options; larger lists require choosing two. Upload images directly against those materials, then let the Client choose one. Preserve all saved rows in the Designer view, explicitly showing incomplete records. No price dependency, material dropdowns, per-option Client notes or preliminary Save draft.

Maintain approved-estimate scope, stable Main Line/material/room identity, strict role checks, immutable submitted history, CAS/idempotency, source fencing, private images, cleanup and optional-manual-selection behavior. No Configuration editor changes, dependency/lockfile changes, live migration/backfill, backend restart, commits or deployment.

## Ownership and dependencies

| Task | Owner in Mode A | Depends on | Acceptance criteria |
| --- | --- | --- | --- |
| 1. Baseline and shared contract | Primary | Execution mode selected | AC1–AC8 |
| 2. Current material projection | Backend implementer | 1 | AC1–AC3, AC5–AC6 |
| 3. Linked draft lifecycle and API | Backend implementer | 2 | AC4–AC7 |
| 4. Simple Designer/Client UI | Frontend implementer | 1 | AC1–AC4, AC6–AC8 |
| 5. Integrated integrity review | Primary and read-only integrity reviewer | 3,4 | AC1–AC8 |
| 6. Final verification and handoff | Primary and verification runner | 5 | AC1–AC8 |

Backend owns `backend/` except the public contract. Frontend owns `frontend/` and narrowly affected fixtures. Primary owns `backend/src/contracts/material-selections.ts`, `shared/projects/materialSelections.ts`, documents, contract reconciliation and browser QA. No overlapping writers. Tasks 2–3 are sequential; task 4 can proceed alongside them after task 1 freezes types/API behavior. Only one parent task is in progress at a time. In Mode B, the primary performs every task inline.

## Task 1: Capture baseline and freeze the additive contract

- Capture initial dirty paths, tracked diff and current target contents including untracked files. Earlier approved features are still dirty; preserve them and compare this correction against its own baseline.
- Reconcile current source/service/UI with the specification, including manual-add initialization, draft conversion, requirement digests and legacy deferral fallback.
- Preserve existing catalogue and image-only public/stored semantics. Add a distinct `configured` round mode rather than silently redefining either historical mode.
- Add an internal-view collection of all configured Material rows with stable ID, nullable description/brand/type/pack size/MOQ, selectable state and issues. Do not expose prices or hide incomplete rows. Keep the existing legacy `availableMaterials` shape and token interpretation intact.
- Add a configured-material snapshot to options in the new mode, carrying material ID, description, brand, type, nullable pack size and MOQ. Existing option fields and historical records remain readable unchanged. Use an additive optional property rather than weakening legacy snapshot types or fabricating missing metadata.
- Detail exposes backend-authoritative preparation mode and a preparation source token separately from any historical/current-round token. The new token describes the current configured candidate set; linked-round tokens describe the selected pair and relevant source identity. Neither includes prices or unrelated delivery/stock settings. Sort canonical token inputs by stable ID, not displayed order.
- Add `configure_materials` to available actions and one strict operation:

  `PUT /api/v1/projects/:projectId/material-selections/:selectionId/configured-draft`

  Request: existing expectedVersion/sourceToken/idempotencyKey plus exactly two distinct option slots, each with a same-line materialItemId. Optional explicit image-retention confirmations identify the existing image ID for that slot. The sourceToken is the current preparation token. No client-supplied metadata, ownership, status, price or arbitrary image reference is accepted. Response: authoritative detail with current round, version, mode and source tokens.

- This operation initializes, binds or refreshes only the current editable draft. It does not create a new revision of a submitted round. Exact same-key replay is idempotent; different stale commands conflict.
- Unchanged material/image bindings may retain their images. Changing a material binding or relevant displayed metadata clears that draft image unless the Designer explicitly confirms the same existing slot image against the new material. Unlinked existing images always require explicit confirmation before retention. Confirmation is versioned, audited and bound to the exact image/material snapshot, and cannot attach an image from another item/slot.
- The UI invokes configuration before the first upload, or from an explicit existing-image confirmation action. This is not a preliminary Save draft step. Viewing/preselecting options performs no mutation.
- Backend implementer owns runtime schemas, route-operation registration and OpenAPI for the agreed contract; communicate any naming/type refinements before frontend implementation. No material product changes without updating the approved specification.

## Task 2: Project all saved materials from the current Main Line

Affected: `repositories/material-selections-mongo.ts`, `domain/material-selections.ts`, shared source types/adapters as needed, source/replica tests.

- Keep the two automatic flags, immutable approved-estimate scope and latest saved draft/active revision rule unchanged.
- Resolve material records only from that exact Main Line, by stable ID. Return all rows and their issues, including unresolved brand/type or missing details, without falling back to another Main Line or older revision.
- Selectability requires stable ID, description, resolvable brand and material type. Missing price, pack size, MOQ, lead time, delivery checks and stock-check settings do not make an otherwise identifiable material disappear. Missing pack size/MOQ remain explicit nulls in presentation/snapshots.
- Keep catalogue-compatible projections/digests separate from new configured projections/digests. Malformed legacy data must produce explicit issues without inventing IDs or silently discarding legitimate rows.
- Preserve room-specific selection identity and manual membership. Automatic eligible items with fewer than two selectable materials show a preparation issue. A manually added item with truly no saved material rows retains image-only preparation; partially configured or unusable saved lists do not silently fall back to blank choices.
- Backend actions enforce the preparation mode. Existing automatic image-only drafts cannot bypass required configured linking by using the old upload/publish routes. Existing submitted image-only rounds retain their original decision semantics.
- Verify all four flag combinations; 0,1,2,3+ rows; duplicate names/different IDs; different rooms; missing price; unresolved references; row reorder; selected versus unrelated material edits; current draft versus active revision; approved-snapshot scope.

## Task 3: Implement linked drafts, decisions and compatibility

Affected: Material service/domain/repositories, requirements integration, routes, canonical registry/OpenAPI and focused backend tests.

- Implement configured-draft within existing authorization/source-fenced transactions and append-only audit/history. Scope to assigned active Designer, project stage, current approved membership and current version.
- Resolve both material snapshots server-side. Reject duplicate choices, wrong project/Main Line material IDs, invalid rows, stale preparation token/version, unsupported image confirmation and extra fields.
- Return initialized draft/version/round token for the immediately following existing image upload. Preserve signature/type/size checks, authenticated image reads, idempotent upload replay and compensating cleanup.
- Publish configured rounds only when both distinct bindings are current and both images are readable. Client can explicitly approve one; race/duplicate decisions remain deterministic and atomic. Client cannot change bindings or see private configuration candidates/drafts.
- On relevant source changes, require explicit refresh of the linked draft. Changes to chosen material labels/metadata must not silently relabel images. Reordering rows, missing prices and price-only changes do not invalidate a matching pair.
- Keep absent stored mode as legacy catalogue. Old draft endpoints cannot overwrite configured mode or bypass current preparation rules. Previously submitted catalogue/image-only/configured snapshots remain immutable through decisions/revisions and source changes.
- New revisions use current configured preparation where saved rows exist. Do not copy old unlinked evidence into new material bindings implicitly. Preserve old images while referenced by any historical round; clean only unreferenced draft storage.
- Preserve manual-add replay/deduplication and optional versus required workflow behavior. Keep requirement source digests round/mode-aware and retain legacy pre-round deferrals until a genuine source/round change; merely viewing configured choices does not reset them.
- Update repository invariants consistently for memory and Mongo; no data migration. Test actual Mongo concurrent configuration, competing decisions, source changes and audit rollback. Use asymmetric projects/identities.
- Register and document the new route and additive DTO fields; verify the route inventory delta of one. Do not fix unrelated global API-doc baseline failures.

## Task 4: Render the linked material choices with direct uploads

Affected: `MaterialSelectionDetail.tsx`, panel/API/types, scoped CSS, tests and minimal affected query fixtures.

- Show Main Line/room once, then the configured material list using simple rows. Display description, brand/type, pack size and MOQ where useful; explicit missing states. No prices.
- With exactly two selectable materials, prefill the two option slots without writing. With more, require selecting two distinct rows; maintain stable slot bindings by ID and never reorder uploaded options because catalogue order changed.
- Show each chosen material beside its direct image upload. On first upload, configure the pair, then upload using the returned version/token. Serialize writes, retain files after recoverable failures, and reuse exact uncertain command keys.
- Existing unlinked uploaded images remain visibly unlinked until the Designer explicitly confirms each displayed image/material association or replaces the image. Keep this confirmation concise and distinct from Client approval. Do not add a general Save draft step.
- Incomplete configured lists show all rows plus clear missing-options guidance. The manual-add picker remains; manually added lines without saved materials retain the simple two-image fallback.
- Send only after valid current bindings and both images load. Client sees exactly two submitted snapshots/images and selects one. Preserve legacy rendering, approved read-only states, history, enlargement/focus and reasoned changes/revisions.
- Invalidate/update all affected selection/candidate/workflow/requirement queries after mutation. Reject mismatched identity responses and clear private content on access loss or project/identity changes.
- Reuse current neutral/olive square-border styles, explicit buttons and expansion indicators. Mobile rows stack; long descriptions/brands/pack sizes wrap. No new dependencies, icons, global styles or animation.
- Tests cover prefill without mutation, 3+ choice, first-upload command sequencing, exact retry after configuration succeeds, explicit retained-image confirmation, no implicit rebinding, stale responses, missing price, incomplete records, Client one-choice and permission loss.

## Task 5: Integrated review

After backend/frontend writers finish, review the incremental baseline diff and every acceptance criterion. In Mode A, use a read-only integrity reviewer; in Mode B, perform the equivalent review inline.

Focus on same-line identity, all-row visibility, mode/token compatibility, selected material/image association, old-client bypasses, immutable history, source/assignment races, retry digests, storage retention/cleanup, manual optional requirements and no extra deferral resets. Resolve findings, rerun affected regressions and freeze writers before final verification.

## Task 6: Verification and handoff

Start focused; use bounded workers to avoid the prior simultaneous Mongo fixture overload.

```sh
cd backend
npm test -- tests/material-selections.test.ts tests/material-selections-routes.test.ts tests/material-selections.replica-set.test.ts tests/design-requirements.test.ts tests/design-requirements.replica-set.test.ts tests/route-operation-registry.test.ts tests/quotation-openapi.test.ts --maxWorkers=2
npm test -- tests/api-docs.test.ts tests/design-signoff.test.ts tests/design-signoff.replica-set.test.ts --maxWorkers=2
npm run typecheck
npm run build

cd ../frontend
npm test -- src/features/workflow/ProjectMaterialSelectionsPanel.test.tsx src/features/workflow/materialSelectionsApi.test.ts src/features/workflow/ProjectDesignRequirementsPanel.test.tsx src/features/workflow/ProjectWorkflowPanel.test.tsx --maxWorkers=2
npm run typecheck
npm run build

cd ..
git diff --check
git status --short
```

- Extend named suites or add narrowly scoped suites as needed. Run real isolated replica-set tests for changed transactional paths; no user's database writes or backend restart.
- Trace AC1–3 to source plus rendered prefill/list tests, AC4–6 to lifecycle/HTTP/replica/Client/history tests, AC7 to requirements/signoff tests, and AC8 to integrated build/browser/hygiene checks.
- Real-browser QA with synthetic APIs and real components: desktop and narrow mobile; two saved POP Gypsum materials including one with no price; more than two options; incomplete/empty lists; direct upload/retry/send; explicit existing-image confirmation; Client single choice and legacy history. Check focus, keyboard, accessible names, contrast, overflow, loading/errors and denied access.
- Compare four known API-doc baseline failures by failure identity rather than claiming the entire suite passed. Full repository suites are not automatically repeated unless changed callgraph/regressions justify it. No lint script exists.
- Capture exact command results, review outcomes and screenshots/harness under temporary locations. Stop task-owned preview processes, remove temporary artifacts from source, and preserve unrelated dirty paths.
- Report affected files, implemented behavior, baseline failures, unrun checks, existing build warnings, generated artifacts and local restart requirement. No migrations, dependencies, commits, live mutation or deployment.

## Approval boundary

Specification is approved. This file is the task-plan gate only. After task-plan approval, ask for execution mode A or B once. No implementation or subagents before that selection.


## Frozen contract and execution record

- Baseline captured before writers: `/tmp/lisno-linked-selection-baseline/` (status, tracked diff and source/test archive).
- Public types: `MaterialSelectionConfiguredRow`, `MaterialSelectionConfiguredSnapshot`, `MaterialSelectionConfigureCommand` exported through the existing shared re-export.
- Detail fields: `configuredMaterials`, `preparationMode` (`configured`, `image_only` or null), `preparationSourceToken` (nullable). Client responses omit private preparation data with empty/null fields.
- New optional option snapshot: `configuredMaterial`. Legacy `material` fields unchanged. Round mode `configured`; available action `configure_materials`.
- `PUT .../:selectionId/configured-draft` accepts base command plus two `{ id, materialItemId, retainImageId? }` slots. Explicit retention identifies the existing image for that same slot. Backend revalidates all membership/metadata.
- Backend/frontend ownership follows the table above; both implementation slices started after contract freeze. Primary owns integration and browser verification.


### Integrated review and browser evidence

- Frontend initial frozen checks: 77 focused tests, typecheck and build passed; existing large-chunk warning remains.
- Backend initial frozen checks: 141 focused tests passed across seven suites after updating route-count/fixture assertions. Adjacent checks: 95 passed and four known API-doc baseline failures (Mode default, Knowledge required list, global route count, Knowledge route count).
- Integrity review found two issues requiring correction before final verification: legacy catalogue draft endpoints could bypass configured image confirmation; configure replay could return a different current pair and the UI could upload a retained file against that pair. Assigned to backend/frontend owners respectively with focused regressions.
- Real-browser synthetic API checks: automatic two-material prefill with no view mutation, choosing two of three, no-price material display, missing/incomplete lists, direct upload/send/Client one-choice approval, explicit existing-image confirmation and exact command retry passed.
- Desktop1440, mobile320 material list and mobile390 approved Client views had no horizontal overflow and zero axe WCAG2A/2AA/2.1AA violations. Final screenshots reviewed. Browser evidence is synthetic; no live project data verification or existing service restart.
- Temporary browser evidence destination: `/tmp/lisno-linked-materials-qa/`.


### Review closure

- Both confirmed findings are resolved and re-reviewed with no remaining confirmed defects.
- Legacy editable catalogue rounds now require configured binding; submitted legacy records remain immutable and readable.
- Follow-up uploads validate the captured pair, metadata snapshots, preparation token, expected version and round after configure replay. Five rendered drift cases preserve the file and stop upload.
- Independent final verifier reran focused backend143/143 and frontend82/82 successfully after both fixes.
- Final browser recheck confirmed first upload, second upload, send and Client visibility after the replay guard. Task-owned browser and port4191 preview stopped; temporary harness/screenshots/logs moved to `/tmp/lisno-linked-materials-qa/`.


### Final verification and handoff

| Check | Result |
| --- | --- |
| Backend seven focused suites (exact command in Task6) | 143 passed; real isolated replica-set coverage included |
| Frontend four focused suites (exact command in Task6) | 82 passed |
| Adjacent API-docs/design-signoff suites | 95 passed; 4 known API-documentation baseline failures |
| Backend `npm run typecheck` / `npm run build` | Passed |
| Frontend `npm run typecheck` / `npm run build` | Passed; existing >500kB chunk warning |
| `git diff --check` | Passed |
| Integrity review | Both findings fixed and re-reviewed; no remaining confirmed defects |
| Browser | Desktop/mobile rendering, upload/send/Client flow, explicit confirmation, retry, overflow and accessibility checks passed with synthetic API data |

Final verifier logs and browser evidence: `/tmp/lisno-linked-materials-qa/`. Screenshots and disposable harness are under its `preview/` directory; no task preview artifacts remain in repository source. Changed implementation areas: material contracts/domain/service/repository/routes/OpenAPI/registry, Designer detail/API/choice list/scoped CSS, and focused regression fixtures/tests. Baseline comparison preserved unrelated dirty work.

AC1–3: source/replica/rendered material-list tests. AC4–6: service/HTTP/replica/image-binding/history/Client tests plus browser flow. AC7: requirements and signoff suites. AC8: typechecks/builds/responsive accessibility/hygiene and integrity review.

Unrun: complete repository test suites, live user-project browser flow, lint (no lint script). No dependency/lockfile changes, migrations/backfills, commits, deployment, or live data changes. Existing backend was not restarted; restart the local backend to load the new endpoint and guards, then refresh the Designer screen. Only the task-owned browser/preview was stopped.
