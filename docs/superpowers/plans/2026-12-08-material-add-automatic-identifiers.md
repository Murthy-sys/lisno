# Automatic identifiers for added Excel materials: task plan

Status: Implemented and verified (Mode A).

Specification: [Automatic identifiers](../specs/2026-12-08-material-add-automatic-identifiers-design.md).

## 1. Capture baseline and confirm identity flow
Owner: primary. Dependency: execution-mode selection.
- Capture dirty paths and existing target contents/diffs before writers start.
- Trace Main Line and catalogue parsing through preview and Apply, including saved identity generation, retry deduplication, and child specification joins.
- Confirm explicit add is the only operation for which a leftover saved ID is discarded. Preserve backend add/update command validation.
Acceptance: spec criteria 1, 2 and 5 have identified implementation paths; unrelated work remains preserved.

## 2. Implement workbook parsing and reference generation
Owner: frontend implementer in Mode A; primary in Mode B. Dependency: task 1.
Owned files: frontend/src/features/procurement/materialWorkbook.ts, materialWorkbookSheets.ts and materialWorkbook.test.ts.
- Accept explicit add with blank identifiers; omit any leftover saved ID from the add command.
- Reserve supplied workbook-local references before generating missing references, preventing collisions with later rows. Keep references deterministic for the same workbook.
- Preserve valid explicit reference links and existing duplicate-reference validation. Do not infer parent links from unlinked child-sheet row order.
- Preserve ordinary update identity checks and current hierarchy/technical/value validation.
- Cover both Main Line and catalogue paths and supported workbook formats with focused tests.
Acceptance: spec criteria 1–5 at parser level; verify multiple blank-ID additions, copied hidden IDs, generated-reference collisions, linked child fields, main-sheet technical fields and update errors.

## 3. Align import guidance and prove saved identities
Owner: primary. Dependency: task 2; discovery for backend checks may run concurrently with task 2 in Mode A.
Owned areas: additional affected guidance/reference files and backend workbook regression tests. The primary does not edit task 2 files while its writer runs.
- Update guidance in the workbook panel/reference/PDF where it incorrectly requires an ID for an ordinary addition. Have the task 2 owner update guidance in its owned files.
- Verify existing backend creation generates distinct saved IDs, preserves copied source items, and retains idempotent retry behavior.
- Add a focused backend regression if existing coverage does not prove the approved acceptance criteria. Change backend behavior only if necessary for this bounded requirement; preserve authorization, transaction and audit contracts.
- No schema/index migration, dependencies, live imports or restarts.
Acceptance: spec criteria 1, 2 and 5 through persistence; user guidance matches actual behavior.

## 4. Integrated review and verification
Owner: primary; independent integrity_reviewer then verification_runner in Mode A. Dependency: all writers stopped.
- Review explicit add/update separation, supplied/generated reference collisions, child-sheet association, source-item preservation and retry behavior.
- Run focused frontend workbook tests and any affected panel tests; run affected frontend typecheck/build.
- Run relevant isolated backend workbook replica-set tests if needed for persistence evidence; run backend typecheck/build if backend sources change.
- Run git diff --check and inspect final status against the captured baseline.
- Report exact results, any unrun desktop Excel interaction, generated artifacts and remaining limits. Do not imply the separate pending category-index migration was executed.
Acceptance: all specification criteria have test evidence or a clearly stated limitation.

## Execution and ownership
One parent task in progress at a time. In Mode A, primary read-only backend discovery can run alongside the bounded frontend writer after the identity contract is settled. Source writes remain non-overlapping; review and final verification follow completed writers sequentially. In Mode B, all implementation and equivalent review/verification run inline. Keep scope small; do not create additional abstractions or agents without independent work.

## Verification outcome
- Independent integrity review: no blocking findings.
- Frontend workbook and rendered panel tests: 54 passed.
- Backend workbook replica-set suite: 34 passed using an isolated database.
- Both workspace typechecks and builds passed. Frontend retains the existing large-chunk warning.
- git diff --check passed; dirty-path set preserved.
- No live imports, migrations or restarts. Full workspace suites and desktop Excel/browser import QA were not run.
- Logs: /private/tmp/lisno-auto-ids-final-*.log. Build outputs are ignored frontend/dist, backend/dist and TypeScript caches.
