# Configuration: Multiple Material items implementation plan

Date: 2026-11-29
Status: Specification and plan approved; Mode A selected. Implemented and verified in the local worktree. All six tasks complete.

## Execution record

- Fresh baseline captured in `/tmp/lisno-material-entries-baseline/` (status, tracked target diff and source/test archive).
- Shared contract implemented: revision `materialItems`, stable-ID `itemChange` commands, a 100-item limit and a presentation-only legacy normalization helper. The deterministic legacy ID is `legacy-material`, scoped to its Main Line/revision.
- Backend and frontend are assigned non-overlapping implementation slices. Primary owns shared types/API plus narrow purchase-order digest and offline-sync compatibility updates.
- Existing Work data, earlier Material changes and other dirty-worktree features are the preserved baseline. No backend restart or live data change is included.
- Backend implementation complete with 13 Material replica-set cases and 45 route-registry/OpenAPI cases passing. Shared presentation helper preserves legacy single objects and authoritative empty arrays.
- Primary compatibility checks passed for ordinary Work, single/collection/empty retained Material digests and safe offline-sync rejection (6 targeted cases). No sync operation was executed.
- Synthetic browser interaction checks passed: two unequal brand rows, independent descriptions/packs/MOQs/prices, edit one without replacing the other, reload persistence, Details, remove one without changing the other, and retained input after failed save. Desktop/mobile have no page overflow and the Material region has no axe violations. Final 1440px desktop and 390px mobile checks confirmed compact 77px rows; narrow screens scroll the table without widening the page. The temporary browser and Vite server were stopped; synthetic screenshots/harness are in `/tmp/lisno-material-entries-qa/`.

- Integrity review found no confirmed defects in persistence, authorization, CAS, legacy conversion, digest compatibility, retries, readonly state, pricing units or Work isolation.
- Frontend writer checks passed 77 unique cases (13 panel, 21 API, 43 workspace). Two existing Work tests failed in a combined run after a timeout; the unchanged isolated workspace suite passed all 43 in 16.66s. Final runner verification follows below.
- Final baseline comparison found only the assigned Material/shared-contract/compatibility source and test paths changed during this task; existing unrelated dirty paths were preserved.

Source of truth: [Approved specification](../specs/2026-11-29-configuration-material-entries-design.md).

## Outcome

Replace the single-entry Material editing experience with an Add item form and a saved-items table. Every item owns its description, brand, pack size, MOQ, material type, price and delivery/check settings. Add, edit and remove operate on stable item IDs within the current draft. Existing single Material records remain readable without a backfill; existing Work behavior remains unchanged.

## Contract decisions

- Add optional `materialItems` to the revision: an ordered array of `{ id, ...KnowledgeMaterialConfiguration }`. Maximum 100 items per revision, with an explicit limit message. Brand/type labels are presentation, never keys.
- A missing `materialItems` property means legacy single-object storage. A present array, including `[]`, is authoritative. Mongoose must not default missing arrays to `[]` and hide legacy values.
- Expose a normalized saved-items list in the item response. Derive one stable, Main-Line-scoped legacy entry ID for a nonempty old `material` object. Missing/null/empty old payload means no saved item. Preserve incomplete legacy objects that contain actual field values.
- Retain the existing `PUT .../main-lines/:mainLineId/revisions/:revisionId/material-configuration` endpoint and `expectedVersion` aggregate CAS. Extend it with a discriminated `itemChange`: `{ operation: "add" | "update", id, value }` or `{ operation: "remove", id }`. Category-only requests preserve all rows. Do not accept `material` and `itemChange` together.
- New clients use row commands, not whole-list replacement. An add ID is generated once and reused on retries; adding an existing ID fails explicitly without appending or overwriting. Update/remove require that ID to exist in the selected revision. Stale requests remain conflicts, including uncertain retry outcomes; refresh before retrying against a new version.
- Keep legacy single-object writes supported only while no collection has been persisted. Reject them after conversion, even when the collection is empty, so an older browser cannot overwrite a multi-item list or resurrect a removed row.
- On the first successful row command, persist the normalized collection in the draft and clear its superseded single-object payload. Do not convert active history or mutate data during reads/category-only switches.
- Add/update commands require description, brand, pack size, positive integer MOQ and material type. Other missing fields can remain draft omissions, but activation requires a nonempty list and complete valid fields for every item. Legacy incomplete entries can still be read or removed.
- Keep price per pack before GST in integer paise, and keep arbitrary pack-size text. Do not sum alternative rows into a purchase total.
- Digest compatibility is representation-aware: existing raw single-object revisions retain their original digest input. New collection revisions include their ordered IDs and row fields. Digest consumers must use raw stored representation, not a normalized response that synthesizes a legacy array.
- No new permission or endpoint is expected. Update runtime schemas, response types and OpenAPI together; retain operation authorization and audit records.

## Ownership and execution order

Keep one parent task in progress. Tasks 3 and 4 may run as independent children after Task 2 freezes shared contracts.

| Owner | Boundaries |
| --- | --- |
| Primary | Baseline, shared contracts/API, interpretation, compatibility consumers outside Configuration, integration and final reconciliation |
| Backend writer | Configuration domain/model/services/routes/contracts/OpenAPI and backend tests; no shared or frontend edits |
| Frontend writer | Material panel/table, workspace save integration, frontend adapters/styles/tests; no backend or shared edits |
| Integrity reviewer | Read-only integrated review after writers finish |
| Verification runner | Checks on the integrated result after review fixes; no product edits |

Mode A uses native subagents for the two non-overlapping implementation slices, followed by integrity review and verification. Mode B performs the same work inline. No agents or implementation before the execution-mode gate. All writers must preserve existing edits and return contract changes to the primary owner.

## Task 1: Capture baseline and confirm every Material consumer

Dependencies: approved plan and selected execution mode. Owner: primary.

- Capture current dirty paths, tracked target diffs and relevant untracked file contents. The previous Material implementation is now baseline; do not overwrite it with earlier snapshots.
- Trace revision material reads in item DTOs, completeness, activation, draft creation, duplication, content digests and pricing/sync compatibility guards.
- Inspect the existing Material panel's save/discard handle and workspace guard. Confirm table and inline confirmation patterns before introducing new components.
- Identify relevant tests and the two previously confirmed unrelated vendor failures; do not treat historical counts as proof for this extension.

Deliverable: exact target ownership and current baseline evidence. Traces AC4–AC6, AC8.

## Task 2: Implement shared contract and legacy normalization boundary

Depends on Task 1. Owner: primary, with backend agreement before writers start.

- Extend `shared/knowledge/knowledgeTypes.ts` and `knowledgeApi.ts` for stable Material item IDs, the normalized response and row commands.
- Specify the exact legacy ID rule, duplicate/missing item conflict responses, maximum count and field-error keys. Share these with both writers.
- Keep raw persisted representation separate from UI normalization so old active digests remain valid. Preserve missing-array versus empty-array semantics in all serializers.
- Retain category-only request compatibility with `KnowledgeItemWorkspacePage`.

Deliverable: one settled typed API contract for both slices. Traces AC1–AC5.

## Task 3: Implement backend row persistence and lifecycle

Depends on Task 2; may run alongside Task 4. Owner: backend writer.

Affected areas: `ai-estimator-knowledge-material.ts`, `AiEstimatorKnowledgeRevision.ts`, `ai-estimator-knowledge-material.service.ts`, `ai-estimator-knowledge-item.service.ts`, completeness/digest domain, backend contracts, admin route schemas and OpenAPI.

- Validate commands and item IDs, add/update required fields, collection bounds, valid option references and exact numeric constraints. Preserve explicit No/zero versus unset values.
- Apply row operations within the existing authorized transaction and revision/aggregate CAS. Add appends; update preserves order and neighbours; remove targets only the identified row. Audit row identity and before/after values.
- Normalize legacy records only for reads and first row writes. Reject stale single-object writes after conversion, including after deleting all rows.
- Reuse pack suggestion and brand/type choice persistence, including current-line brand ownership. A failed row write must not leave partial row or option/audit effects.
- Extend completeness, activation, draft cloning, duplication and category switching for all rows. Preserve active/historical records and old digests.
- Add replica-set regressions using two items with unequal values, another Main Line, different actors and concurrent requests. Cover duplicate retries, stale edits/removals, rollback, copied IDs, incomplete activation, readonly history and legacy/empty collection behavior.

Deliverable: saved collection and row operations with passing focused tests. Traces AC1–AC6, AC8.

## Task 4: Implement item form and saved-items table

Depends on Task 2; may run alongside Task 3. Owner: frontend writer.

Affected areas: `KnowledgeMaterialModePanel.tsx`, small supporting form/table components if needed, `knowledge-material-mode.css`, workspace save integration and related tests/adapters.

- Keep all existing fields inside the per-item form. Add item is the initial action; clear the form only after a confirmed save and then show the returned row below.
- Build a semantic saved-items table with Description, Brand, Material type, Pack size, MOQ, Price per pack before GST and Actions. Use stable row IDs and resolve option names without substituting other selections. Show saved count and empty/incomplete states.
- Provide a keyboard-operable Details toggle for each row's verification/stock settings and lead time. Keep the table compact and consistent with Configuration styling.
- Edit loads one row and changes the primary action to Save changes; Cancel editing restores a fresh add form. Protect dirty edits before choosing another row or leaving the form.
- Remove uses a local item-named confirmation and changes the table only after success. Hide mutation actions for readonly history.
- Route existing workspace save/discard controls through the current add/edit action. Preserve category-switch protection, pending state, conflict handling, retry identity and query invalidation.
- Add a horizontally scrollable table region on narrow screens with no full-page overflow. Restore focus after add/edit/remove and dropdown option creation.
- Add rendered tests for independent row values, add/reset, edit/cancel, removal, failed requests, unknown outcome/stale conflict, legacy rendering, missing option labels, keyboard controls and readonly state.

Deliverable: working table and per-item form without Work editor changes. Traces AC1–AC4, AC6–AC8.

## Task 5: Integrate compatibility and review

Depends on Tasks 3 and 4. Owner: primary and integrity reviewer in Mode A.

- Inspect the integrated diff against this task's baseline and confirm old Work setup and saved Material branches are preserved.
- Update only necessary digest/compatibility readers, including purchase-order digest verification for Work revisions retaining Material rows and estimator-sync validation. Material remains excluded from Work pricing and unsupported sync; no new downstream workflow or sync support.
- Review ID scoping, CAS, duplicate retries, uncertain success, option lineage, clearing the last item, read-only history and raw-versus-normalized digest inputs.
- Verify frontend error handling cannot clear edits or overwrite a neighbouring row. Resolve confirmed findings before final verification.

Deliverable: reviewed integrated code. Traces all acceptance criteria, particularly AC3–AC6.

## Task 6: Verify and hand off

Depends on Task 5. Owner: primary; verification runner in Mode A.

Run focused tests first, expanding only for changed shared contracts or unresolved concerns:

- Backend: extend/run `tests/ai-estimator-knowledge-material.replica-set.test.ts`; run `tests/route-operation-registry.test.ts`, `tests/estimator-sync-integrity.test.ts` and relevant pricing-isolation/digest cases in `tests/project-purchase-order-mode.replica-set.test.ts`, `tests/estimator-catalogue-estimate.replica-set.test.ts`, `tests/main-line-vendor-links.replica-set.test.ts`.
- Frontend: extend/run `KnowledgeMaterialModePanel.test.tsx`, `KnowledgeItemWorkspace.configurationModes.test.tsx`, `knowledgeApi.test.ts`; include existing Work Mode/payload regressions affected by workspace changes.
- Commands: `cd backend && npm test -- tests/<relevant>.test.ts`; `cd frontend && npm test -- src/features/ai-estimator-knowledge/<relevant>.test.tsx` (use `.ts` for API tests).
- Run `npm run typecheck` and `npm run build` in both workspaces after integration. Use isolated Mongo replica sets for transaction tests; never bypass transaction semantics or point tests at user data.
- Rendered tests and browser QA with synthetic data: desktop/mobile table layout, two unequal brand rows, arbitrary pack text, exact paise, Add/Edit/Cancel/Remove/Details, focus, saved data after reload, readonly and failed/stale-save states.
- Run `git diff --check` and `git status --short`; review all changed paths against baseline. No lint script exists.

Acceptance mapping: row round-trips/table tests prove AC1–AC2; targeted mutation/retry tests prove AC3; legacy representation/digest tests prove AC4; authorization/transaction/activation tests prove AC5; category and Work isolation regressions prove AC6; rendered/browser checks prove AC7; compilation/build/hygiene evidence proves AC8.

Final handoff records actual changes, key files, exact checks/results, unrun checks and any remaining limitations. Keep temporary verification artifacts outside product sources and clean unnecessary outputs. No dependencies, live migration, backfill, seed, backend restart, deployment, commit or push are included.

## Final verification: 2026-11-29

All commands below exited 0 on the integrated result. Final unique totals: **143 backend tests and 165 frontend tests**.

| Directory | Command | Result |
| --- | --- | --- |
| backend | `npm test -- tests/ai-estimator-knowledge-material.replica-set.test.ts tests/route-operation-registry.test.ts tests/estimator-sync-integrity.test.ts tests/project-purchase-order-mode.replica-set.test.ts` | 139 passed |
| backend | `npm test -- tests/estimator-catalogue-estimate.replica-set.test.ts tests/main-line-vendor-links.replica-set.test.ts -t 'Material'` | 4 passed; 160 unrelated cases filtered out |
| frontend | `npm test -- src/features/ai-estimator-knowledge/KnowledgeMaterialModePanel.test.tsx src/features/ai-estimator-knowledge/knowledgeApi.test.ts` | 34 passed |
| frontend | `npm test -- src/features/ai-estimator-knowledge/KnowledgeItemWorkspace.configurationModes.test.tsx` | 43 passed |
| frontend | `npm test -- src/features/ai-estimator-knowledge/KnowledgeModePanelPendingChanges.test.tsx src/features/ai-estimator-knowledge/KnowledgeModeSpecificationsSave.test.tsx src/features/ai-estimator-knowledge/knowledgeSectionPayload.test.ts` | 88 passed |
| backend and frontend, separately | `npm run typecheck` | Both passed |
| backend and frontend, separately | `npm run build` | Both passed |
| repository | `git diff --check` | Clean |
| repository | `git status --short` | Existing dirty worktree inspected against captured baseline |

Rendered interaction tests and synthetic browser QA cover AC1–AC3 and AC7; backend transaction/lifecycle/digest tests cover AC4–AC6; both builds/typechecks and scoped diff review cover AC8. Final integrity review found no confirmed defects. Browser QA used synthetic fetch responses, not the running backend; replica-set tests exercised actual backend persistence on isolated test databases.

Warnings: Mongoose deprecated `new` option warnings and Vite chunks above 500 kB. Workspace test transforms were slow (approximately 262 seconds), but all 43 tests passed in 15.84 seconds. There were no final-run test failures. An optional process diagnostic was sandbox-denied; required checks were unaffected.

Not run: full repository suites, 160 unrelated projection tests, OCR/mobile suites (outside scope), or lint (no script). No migration was introduced, so no migration dry run was needed. Existing known unrelated vendor failures were not repeated.

Temporary artifacts: screenshots and synthetic harness in `/tmp/lisno-material-entries-qa/`; initial baseline in `/tmp/lisno-material-entries-baseline/`. Browser and temporary Vite server closed. Build outputs in ignored `backend/dist`, `frontend/dist`, and `frontend/node_modules/.tmp`. No dependencies added, live data mutated, backend restarted, migration/seed executed, deployment, commit, or push performed.
