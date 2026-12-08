# Main Line technical specifications implementation plan

Status: Implemented and verified (Mode A).

Source: [Approved specification](../specs/2026-12-07-main-line-technical-specifications-design.md).

## Scope

Add the PDF's 15 fields within the existing Main Line Add/Edit Specification side panel. Preserve the surrounding UI, existing save flow, pricing behavior and separate Material Configuration editor. No dependencies or live data migration are planned.

## Dependency-ordered tasks and ownership

### 1. Capture baseline and settle the shared contract

Owner: primary agent. No behavior changes until implementation mode is selected.

- Capture the dirty-path set and relevant existing diffs before assigning writers.
- Trace every builder caller, specification parser/serializer, copy path, backend section save validator and attachment authorization path.
- Define one optional typed technical-details object per specification ID: eight numeric/unit pairs, six text/choice fields and one datasheet reference.
- Confirm attachment reuse is compatible with Main Line Configuration permissions. Retain operation-specific authorization; do not broaden Material Configuration permissions to make reuse work.
- Define matching validation, error paths and attachment API wiring before frontend/backend writers start.

Primary-owned areas: `shared/knowledge/knowledgeSpecificationConfiguration.ts`, any narrowly needed shared technical-field definitions, integration contracts and this plan. Acceptance: specification criteria 2–5.

### 2. Backend persistence and datasheet validation

Owner: backend implementer, after task 1.

- Extend `backend/src/domain/ai-estimator-knowledge-validation.ts` and the existing section-save service paths to accept and preserve the optional technical object.
- Validate finite non-negative numeric/unit pairs, bounded text, unknown fields and same-Main-Line datasheet references.
- Reuse existing authenticated storage and file-validation infrastructure for PDF uploads/downloads, including cleanup on persistence failure. Adapt narrowly scoped routes/contracts only if the existing endpoint cannot serve this Configuration context safely.
- Synchronize route-operation authorization and OpenAPI if routes change. Preserve existing actor/revision and draft/read-only enforcement.
- Add focused regression coverage for legacy entries, save/reload, invalid values, PDF validation and unauthorized/cross-line attachment references.

Ownership boundary: `backend/` only; no frontend/shared edits without coordination. Acceptance: criteria 2–5.

### 3. Existing side-panel fields

Owner: frontend implementer, after task 1; may run alongside task 2 once the contract is fixed.

- Extend `KnowledgeSpecificationBuilder.tsx` with a compact Technical Specifications section using existing form controls. Extract a small field component only if needed to keep the builder readable.
- Include every field in the approved specification; examples remain hints and optional values start empty.
- Thread Main Line context and datasheet operations through `KnowledgeModePanel.tsx`, `KnowledgeSectionEditor.tsx` and their existing data-source/API boundaries as needed.
- Preserve technical values through editing, Done/Save Mode, reopening, copy and discard; respect read-only states.
- Show datasheet filename and authenticated view/download, upload progress/error states, and prevent incomplete uploads from being saved as valid references.
- Use scoped existing-theme styling: two columns at suitable widths, one on narrow panels, accessible labels and keyboard focus. Do not alter other screens.
- Add rendered tests covering all fields, independent records, copy/discard, validation and file interaction.

Ownership boundary: `frontend/` only; no backend/shared edits without coordination. Acceptance: criteria 1–6.

### 4. Integrate and review

Owner: primary agent; integrity reviewer in Mode A, inline review in Mode B. Depends on tasks 2 and 3.

- Inspect the integrated diff against the dirty baseline and approved scope.
- Verify end-to-end serialization, stable IDs, attachment authorization, legacy compatibility and every builder caller.
- Confirm unrelated configuration, pricing and published approval values are unaffected.
- Resolve findings before final verification. No concurrent product edits during final checks.

### 5. Verify and hand off

Owner: verification runner in Mode A, primary agent in Mode B. Depends on task 4.

- Run focused frontend specification configuration/builder/Mode-save tests and backend section-validation/save/attachment tests selected from the traced paths.
- Run `npm run typecheck` and `npm run build` in both `frontend/` and `backend/`.
- Use replica-set integration checks if transactional save paths change.
- Render the real side panel at desktop and narrow widths; verify keyboard access, save/reopen, independent specifications, read-only state and PDF upload/download using isolated test data.
- Run `git diff --check` and inspect `git status --short`. There is no repository lint script.
- Report exact checks, unrun checks, affected paths and any remaining limitations. Record temporary QA artifacts without committing them.

## Parallelism and safeguards

Only tasks 2 and 3 can safely run in parallel, after task 1 establishes their shared contract and file ownership. In Mode A use native backend/frontend agents for these slices, then sequential integrity review and verification. In Mode B perform all tasks inline. Keep one parent task in progress.

No commits, deployment, production writes, seeding, backfills, migrations, service restarts or external messages are authorized by this plan. Existing saved specifications need no rewrite because technical details are optional.

## Execution evidence

- Initial dirty-path list: `/private/tmp/lisno-tech-spec-baseline-status.txt`; initial tracked diff: `/private/tmp/lisno-tech-spec-baseline.diff`.
- Shared contract established: optional `technicalDetails` per specification, eight `{ value, unit }` measurements, six text values and `{ id, filename }` datasheet reference. Shared validation preserves malformed draft values for explicit errors.
- Backend and frontend slices assigned to separate native agents; primary owns shared contract and integration.

### Integrated review and browser verification

- Integrity reviewer found no confirmed defects in serialization, draft/CAS behavior, file authorization, copy/read-only behavior or upload races.
- Browser QA used the real SpecificationBuilder with isolated test records and mocked attachment operations at 1440×1100 and 390×1000. Edit/reopen, independent records, upload filename/download visibility and keyboard access passed.
- Final upload control uses the existing Lisno FileInput, preserving the established choose-file button styling.
- Screenshots: `/private/tmp/lisno-technical-spec-desktop.png`, `/private/tmp/lisno-technical-spec-mobile.png`, `/private/tmp/lisno-technical-spec-upload-mobile.png`. Temporary fixture files were removed; QA browser and temporary Vite server stopped. Only a fixture favicon 404 was observed.
- Browser QA did not mutate live Configuration records. Real authenticated attachment/save behavior is covered by replica-set backend tests.

### Final checks

- Backend: `npm test -- tests/knowledge-technical-specifications.test.ts tests/route-operation-registry.test.ts tests/ai-estimator-knowledge-material.replica-set.test.ts --maxWorkers=2` — 90 passed. Sandbox listener EPERM resolved by approved isolated-test escalation.
- Frontend: `npm test -- src/features/ai-estimator-knowledge/KnowledgeTechnicalSpecifications.test.tsx src/features/ai-estimator-knowledge/KnowledgeSpecificationBuilder.test.tsx src/features/ai-estimator-knowledge/knowledgeSpecificationConfiguration.test.ts src/features/ai-estimator-knowledge/KnowledgeModeSpecificationsSave.test.tsx --maxWorkers=2` — 111 passed after final FileInput change.
- Both workspaces: `npm run typecheck && npm run build` — passed.
- `git diff --check` — passed. Final status: `/private/tmp/lisno-tech-final-status.txt`. Test logs: `/private/tmp/lisno-tech-final-backend-tests-escalated.log` and `/private/tmp/lisno-tech-final-frontend-tests-final.log`.
- Warnings: Mongoose deprecated `new` option; Vite main bundle approximately 4.27 MB minified. No bundle redesign was included.
- Full repository/OCR suites were not run; focused tests, builds and browser checks covered this scope. No lint script exists. Build outputs and TypeScript caches are ignored temporary artifacts.
- No dependencies, migrations, live data writes, deployments or application-service restarts performed.
