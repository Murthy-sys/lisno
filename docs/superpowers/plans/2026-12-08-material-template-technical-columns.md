# Material template explicit technical columns

Status: Implemented and verified under approved Mode A.

Baseline: /private/tmp/lisno-columns-status.txt and /private/tmp/lisno-columns-baseline.diff. Parent owns shared column definitions; columns_frontend owns workbook generation/parser/UI tests; columns_backend owns backend regression/service slice.

Specification: [Material template explicit technical columns](../specs/2026-12-08-material-template-technical-columns-design.md).

## 1. Establish column mapping and preserve the baseline
Owner: primary agent. Dependencies: none.
- Capture current dirty paths and relevant diffs before implementation; preserve all preceding workbook changes.
- Map the 20 approved column labels to the existing 12 technical keys and eight unit values.
- Trace supported header layouts, brand selectors and technical-value validation. Settle column/child-row equivalence and conflict rules before delegating edits.
- Own any shared workbook contract changes in `shared/knowledge/materialConfigurationWorkbook.ts`.
Acceptance: requirements 1, 2, 5 and 6 have a single mapping that reuses current persistence and API shapes.

## 2. Generate and parse the explicit columns
Owner: frontend workbook implementer. Dependencies: task 1.
Owned areas: `frontend/src/features/procurement/materialWorkbook.ts`, `materialWorkbookSheets.ts`, their tests, and `MaterialWorkbookPanel.test.tsx`; panel implementation only if needed for download integration.
- Add all 20 named columns to Main Line and catalogue templates in the approved order.
- Put common technical values in those columns; retain additional type-specific fields on the linked sheet.
- Export unambiguous saved values into columns and preserve distinct brand/product values through existing selectors and linked rows.
- Parse both old and new layouts into existing technical-value payloads. Accept equivalent duplicate sources, reject conflicts, preserve blank optional values and reject incomplete unit-only edits.
- Update workbook guidance without changing the material form or general Configuration UI.
- Add actual download-action tests that inspect the generated XLSX main-sheet headers for both template paths.
Acceptance: requirements 1–8; all 20 columns appear in the primary worksheet, with no placeholder values saved as defaults.

## 3. Verify import, persistence and compatibility
Owner: backend workbook implementer. Dependencies: task 1 for fixture preparation; task 2 for final round-trip execution.
Owned areas: backend workbook regression tests and workbook service/helpers only if existing normalization needs a bounded correction. Do not edit frontend/shared files.
- Fill all 12 values and eight units in a generated workbook and exercise real parsing, preview, apply and reopen using an isolated replica set.
- Verify full basket hierarchy and two distinct Main Lines, current applicable type definitions, required/choice validation, legacy layouts and historical product preservation.
- Verify equivalent duplicates, conflicting sources, blank scaffolds, unit-only input, multiple brand values and stale-version rejection.
- Preserve established authorization, atomicity and stable source identities; no live imports or database migrations.
Acceptance: persisted fields match the material form, unsupported edits fail explicitly, and unrelated records remain unchanged.

## 4. Integrate, review and verify
Owner: primary agent, with independent integrity reviewer and verification runner in Mode A. Dependencies: tasks 2 and 3 complete.
- Review the integrated diff against the captured baseline and all specification acceptance criteria.
- Resolve review findings before final verification.
- Run focused workbook/panel tests and backend replica-set workbook tests, then affected frontend/backend typechecks and builds.
- Inspect real generated XLSX bytes from rendered download-action tests, not a mocked generator. Confirm all 20 columns and value/unit round trips.
- Run `git diff --check` and inspect final status. Record exact results and unrun checks in this plan.
- No dependencies, service restarts, live imports, migrations, commits or deployment.

## Execution and ownership
Keep one parent task in progress. In Mode A, after task 1 settles the contract, frontend implementation and backend regression preparation can proceed in parallel on the non-overlapping paths above. Final round-trip tests wait for the integrated generator/parser. Review then final verification are sequential. In Mode B, the primary agent performs the same work inline. Do not overwrite unrelated dirty changes or cross ownership boundaries without coordination.

## Integrated mapping decision
New main-sheet technical entries use the existing specificationRows payload with optional source `material_column` and their actual material row number. Linked-sheet entries retain existing row identity. Backend validation distinguishes source namespaces, constrains column entries to the 12 supported technical keys and matching parent row, preserves total entry limits, and reports errors against the actual main sheet and field. This is import metadata only; no persistence or authorization change.

## Writer verification
- Frontend: 70 focused tests passed across materialWorkbook.test.ts, MaterialWorkbookPanel.test.tsx and ProcurementMaterialConfigurationPage.test.tsx, including both real download actions and ordered 20-column XLSX assertions. Typecheck passed.
- Backend: 18 material-configuration-workbook.replica-set.test.ts tests passed, including all12 values/eight units across two Main Lines, blank preservation, scoped duplicates, source metadata validation/error location and OpenAPI parity. Typecheck passed.
- Independent review identified missing OpenAPI source metadata; backend corrected the strict schema and added a regression.
- No dependencies, live imports, migrations, restarts or commits. Independent review completed with no remaining blockers; final builds passed.

## Final integrated verification
- Independent integrity review: no remaining blockers after OpenAPI correction.
- Backend and frontend `npm run build`: exit 0. Frontend retains existing >500 kB chunk warning (main JS approximately 4.28 MB).
- `git diff --check` and `git status --short`: exit 0. All unrelated dirty work preserved.
- Logs: /private/tmp/lisno-columns-final-backend-build.log, /private/tmp/lisno-columns-final-frontend-build.log, /private/tmp/lisno-columns-final-status.txt.
- Actual rendered download tests inspected both generated XLSX files; no separate browser run. Full suites/OCR not rerun; repository has no lint script. Ignored dist outputs and TypeScript caches generated.
- No live data imports, service restarts, dependencies, migrations, commits or deployments.
