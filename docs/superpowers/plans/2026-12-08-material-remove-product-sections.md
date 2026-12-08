# Remove product sections from Material Configuration

Status: Implemented and verified under approved Mode A.

Baseline: `/private/tmp/lisno-remove-product-baseline-status.txt` and `/private/tmp/lisno-remove-product-baseline.diff`. One writer owns the form and its tests; an independent read-only audit checks preservation of saved product data.

Specification: [Remove product sections](../specs/2026-12-08-material-remove-product-sections-design.md).

## 1. Capture baseline and remove form sections
Owner: implementation agent or primary agent in inline mode.
Dependencies: none.
Files: `frontend/src/features/ai-estimator-knowledge/KnowledgeMaterialModePanel.tsx`; related styles only if exclusive to removed controls.
- Inspect and capture existing dirty changes before editing.
- Remove all per-brand Product details panels and technical product blocks from the form.
- Remove disabled Product Model, Product Code and Technical Datasheet placeholders and their brand-selection hint.
- Remove unused local helpers/imports; retain shared components if other consumers use them.
- Preserve the Technical Specifications expansion panel, its remaining 12 fields, brand selection and existing saved product state.
Acceptance: both screenshot sections absent for new/existing items and multiple selected brands; remaining technical fields unchanged.

## 2. Verify saved-data preservation and rendering
Owner: same implementation owner; no concurrent edits to these tests.
Dependencies: task 1.
Files: focused Material Mode and Procurement Material Configuration page tests.
- Update expectations for removed controls.
- Test that product controls and placeholders are absent before and after brand selection.
- Test an unrelated edit/save of an existing item retaining product values and attachment references.
- Confirm the remaining technical fields still expand and accept edits.
Acceptance: form removal does not clear persisted product data or affect normal material editing.

## 3. Review and verify integrated result
Owner: primary agent; independent reviewer/verifier may be used in Mode A.
Dependencies: tasks 1–2.
- Inspect the scoped diff for accidental Excel, backend or Configuration changes.
- Run focused material-form/page tests, frontend typecheck and build.
- Perform a focused rendered visual check of the updated form, including a narrow viewport.
- Run `git diff --check` and inspect final status.
- Report exact results and limitations. No live data edits, migrations, dependencies, service restarts, commits or deployment.

## Execution boundaries
The UI change and its tests share one implementation owner and run sequentially. In Mode A, a separate read-only audit of saved-data preservation can run alongside implementation; review and final verification use the integrated result after the writer finishes. In Mode B, the primary agent performs all work inline. Preserve unrelated dirty changes throughout.

## Completion and evidence
- Changed only `KnowledgeMaterialModePanel.tsx` and `ProcurementMaterialConfigurationPage.test.tsx`, plus these task documents. Removed product panels, technical product fields, placeholders, hint and the unused local helper/import. Renamed the remaining brand-selection heading to Brands.
- Retained the 12 material technical fields and existing expansion panel. Saved product state and save payload handling are unchanged.
- Independent read-only review found no confirmed defect. A multi-brand regression verifies that an unrelated edit retains model/code, datasheet/catalogue references, warranty, sizes, finishes and variants.
- `cd frontend && npm test -- src/features/procurement/ProcurementMaterialConfigurationPage.test.tsx src/features/ai-estimator-knowledge/KnowledgeMaterialModePanel.test.tsx --maxWorkers=2`: 41 tests passed in 2 files.
- Frontend `npm run typecheck` and `npm run build`: passed.
- Browser checks used the actual Material Mode component with mocked sources at 1440px and 390px. Product controls absent before/after selecting two brands; keyboard expansion, entering 1200mm and no horizontal overflow passed. Primary agent inspected desktop/mobile screenshots.
- `git diff --check`: passed. No backend, Excel, shared-contract, dependency or live-data changes. No migration, existing-service restart, commit or deployment.
- Limits: browser verification used an isolated mocked component, not a live authenticated end-to-end flow. Full workspace/backend/OCR suites were not run for this frontend-only removal. No lint script exists. Build outputs and TypeScript caches remain ignored artifacts; temporary browser screenshots/harness are removed after inspection.
