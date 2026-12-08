# Material Excel master creation and linked hierarchy dropdowns

Status: Implemented and verified in Mode A; spreadsheet desktop interaction remains unverified. Supersedes the brand-only plan.

Specification: [Material Excel import specification](../specs/2026-12-08-material-excel-new-brands-design.md).

## 1. Capture baseline and settle shared contracts
Owner: primary agent. Dependencies: none.
- Capture current dirty paths and relevant diffs; preserve preceding workbook changes.
- Trace existing master creation, normalized uniqueness, permissions, unit metadata, audit, preview signatures and transaction boundaries.
- Define authorized hierarchy reference data including valid empty destinations, proposed master creation preview data and stable-ID resolution. Primary agent owns shared types.
- Determine internal named-range/dependent validation design within the existing XLSX library and reader protections; retain legacy workbook parsing.
Acceptance: specification requirements 1–14 have consistent reference and import contracts, with no guessed unit conversions or persistence migration.

## 2. Provide hierarchy references and transactional master creation
Owner: backend implementer. Dependencies: task 1.
Owned areas: material workbook backend service/helpers, existing master creation helpers only where necessary, routes/OpenAPI if contract additions require them, and backend tests. No frontend/shared edits.
- Provide the existing authorized Main Basket/Sub Basket/Main Line tree, including empty destinations; do not derive dropdown choices solely from saved material rows.
- Validate complete destination paths and retain Main Line-bound import metadata. Reject mismatched/stale paths; preserve legacy direct-line imports.
- Resolve or propose Material Categories, Types, Brands, Material Names and material/pack units using existing naming and parent rules. Apply consistently to all supported brand references.
- Keep preview read-only and disclose only proposed masters used by valid material changes.
- On Apply, enforce existing master-create/import authority and create masters in dependency order inside the material-save transaction, with audits and idempotency receipt. Persist real stable IDs in materials.
- Handle repeated names, conflicting parents, inactive records, concurrent creations, stale previews and failed saves without duplicates or orphan records.
- Align runtime schemas and OpenAPI with shared contracts.
Acceptance: requirements 2–14, especially hierarchy enforcement, atomicity, permissions and no automatic hierarchy creation.

## 3. Add linked Excel dropdowns and import-preview integration
Owner: frontend implementer. Dependencies: task 1; backend contract from task 2 for integrated verification.
Owned areas: material workbook generation/parsing helpers, MaterialWorkbookPanel, material configuration query/API consumers, workbook guidance and frontend tests. No backend/shared edits.
- Fetch hierarchy references for catalogue templates, including blank templates.
- Add Main Basket dropdowns, dependent Sub Basket choices and dependent Main Line choices for the supported 100 material input rows. Use internal reference ranges, no macros/external links, and disambiguate identical child names by their full parent paths.
- Preserve Main Line-specific fixed destination metadata and existing technical columns, saved exports and legacy formats.
- Keep workbook reader security checks; allow only the internal reference structure needed for dropdown validation.
- Show proposed master creations and parents in the existing preview. After successful Apply, refresh category/type/brand/name/unit selectors.
- Update workbook instructions for dependent selections, invalid child reselection, new-master creation on Apply, and existing fixed workflow values.
Acceptance: requirements 1–5, 10–12 and 14; no general UI redesign or additional approval flow.

## 4. Test generated workbook behavior and persisted results
Owners: backend/frontend implementers within their owned test files; primary coordinates spreadsheet interaction validation. Dependencies: tasks 2 and 3.
- Inspect actual generated XLSX from both download actions: technical columns intact, real dropdown validations, correct internal reference lists/formulas, two baskets with same-named children, and empty destination Main Lines.
- If a spreadsheet engine is available, exercise the cascading selections and parent changes. Otherwise document that limitation and validate ranges/formulas plus importer rejection of incompatible paths; do not claim interactive spreadsheet verification.
- Replica-set tests: preview without writes; new category/type/brand/name/units in one import; mixed existing/new references; correct saved parent IDs; repeated names; inactive/ambiguous entries; conflicting parents; stale source; unauthorized actors; atomic rollback; retry and concurrent same-name imports.
- Rendered frontend tests: proposed creations, successful Apply selector refresh, failed/cancelled import state.
- Preserve technical-field, brand-specific, legacy-format, direct-line and Main Line-bound import regressions.
Acceptance: every specification acceptance criterion has evidence or an explicitly reported tooling limitation; no live data imports.

## 5. Integrate, review and perform final verification
Owner: primary agent, independent integrity reviewer then verification runner in Mode A. Dependencies: all writers finished.
- Review reference scope, parent mapping, normalized uniqueness, transaction boundaries, permissions, audit, preview signatures, idempotency and cache refresh.
- Resolve findings before final verification.
- Run focused frontend workbook/panel tests, backend replica-set tests, affected typechecks/builds, `git diff --check` and final status inspection.
- Record exact results, generated temporary artifacts, unrun checks and remaining limitations. No dependencies, migrations, service restarts, live imports, commits or deployments.

## Execution boundaries
Keep one parent task in progress. In Mode A, after task 1 settles the contract, backend work and frontend implementation can proceed in parallel on non-overlapping paths. Backend owns all backend reference/runtime/schema changes; frontend owns workbook/UI/query changes; primary owns shared contracts and integration. Final integrated tests wait for both writers. Independent review and final verification are sequential. In Mode B, implement and verify inline. Never overwrite unrelated dirty changes.

## Settled integration contract
- Baseline: /private/tmp/lisno-master-import-status.txt and /private/tmp/lisno-master-import-baseline.diff.
- Parent owns shared MaterialWorkbookNewMaster and MaterialCatalogueHierarchyEntry contracts. Backend masters_backend owns backend reference/master creation/validation/OpenAPI tests; frontend masters_frontend owns frontend generation/reader/preview/query/tests.
- Optional preview newMasters includes kind/name/categoryName/materialTypeName/purposes, without temporary IDs. Optional catalogue hierarchy includes stable basket/sub/line IDs, display paths and current revision/version, including valid empty material destinations.
- Preview uses a narrowly scoped internal typed reference overlay to validate proposed masters without persistence. Apply persists masters in the existing transaction and uses normal saved-reference validation. No public validation bypass.
- Preserve existing manual creation authority: material-name creation is currently Super Admin-only. Units use existing defaults without guessed dimension/conversion metadata.


## Final implementation and verification
- Added optional shared `newMasters` preview and stable-ID `hierarchy` export contracts. Catalogue templates fetch existing sub-linked destinations including empty material lines, and provide dependent Main Basket, Sub Basket and Main Line validation lists for 100 rows.
- New material categories, types, brands, names and material/pack units resolve during preview without writes and persist atomically on Apply. Existing manual permissions remain, including Super Admin-only creation of Material Names. New units use manual precision default 0 without invented conversions or dimensions.
- Existing technical columns and legacy workbook support preserved. Proposed creations are disclosed in preview; successful Apply refreshes master and material selector queries.
- Independent integrity review found and then confirmed resolution of renamed-master ID collisions. Deterministic allocation skips occupied IDs, preserves signed preview checks and parent relationships.
- Backend: `npm test -- tests/material-configuration-workbook.replica-set.test.ts` passed 25/25; affected material/master-option replica suites passed 35/35 before the final narrow collision fix. `npm run typecheck` passed after the fix.
- Frontend: focused materialWorkbook, MaterialWorkbookPanel and ProcurementMaterialConfigurationPage suites passed 73 tests (35/12/26). Final relevant reruns and `npm run typecheck` passed.
- Independent integrated verification: `npm run build` in backend and frontend passed; `git diff --check` and final status inspection passed. Existing frontend large-chunk warning remains.
- Actual generated XLSX checked for validation ranges, formulas, duplicate child names and formula length. Excel desktop automation failed with host GUI connection/AppleScript errors, so interactive Excel selection is not claimed. Isolated fixture: `/private/tmp/lisno-hierarchy-qa.xlsx`.
- Logs: `/private/tmp/lisno-masters-final-*`. Builds generated ignored dist/cache outputs. Full workspace suites, OCR and lint were not run; no repository lint script exists.
- No dependencies, migrations, live imports, service restarts, commits or deployments performed.
