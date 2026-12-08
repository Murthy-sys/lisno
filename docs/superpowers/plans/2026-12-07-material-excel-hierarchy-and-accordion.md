# Material Excel hierarchy and Technical Specifications expansion panel

Status: Implemented and verified under approved Mode A.

Baseline captured in `/private/tmp/lisno-excel-accordion-baseline-status.txt` and `/private/tmp/lisno-excel-accordion-baseline.diff`. Workbook, UI and backend verification slices have non-overlapping ownership.

Specification: [Approved scope](../specs/2026-12-07-material-excel-hierarchy-and-accordion-design.md).

## 1. Capture baseline and confirm existing paths
Owner: primary agent. Dependencies: none.
- Capture dirty paths and relevant diffs before edits; preserve previous Material Configuration work.
- Confirm template, catalogue upload, Main Line upload and existing Lumo expansion-panel patterns.
- Retain the existing workbook sheets, Material Row ID linkage, hierarchy resolution, storage and permissions.

## 2. Make Excel technical fields ready to fill
Owner: workbook implementation slice.
Paths: `frontend/src/features/procurement/materialWorkbook.ts`, `materialWorkbookSheets.ts`, associated workbook tests.
Dependencies: task 1.
- Generate all 15 technical entries with readable labels, existing specification keys, and measurement units in the existing Material Specifications sheet.
- Provide a clearly linked blank material entry in new templates; untouched template scaffolding must not become an import operation or validation failure. Explain how to duplicate linked entries for additional materials.
- Fill saved technical values on export and include missing optional entries without duplicating saved fields or brand/product entries.
- Preserve blank-as-unchanged behavior, zero numeric values, per-brand product identity and existing PDF reference handling.
- Keep existing populated workbooks compatible and preserve the current import limits.
Acceptance: specification criteria for discoverable fields, round-trip preservation and correct material linkage.

## 3. Verify hierarchy mapping through import
Owner: primary agent/backend slice.
Paths: `backend/tests/material-configuration-workbook.replica-set.test.ts`; only if a confirmed defect requires it, `backend/src/services/material-configuration-workbook.service.ts` and its relevant workbook helpers.
Dependencies: task 1 for investigation; task 2 before final XLSX integration checks.
- Exercise Main Basket → Sub Basket → Main Line mapping using duplicate line names in distinct baskets and distinct material values.
- Verify direct Main Lines with no Sub Basket and errors for missing/ambiguous hierarchy or invalid row associations.
- Verify real generated XLSX → parser → preview/apply → reload using measurement, text and product data.
- Preserve destination-bound Main Line uploads, revision checks and existing authorization. Change mapping logic only where tests establish a gap in the approved behavior.
Acceptance: specification criteria for correct hierarchy/material mapping and explicit rejection of invalid mapping.

## 4. Add the Technical Specifications expansion panel
Owner: UI implementation slice.
Paths: `frontend/src/features/ai-estimator-knowledge/KnowledgeMaterialModePanel.tsx`, focused material-form tests and narrowly scoped existing styles if needed.
Dependencies: task 1.
- Replace the static section wrapper with the established accessible Lumo-styled expansion panel titled Technical Specifications, initially collapsed.
- Keep existing fields, product controls, validation and upload behavior inside it; preserve unsaved values when toggled.
- Reveal technical validation errors when saving requires attention.
- Keep spacing compact and retain desktop/mobile field layouts.
Acceptance: specification criterion for a compact, accessible, theme-consistent panel; no unrelated UI changes.

## 5. Integrate, review and verify
Owner: primary agent; Mode A uses independent integrity reviewer followed by verification runner after writers finish.
Dependencies: tasks 2–4.
- Review the combined diff for material/brand identity, optional blanks, hierarchy correctness and accidental Configuration changes.
- Run focused frontend workbook and Material Configuration tests, frontend typecheck and build.
- Run focused backend workbook replica-set tests and technical-details tests; backend typecheck/build if backend code changes.
- Render the panel at desktop and mobile widths; check keyboard toggle, accessible name/state, save validation and value retention.
- Run `git diff --check` and inspect final status. Record exact results and any unrun checks.
- Report changed files and limitations. No live imports, migrations, service restarts, dependency changes, commits or deployment.

## Execution boundaries
In Mode A, tasks 2 and 4 may run in parallel with separate file ownership; task 3 investigation/backend tests may proceed independently, but final XLSX verification waits for task 2. Shared-contract changes remain with the primary agent. Each writer must preserve existing dirty changes and avoid other writers' files. Final review and verification are sequential on the integrated result.

In Mode B, perform the same tasks inline. Keep one parent task in progress and do not spawn implementation agents.

## Implementation record
- Workbook templates now prepare M-001 and all 15 technical rows. Exports supplement missing optional entries without replacing saved fields/selectors. Empty scaffold rows are skipped, retaining the 100-material allowance and global cell validation.
- Existing full-path backend resolution needed no runtime changes. Added real catalogue XLSX integration coverage for same-named Main Lines in different baskets, direct/sub-basket paths, invalid paths and independent technical values.
- The form now uses a native details/summary expansion panel with scoped theme-token styling. Mounted fields retain input and technical validation reveals the panel.
- Independent integrity review found no confirmed defects. Review compared tracked changes against the initial dirty baseline.
- Writer checks: workbook frontend 22 tests; material form/page 40 tests; backend workbook and technical-details 20 tests; backend typecheck passed.
- Final integrated frontend command: `cd frontend && npm test -- src/features/procurement/materialWorkbook.test.ts src/features/procurement/MaterialWorkbookPanel.test.tsx src/features/ai-estimator-knowledge/KnowledgeMaterialModePanel.test.tsx src/features/procurement/ProcurementMaterialConfigurationPage.test.tsx --maxWorkers=2` passed 71 tests across 4 files. Frontend `npm run typecheck` and `npm run build` passed, with the existing large-bundle warning.
- Backend command: `cd backend && npm test -- tests/material-configuration-workbook.replica-set.test.ts tests/material-technical-details.test.ts --maxWorkers=2` passed 20 tests using an isolated replica set. No live database used.
- Browser verification used the real Material Mode component with mocked data in an isolated Vite instance at 1440px and 390px: initial collapse, Enter/Space toggling, retained 1200mm value, automatic opening for an invalid technical input and no horizontal overflow passed. Primary agent inspected both rendered screenshots. An initial fixture was incorrectly placed in the app-shell sidebar column; correcting fixture placement resolved it without product changes.
- Browser limitation: isolated mocked-component verification, not a live authenticated application flow. The fixture's HMR websocket produced a local-network warning; functional modules loaded. Full workspace suites, backend build and OCR were not run; no backend runtime changes were made. No lint script exists.
- No live imports, service restarts, migrations, dependency/lockfile changes, commits or deployment. Build outputs and TypeScript caches are ignored temporary artifacts. Screenshots and isolated browser/server are cleaned up after review.
