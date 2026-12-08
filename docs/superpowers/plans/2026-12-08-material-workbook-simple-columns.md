# Simplify Material Configuration Excel columns

Status: Implemented and verified in Mode A. Desktop Excel interaction remains unverified.

Specification: [Approved workbook simplification specification](../specs/2026-12-08-material-workbook-simple-columns-design.md).

## 1. Capture baseline and settle import mapping
Owner: primary agent. Dependencies: execution-mode selection.
- Capture dirty paths and relevant existing diffs before editing or assigning writers; preserve all prior workbook work.
- Trace the current UI pack quantity mapping, including existing stored unit aliases, against workbook validation and export paths.
- Define a new workbook format with only Lead Time Days, numeric Pack Quantity and one Pack Unit, removing the generic Specification, clearFields and Brand Products columns. Keep all explicit technical columns and hierarchy dropdowns.
- Settle the smallest workbook-only mapping for numeric quantity and Material Unit before parallel writers start. Primary owns shared types; backend owns runtime schema/OpenAPI changes only if required. Preserve old format constants and parsers.
Acceptance: spec requirements 2–6; no material form or persistence-schema redesign.

## 2. Resolve numeric quantity without changing saved data
Owner: backend implementer in Mode A; primary in Mode B. Dependencies: task 1.
Owned areas: backend workbook service, named-reference mapping, relevant runtime/OpenAPI schemas and backend tests. No frontend/shared edits.
- Map new-format numeric Pack Quantity using the selected Material Unit through existing reference resolution, including new-unit preview references. Keep Pack Unit as the container field.
- Preserve established quantity precision, positivity and unit-purpose validation; reject missing or invalid contents-unit context with clear diagnostics.
- Omitted retired columns and blank updates preserve saved product data, specifications and legacy lead time. Do not clear fields implicitly or convert legacy lead-time categories into invented day counts.
- Keep permissions, transaction/audit behavior, signed preview, version checks, retry handling and old-format payloads unchanged.
Acceptance: spec requirements 2, 3, 5 and 6. Replica-set tests cover valid/fractional quantities, invalid unit context, existing aliases, new units, unchanged updates and retained brand/product details.

## 3. Generate and read simplified workbooks
Owner: frontend implementer in Mode A; primary in Mode B. Dependencies: task 1 contract; task 2 for integrated checks.
Owned areas: frontend materialWorkbook generation/parsing, sheet/reference helpers, workbook panel labels/instructions and focused tests. No backend/shared edits.
- Generate the new headers for both Main Line and catalogue templates and saved exports; preserve legacy readers rather than modifying their expected headers.
- Export Pack Quantity as a numeric-entry value instead of JSON; map it through the agreed contract without inventing a second unit field.
- Accept new unique workbook-local Material Row IDs for add rows. Keep saved database identity update-only; distinguish duplicate local IDs and missing linked-row references in diagnostics and instructions.
- Preserve hierarchy validation lists, hidden update identity, explicit technical fields and linked additional specifications. Ensure exports can reimport without losing hidden/omitted product data.
- Remove guidance for retired columns from new-format instructions. Explain that Pack Quantity uses Material Unit and Pack Unit identifies the container.
Acceptance: spec requirements 1–6. No general UI styling or form changes.

## 4. Integrate and verify requested behavior
Owner: primary; independent integrity reviewer followed by verification runner in Mode A. Dependencies: tasks 2 and 3, writers stopped.
- Inspect actual XLSX bytes from rendered Main Line and catalogue download actions: exact new columns, all technical fields, one lead-time field, one pack-unit field, linked hierarchy and intact update metadata.
- Test new add/local IDs, duplicate IDs, orphan linked specifications, numeric quantity mapping, older workbook formats, unchanged export/reimport and distinct per-brand specifications.
- Review preservation of fields removed from the sheet and the numeric quantity contract. Resolve findings before final checks.
- Run focused frontend workbook/panel/page tests and affected backend workbook replica tests; run backend/frontend typechecks and builds as affected, then `git diff --check` and final status inspection. No lint claim: repository has no lint script.
- Report exact results, unrun checks, build warnings and temporary artifacts. Attempt spreadsheet-engine interaction only if available; otherwise explicitly limit the claim to generated-file/parser/rendered tests.
Acceptance: all specification acceptance criteria have evidence or a stated tooling limitation.

## Execution and ownership boundaries
Only one parent task is in progress at a time. In Mode A, tasks 2 and 3 can run concurrently after the shared mapping is settled, on non-overlapping backend/frontend paths. Primary owns shared files, docs and integration. Review and final verification run sequentially after all writers finish. In Mode B, perform the same work inline without implementation subagents.

No dependencies, migrations, live imports, service restarts, commits, pushes or deployment are planned. Any removal affects newly generated workbook columns, not historical stored material data.


## Settled implementation contract
- Baseline: `/private/tmp/lisno-simple-columns-status.txt` and `/private/tmp/lisno-simple-columns-baseline.diff`.
- Parent owns shared types/docs/integration. Backend `simple_workbook_backend` owns runtime import mapping, validation/OpenAPI and tests. Frontend `simple_workbook_frontend` owns new-format generation/parser/guidance and tests.
- New format uses optional `packQuantityAmount` decimal string mapped from numeric Pack Quantity. Backend resolves its contents unit from selected Material Unit; legacy `packQuantity` remains supported and cannot be supplied together with the scalar.
- Match existing UI retention of a saved consumption/quantity unit alias when it matches the selected unit name/code; no invented conversion or quantity rounding.


## Final result and verification
- New v6 Main Line/catalogue templates and exports remove legacy leadTime, generic Specification, clearFields and Brand Products. They retain one Lead Time Days, one Pack Unit and numeric-entry Pack Quantity, all technical columns and linked hierarchy choices. Readers for versions 1–5 remain supported.
- New unique local Material Row IDs are supported for additions and linked specifications, independently of saved database IDs. Quantity scalar mapping resolves Material Unit, retains matching saved aliases and preserves unchanged historical quantities without unit IDs; changed/new quantities require unit context.
- Omitted product/specification and historical lead-time fields retain saved values. Updated panel, printable and PDF guidance; independent review identified obsolete JSON examples, removed by parent and re-reviewed with no outstanding findings.
- Backend: `npm test -- tests/material-configuration-workbook.replica-set.test.ts` passed 29 tests; `npm run typecheck` passed.
- Frontend focused materialWorkbook/MaterialWorkbookPanel/ProcurementMaterialConfigurationPage tests passed 76 tests; `npm run typecheck` passed. Final panel rerun after text correction passed 12 tests.
- Independent final verification: backend and frontend `npm run build` passed; `git diff --check` passed; final status inspected. Existing frontend large-chunk warning remains (largest JS 4,283.11 kB).
- Rendered download tests inspect actual XLSX bytes. Desktop Excel interaction was not verified; full suites/OCR were not run. No lint script exists.
- Logs `/private/tmp/lisno-simple-columns-final-{panel,backend-build,frontend-build,diff-check,status}.log`. Builds generated ignored dist and TypeScript cache outputs.
- No dependencies, migrations, live imports, restarts, commits or deployments performed. Unrelated dirty work preserved.
