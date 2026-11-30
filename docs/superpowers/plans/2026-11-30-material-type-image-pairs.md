# Per-material image pairs: task plan

Date: 2026-11-30
Status: Implemented and verified in Mode A; four known API-documentation failures remain outside this task.

Source of truth: [Approved specification](../specs/2026-11-30-material-type-image-pairs-design.md).

## Scope

Each saved material item gets its own two-image row and independent Client choice. Keep the Main Line/room heading, clickable thumbnails and existing secondary history. Replace the native Add Main Line select with a Tailwind-styled dropdown and remove the Designer header pending count. No unrelated changes or additional UI content.

## Implementation approach

Extend the existing selection aggregate with per-material row state instead of introducing a separate subsystem. Reuse its authorization, transactions, storage, audit and two-option round lifecycle. Each row is identified by the parent selection and saved material ID, never by its type name. Both options in a new row belong to that same material.

Keep existing Main Line rounds as legacy evidence. Do not reinterpret their two distinct material options as two new approvals. Use an explicit preparation generation to distinguish the new row workflow from historical Main Line rounds; starting new preparation is an audited mutation, never a read-side conversion.

## Tasks and ownership

### 1. Baseline and shared contract — primary

- Capture current dirty paths and affected file contents before writers start; preserve previous work.
- Freeze additive types in `backend/src/contracts/material-selections.ts` and the existing shared re-export before parallel implementation.
- Parent detail retains its identity and legacy rounds, and gains row details and server-derived group completion/actions. A row carries material ID/snapshot, generation, version/source token, status, rounds and allowed actions. Client responses exclude draft rows and private configuration data.
- Commands identify parent, saved material and current generation/round. Validate exactly two option slots belonging to that row. Retain the old distinct-material rule for legacy commands; do not weaken it globally.
- Use row-scoped preparation/action/upload/remove commands under the existing project selection routes. Reuse authenticated image reads, validating the parent/row ownership of the requested image. Freeze exact paths and response types together before either writer starts.
- Keep row command versions distinct from the aggregate persistence version: row CAS guards the intended row, and the existing transaction/CAS protects the complete stored aggregate from lost updates.

### 2. Material rows and completion — backend owner

Own `backend/` excluding the shared public contract; include focused backend tests.

- Project every saved material from the exact current Main Line revision. One saved material produces one pair; multiple rows are not limited to two. Preserve incomplete rows with concise issues and retain manual image-only fallback only when no materials exist.
- Extend stored state and shared memory/Mongo invariants to preserve row identity, versions, immutable submitted rounds and append-only audit/history. Reuse the existing collection; no live migration/backfill.
- Implement row preparation, image upload/removal, send, single-option approval, reasoned changes/withdrawal and revision. Validate current material membership/snapshot, project scope, assigned actor, stage, source and row generation before writes.
- Keep source fencing and replay protection. A response replay must not cause a retained file to upload to a changed material, generation or round. Preserve signature validation, private reads and storage cleanup after failures/replacements.
- Starting corrected preparation archives existing draft evidence without copying images into arbitrary row slots. Existing published legacy rounds retain their original decision/withdraw flow; approved legacy rounds remain honored until explicit revision. Reject stale old-mode commands once corrected preparation starts.
- Required Main Line completion means all applicable material rows are approved. One approval cannot satisfy sibling rows. Preserve optional manual additions and existing deferral/signoff behavior. Added, removed or invalid current materials must not fabricate approval; retained historical approvals remain readable.
- Update affected route authorization entries and OpenAPI together. Test cross-row/room/project IDs, duplicate labels, concurrent uploads/decisions, stale commands, exact retries, image cleanup, legacy compatibility and aggregate completion using isolated replica-set fixtures.

### 3. Simple rows and dropdown — frontend owner

Own `frontend/`, including narrowly affected fixtures and tests. Depends on task 1; can run alongside task 2 once the contract is frozen.

- Under each Main Line/room heading, render one row per material: type name, Upload Option 1 with thumbnail, Upload Option 2 with thumbnail, and the existing row send/status action. Distinguish duplicate type labels with saved brand/description only where needed.
- Remove the previous two-material chooser from new row preparation. Each row already has its own material binding.
- Client rows have independent radio groups and approval actions. Scope local selection, file retry, loading and mutation state to stable row/generation identity. Keep approved rows read-only and legacy history readable.
- Reuse thumbnail popup, keyboard operation and focus return. Keep confirmation/retry controls only when needed; no new notes or explanation panels.
- Replace the native Add Main Line select with a compact Tailwind-styled dropdown using existing tokens, without a new dependency or global component restyle. Support keyboard navigation, Escape, outside dismissal and focus return. Exclude already populated parent selection IDs and preserve exact add retry behavior.
- Remove the Designer header pending count. Keep rows responsive and invalidate/update all affected selection, candidate and workflow queries after mutations.

### 4. Integrate, review and verify — primary

- Reconcile shared contract and source behavior, then review every acceptance criterion against the approved specification.
- In Mode A, use a read-only integrity reviewer after writers freeze; resolve findings before a final verification runner. In Mode B, perform these stages inline. Only tasks 2 and 3 are safe to parallelize; maintain explicit non-overlapping ownership.
- Check that two saved materials produce four independent uploads, that approval of one row leaves the other pending, and that existing Main Line approvals are never relabeled as row approvals.
- Browser checks: desktop and narrow mobile, styled dropdown filtering/keyboard, uploads, thumbnails/popups, independent Client radios/approval, read-only history, loading/error/retry states and accessibility.

## Verification commands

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

Include any new narrowly scoped row suites in the focused commands. Compare known API-documentation baseline failures by identity; do not fix unrelated failures. No lint script exists. Keep temporary browser/test artifacts outside source and stop only task-owned previews.

## Handoff constraints

No backend service restart, seed, live migration/data change, dependency installation, commit, push or deployment. Report changed areas, exact checks, known failures/unrun checks and local restart needs. Keep UI and final explanation concise.


## Frozen execution contract

Baseline: `/tmp/lisno-material-pairs-baseline/`. Primary owns public contract/shared re-export/docs/browser QA; backend agent owns backend excluding public contract; frontend agent owns frontend and frontend tests.

- Round mode `material_pair`; parent preparation mode `material_rows`.
- Additive parent `materialRows` and `materialRowsGeneration`. Each row has stable materialItemId, generation, row version/sourceToken, material snapshot, status/issues, rounds/currentRoundId and allowed actions.
- Row commands carry expectedVersion, sourceToken, idempotencyKey and generation. Prepare may carry exact same-slot retainImages confirmations. Metadata comes from the server.
- New paths beneath `/projects/:projectId/material-selections/:selectionId/material-items/:materialItemId`: `PUT /draft`, `POST /rounds/:roundId/actions`, `POST` and `DELETE /rounds/:roundId/options/:optionId/image`.
- All row mutation responses return authoritative parent detail; Client/API validation must also verify row identity/generation before subsequent upload. Existing parent-authenticated image GET resolves historical row image IDs without exposing draft images to Client.
- Row source digest includes approved parent identity/current membership and only its own material metadata/reference IDs. Unrelated material metadata edits do not rebind or invalidate another row's images.


## Integrated verification evidence

- Incremental ownership reconciled against `/tmp/lisno-material-pairs-baseline/sources.tgz`: 12 backend paths including contract/tests, seven frontend paths, and the shared type re-export. No unrelated source changes or dependencies.
- Independent integrity review found no confirmed defects in identity/generation, transaction/CAS, immutable history, Client draft privacy, uploads, completion, or frontend replay/cache handling.
- Final focused backend command above: seven suites, 154 passed. API-documentation/signoff command: 95 passed, four existing failures (Mode enum schema, Knowledge empty required schema, stale global route count 610 versus 628, stale Knowledge count 80 versus 83).
- Final frontend command above: four suites, 100 passed. Both TypeScript checks passed. No repository lint script exists.
- Browser checks used actual React components with synthetic API fixtures, not live project data: two material rows have four independent upload buttons; three rows have six. Upload paths retain material identity. Client radio choices remain independent, and approving one row preserves the other's choice and pending approval. Thumbnail popup opens and closes with Escape and restores focus.
- Designer draft/read-only layouts checked at 1440, 390 and 320 px: no horizontal overflow and zero axe WCAG A/AA violations. Tailwind dropdown keyboard focus, existing-item exclusion, add and exhausted disabled state checked. Designer header pending count absent.
- One browser script attempted to click the correctly disabled exhausted dropdown and timed out; corrected assertion confirmed the expected disabled state. No product defect was found.
- Browser QA files/screenshots are outside source at `/tmp/lisno-material-pairs-qa/browser`; logs at `/tmp/lisno-material-pairs-qa`. Task-owned preview and browser were stopped. Existing user backend was not restarted.
- Full repository suites and OCR were not run. No live migration, seed, data mutation, deployment, commit or push performed. Existing legacy approvals remain unchanged until explicit revision. User must restart their existing backend to load the new routes.

- Final verification runner: 349 tests passed in total; four known API-doc failures remain. Both production builds passed. Existing frontend bundle-size warning remains. Final whitespace check passed. Full OpenAPI validity is not established because of the existing schema failures.
