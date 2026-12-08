# Flexible material values in Excel imports

Status: Mode A implementation and integrated verification complete; local database index activation pending explicit authorization.

Specification: [Flexible material values](../specs/2026-12-08-material-import-flexible-values-design.md).

## 1. Capture baseline and settle scoped identity
Owner: primary. Dependencies: execution-mode selection.
- Capture dirty paths and target diffs, preserving all existing workbook and unrelated work.
- Trace Material Type name matching, creation, renaming, reference validation and technical-definition selection across manual and workbook consumers.
- Settle category-scoped Material Type identity: same category/name reuses the existing ID; different category/same name gets a new ID. Category and Brand uniqueness stay unchanged.
- Establish handling for legacy category-less types and pinned saved IDs without arbitrary name matching or reparenting.
- Confirm shared public contracts need no change; primary owns any unavoidable shared changes and communicates them before writers start.
Acceptance: specification requirements 1–3 and 5; existing IDs and definitions remain authoritative.

## 2. Implement scoped persistence and prepare index transition
Owner: backend persistence implementer in Mode A; primary in Mode B. Dependencies: task 1.
Owned areas: MaterialOption model/index definitions, manual master creation/rename checks, approved migration helper/script and isolated tests. No workbook/frontend/shared edits.
- Scope Material Type uniqueness by category while preserving Category/Brand uniqueness. Keep legacy category-less records supported without silently relocating them.
- Update manual creation/rename checks and duplicate diagnostics to use the same scope as persistence; preserve permissions and audit records.
- Prepare an idempotent index transition using existing repository migration conventions. Dry run reports existing index state and conflicts without writes.
- Define safe index ordering, verification, backup prerequisites and recovery. Rollback must report when cross-category duplicate names prevent reinstating the old global uniqueness; never delete or rename user records to force rollback.
- Test old-index transition and repeated runs against isolated replica-set fixtures, including category-less records and conflicts. Do not run migration against a live database.
Acceptance: scoped uniqueness is enforced; index transition is reviewable; stored IDs and references are unchanged. Share exact identity/index contract with task 3.

## 3. Update workbook master resolution and validation
Owner: backend workbook implementer in Mode A; primary in Mode B. Dependencies: task 1; task 2 contract for integrated tests.
Owned areas: workbook master planner, label/reference resolution, workbook orchestration and workbook tests. No model/manual-master/migration/frontend/shared edits; primary coordinates any shared validator dependency.
- Resolve entered categories, then category-scoped types, then scoped material names. Accept new valid values and create them only on Apply.
- Include parent identity in deterministic proposed IDs and preview signatures where necessary. Retain collision handling after rename/recreate and stable resolution across catalogue groups.
- Update relevant workbook/reference consumers so duplicate type names across categories cannot pick another category's type or specification definition.
- Suppress secondary Material Name errors caused solely by failed category/type resolution; report the actionable parent error.
- Preserve inactive-master rules, role authority, quantity/date/role/file validation, technical specification rules, hierarchy restrictions and legacy workbook support.
- Preserve transactional rollback, audit, version checks and idempotent retry under concurrent same-name imports.
Acceptance: specification requirements 1–8; new cross-category types do not alter existing materials or inherit another type's specifications.

## 4. Check affected frontend consumers and guidance
Owner: primary. Dependencies: task 1 audit; tasks 2–3 contract.
Owned areas: only affected workbook preview/instructions and material selector tests/components if the identity audit demonstrates a necessary change.
- Ensure dropdowns and previews use stable IDs and category context when names repeat.
- Keep new values visible after Apply using existing query invalidation.
- Explain that material names can be new while hierarchy and technical rules remain constrained. No new screens, fields, styling or approval steps.
Acceptance: existing material UI works with same-named types under different categories; no unrelated visual changes.

## 5. Integrate, review and verify
Owner: primary; independent integrity reviewer then verification runner in Mode A. Dependencies: tasks 2–4 complete, all writers stopped.
- Verify two unequal categories sharing a type name and separate material names/specification definitions. Check correct IDs through preview, Apply, exports, selector loading and subsequent updates.
- Test same-scope reuse, distinct-scope creation, repeated rows, rename/recreate, inactive entries, unauthorized creation, concurrent imports, retry and rollback.
- Confirm preview writes nothing, older workbook formats still import, hierarchy mismatches fail and technical optional/required behavior is unchanged.
- Run focused workbook/master-option and migration replica-set tests; relevant rendered frontend tests if affected; backend/frontend typechecks/builds where affected; `git diff --check` and final status inspection.
- Review migration dry-run output from isolated fixtures and document exact live prerequisites. No live migration, restart, deployment or data mutation is included.
- Report checks, unrun checks, artifacts and any activation dependency clearly. Do not claim the live database accepts cross-category duplicate names until its index transition has actually been performed and verified.
Acceptance: every specification acceptance criterion has evidence or an explicit remaining operational dependency.

## Parallel work and ownership
Keep one parent task in progress. In Mode A, tasks 2 and 3 can run concurrently only after task 1 settles identity/index boundaries. They own separate persistence/manual-master versus workbook files. Primary handles shared validators/contracts and frontend integration, preventing overlapping edits. Independent review follows integration; final verification follows resolved findings. In Mode B all work is performed inline.

## Operational boundaries
No dependencies, commits, pushes, service restarts or deployments planned. Migration implementation and isolated tests are authorized by the approved scope; live migration execution is not. If a live transition is needed, first prepare the exact command, target, backup/rollback instructions and read-only dry-run evidence, then request explicit authorization for that concrete action.


## Settled contract and ownership
- Baseline `/private/tmp/lisno-flexible-values-status.txt` and `/private/tmp/lisno-flexible-values-baseline.diff`.
- `flexible_persistence` owns option model/manual services/index migration and tests. `flexible_workbook` owns workbook planner/resolver/orchestration and tests. Primary owns frontend checks/docs/integration.
- Type uniqueness: categoryId + normalizedName, partial index for material_type; null/missing category is one legacy scope. Other kinds retain kind + normalizedName uniqueness. Legacy manual creation looks up categoryId:null explicitly.
- Migration is prepared/tested only against isolated fixtures; no live execution is authorized.

## Integrated review and activation evidence
- Independent review identified and resolved two compatibility defects: retain the exact saved category-less type for an unchanged historical category/type pair; resolve catalogue reconciliation by exact saved/inferred category rather than input order. Ambiguous matches and colliding inferred backfills are reported conservatively.
- The legacy workbook regression also checks retention of the pinned specification definition and value; newly added rows still resolve to the category-scoped type.
- Read-only inspection on 2026-12-08 of the explicitly configured loopback database `lisno_demo` found 7 material options, the old global index present, replacement indexes absent, and zero invalid records, index conflicts, scoped duplicates or rollback duplicate groups. Report: `/private/tmp/lisno-flexible-local-index-dry-run.json`. No database records or indexes were changed.

### Remaining local activation procedure (not executed)
The approved implementation excludes live migration. Obtain explicit authorization for local `lisno_demo` before proceeding:
1. Stop/quiesce all material-option writers and verify a restorable database backup using the configured URI without printing credentials. Keep the backup outside tracked sources; do not claim it is verified until verified.
2. Repeat the final read-only inspection from `backend/`:
   `node --import=tsx --import=dotenv/config scripts/material-type-category-index.ts --database=lisno_demo`
3. With verified backup and quiesced writers, execute the same command with `--apply --backup-verified --writes-quiesced --index-metadata=/private/tmp/lisno-material-type-index-before-<unique-run>.json`.
4. Verify replacement indexes present, old index absent, and no conflicts; reload the backend with the new code before resuming imports.
5. If recovery is required, inspect again. `--rollback` with the same prerequisites and a fresh metadata path recreates old protection before removing replacements, but refuses rollback after duplicate type names span categories. Never delete or rename user records to force rollback; retain the new indexes/code or use a separately authorized backup recovery.

## Final verification
- Independent integrity review: no remaining blocking findings after legacy saved-pair and reconciliation repairs.
- Backend: `npm test -- tests/material-configuration-workbook.replica-set.test.ts tests/material-master-options.replica-set.test.ts tests/material-type-category-index.replica-set.test.ts tests/material-master-catalogue-reconciliation.test.ts` passed 49 tests across 4 files. Initial sandbox port EPERM resolved by isolated replica-set test escalation; no live database used by tests.
- Frontend: `npm test -- src/features/ai-estimator-knowledge/MaterialMasterSelect.test.tsx src/features/procurement/materialWorkbook.test.ts src/features/procurement/MaterialWorkbookPanel.test.tsx` passed 54 tests. Accepted by final verifier; frontend sources unchanged afterward.
- Backend and frontend each: `npm run typecheck && npm run build` passed. Existing frontend chunk-size warning remains (largest JavaScript bundle 4,283.31 kB).
- `git diff --check` passed; existing dirty workspace preserved. No lint script exists. Full workspace suites and desktop Excel interaction were not run.
- Logs: `/private/tmp/lisno-flexible-final-{backend-tests,backend-build,frontend-build,diff-check,status}.log`; frontend test log `/private/tmp/lisno-flexible-frontend-tests.log`.
- Generated ignored outputs: backend/dist, frontend/dist and TypeScript caches. No dependencies, commits, seeds, live imports, live migrations or restarts performed.
- Outcome: code accepts new scoped material values while preserving hierarchy and technical validation. Running `lisno_demo` still needs the prepared index transition above; live behavior is not yet activated.
