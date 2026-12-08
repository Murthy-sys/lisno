# Main Line material template field parity

Status: Implemented and verified under approved Mode A.

Baseline captured at `/private/tmp/lisno-parity-status.txt` and `/private/tmp/lisno-parity-baseline.diff`. Parent owns shared contracts; backend and frontend have separate writers.

Contract settled: optional `templateTypes` carries stable category/type identity and current new-item specification references. Existing saved-item specification references remain unchanged for legacy export compatibility. Frontend supplies the 12 currently visible common technical fields.

Specification: [Main Line template field parity](../specs/2026-12-08-main-line-template-field-parity-design.md).

## 1. Trace and capture the baseline
Owner: primary agent.
Dependencies: none.
- Capture dirty paths and relevant diffs before editing; preserve previous workbook and material-form changes.
- Trace Main Line Download template, selected-type download, material form definition selection, and backend reference generation.
- Confirm the minimum reference data required to link each prepared material row to its category/type and applicable specification definition.
Acceptance: one agreed mapping contract, using existing stable identifiers and workbook sheets.

## 2. Prepare field sets from the selected Main Line
Owner: backend/reference slice; primary agent owns shared contracts.
Dependencies: task 1.
Affected areas: `backend/src/services/material-configuration-workbook.service.ts`, relevant workbook reference helpers and tests; shared workbook types only if necessary.
- Reuse the material form's definition-selection rules for categories/types configured under the selected Main Line.
- Supply sufficient context to keep different types' fields separate; reuse existing data where sufficient.
- Exclude unrelated Main Lines and global catalogue definitions.
- Keep the empty-Main-Line case explicit: common technical fields, with additional type fields provided through the existing type filter.
- Preserve permissions, revision checks, saved export values and legacy product data.
Acceptance: correct field sets for two different Main Lines and multiple types within one line, without changing persistence behavior.

## 3. Generate matching, ready-to-fill templates
Owner: frontend workbook slice.
Dependencies: task 1 and the reference contract from task 2.
Affected areas: `materialWorkbook.ts`, `materialWorkbookSheets.ts`, `MaterialWorkbookTypeFilter.tsx`, `MaterialWorkbookPanel.tsx` only where required, and their tests.
- Prepare the 12 current material technical fields, including measurement units.
- Prepare applicable additional specification fields for each category/type with the existing stable keys, readable labels, required status and allowed choices.
- Generate distinct linked blank material/specification blocks for configured types using Material Row ID. Do not copy saved material values or mark new template rows as updates.
- Omit Product Model, Product Code and Technical Datasheet from new template blocks while retaining older workbook parsing and saved-item export compatibility.
- Ensure untouched scaffold rows cannot create records or clear saved data. Keep existing import size limits and invalid-link checks.
Acceptance: downloaded templates match the relevant material-item fields, including empty-line and selected-type cases.

## 4. Verify the download action and round trip
Owner: implementation owners for their tests, then primary integration owner.
Dependencies: tasks 2–3.
- Exercise the actual Main Line Download template button with the real workbook generator; capture and inspect the resulting XLSX bytes.
- Assert common12 fields, applicable type-specific fields, separate links for multiple types, and absence of removed product fields in new template entries.
- Fill measurement, text and additional type values; verify parse → preview/apply → reopen on the correct material using an isolated replica set where persistence is exercised.
- Check unrelated-line exclusion, blank scaffolding, invalid linkage, required-field errors, legacy workbook compatibility and retained saved product values.
Acceptance: every specification acceptance criterion has focused evidence, including the actual download path.

## 5. Review and final verification
Owner: primary agent; Mode A uses independent integrity review followed by final verification.
Dependencies: all writers finished.
- Review the integrated diff for identity mapping, definition selection, accidental data loss and scope expansion.
- Run focused workbook/UI and backend tests, typechecks and affected builds. Run replica-set tests for changed transactional paths.
- Inspect a workbook captured from the download action and verify template contents against the material form's fields.
- Run `git diff --check` and inspect final status. Record exact results, generated artifacts and unrun checks.
- No live imports, migrations, existing-service restarts, dependencies, commits or deployment.

## Execution boundaries
In Mode A, backend/reference tracing and frontend download-path investigation may run in parallel after baseline capture. Settle the shared contract before dependent implementation. Backend and frontend writers own non-overlapping paths; shared files remain with the primary agent. Run integrated review and verification sequentially after writers finish.

In Mode B, perform the same work inline. Keep one parent task in progress. Preserve unrelated dirty changes in both modes.

## Verification results
- Independent integrity review: no blocking findings. Current template definitions remain separate from historical saved-item export definitions.
- Frontend workbook/panel tests: 33 passed, including the rendered Download template action and inspection of its actual XLSX bytes.
- Frontend material form/page regressions: 41 passed across KnowledgeMaterialModePanel.test.tsx and ProcurementMaterialConfigurationPage.test.tsx.
- Backend material-configuration-workbook.replica-set.test.ts: 17 passed using an isolated replica set, including generated template -> parser -> preview/apply -> reopen; multiple types/lines, blank scaffolds, required fields and historical-value preservation.
- Frontend and backend typechecks and production builds passed. Frontend retains the existing large-chunk warning (main JS approximately 4.28 MB).
- git diff --check passed; unrelated dirty work preserved.
- Logs: /private/tmp/lisno-parity-final-form-tests.log, /private/tmp/lisno-parity-final-backend-build.log, /private/tmp/lisno-parity-final-frontend-build.log, /private/tmp/lisno-parity-final-status.txt.
- No browser session: rendered interaction tests inspected actual generated XLSX. Full suites and OCR were not run; no lint script exists.
- No dependencies, live imports, migrations, restarts, commits or deployment. Builds produced ignored dist outputs and TypeScript caches.
- Existing compatibility limit: category/type import uses the established unique-name resolver, so master renames after downloading can require a fresh template.
