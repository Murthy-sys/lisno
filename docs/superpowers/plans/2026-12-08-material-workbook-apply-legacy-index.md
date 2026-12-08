# Workbook Apply legacy index fix: task plan

Status: Code, isolated verification and backup preparation complete. Awaiting explicit local index activation authorization.

Specification: [Workbook Apply legacy index](../specs/2026-12-08-material-workbook-apply-legacy-index-design.md).

## 1. Establish baseline and reproduce safely
Owner: primary. Dependency: execution-mode selection.
Capture dirty paths and relevant pre-edit contents. Trace workbook Apply errors and existing index migration tests. Reproduce the legacy-index conflict with the same type name in different categories using an isolated replica-set database. Do not replay the user's Apply request.
Acceptance: demonstrate the matching failure without changing local user records.

## 2. Provide a bounded actionable error
Owner: backend implementer in Mode A; primary in Mode B. Dependency: task 1.
Owned area: workbook master persistence/error handling in backend/src/services/material-workbook-masters.ts or the existing workbook service boundary, selected after tracing. Translate only the verified legacy material-type uniqueness conflict into an actionable ApiError. Do not mask unrelated errors, disclose database details, relax validation or change general permissions. Avoid redundant wrappers or new dependencies.
Acceptance: both import entry points explain the required configuration update instead of returning the generic 500 for this known conflict.

## 3. Verify migration and regression behavior
Owner: backend test implementer in Mode A; primary in Mode B. Dependency: agreed error contract from task 1.
Owned area: existing material-type index migration and workbook replica-set test files. Extend only missing coverage.
Verify legacy-conflict response, category-scoped same-name types, same-category duplicate rejection, global non-type uniqueness, migration idempotency, rollback conflict reporting, and unchanged material records. Retain Procurement/Super Admin and unauthorized-role coverage.
Tasks 2 and 3 may proceed in parallel with disjoint source/test ownership after contract agreement. Final runs follow stopped writers.

## 4. Prepare local activation and recovery evidence
Owner: primary. Dependency: migration review and isolated verification.
Target: local lisno_demo, collection aiEstimatorKnowledgeMaterialOptions; existing migration backend/scripts/material-type-category-index.ts.
Inspect available backup tooling. Create a private restorable backup, retain index metadata, and verify recovery into an isolated target without modifying lisno_demo. Keep backup contents and credentials out of logs and reports. Prepare an exact scoped activation command and rollback procedure using the existing migration. Record backup verification evidence and a fresh read-only dry run. Determine how material-option writes will be quiesced; do not claim quiescence without evidence or stop user services without authorization.
If safe backup verification or quiescence cannot be established, report the precise blocker. Do not substitute unverified flags.
Acceptance: concrete activation/recovery package prepared for approval; no local application data or indexes changed.

## 5. Independent review and integrated checks
Owner: primary; integrity_reviewer followed by verification_runner in Mode A. Inline equivalents in Mode B. Dependency: all writers stopped.
Review error classification, transaction rollback, permissions, index protection and recovery procedure. Run affected isolated migration/workbook tests, backend typecheck/build and git diff --check. Compare dirty-path baseline. No frontend changes expected; run frontend checks only if a justified frontend edit becomes necessary.
Acceptance: specification invariants supported by test evidence; limits stated clearly.

## 6. Explicitly authorize and activate the local index transition
Owner: primary. Dependency: tasks 4–5 complete AND explicit approval of the local index action/window.
Present exact target, verified backup/recovery evidence, dry-run results and the brief write-quiescence requirement. Ask once for authorization to run the existing migration against local lisno_demo. Spec/plan/mode approvals do not authorize this operational action.
After approval, establish the agreed quiesced window, take a final dry run immediately before execution, and apply with verified prerequisites and a fresh metadata path. Verify replacementsPresent=true, legacyPresent=false, no conflicts, and unchanged record contents/counts. Repeat read-only checks for idempotent readiness. Resume writes only after protection is verified. On partial failure retain quiescence and inspect; never remove data to force success.
No restart, customer workbook Apply, production action, commit or push is included. The user previews the workbook again and applies it themselves.

## Acceptance mapping
Matching error and safe response: tasks 1–3. Uniqueness, immutable records and migration/recovery guarantees: tasks 3–6. Authorized role behavior: tasks 3 and 5. No automatic customer import: all tasks.

## Prepared local activation evidence
- Backup archive: `/private/tmp/lisno-index-backup-a1GRNy/lisno_demo.archive.gz` (private directory, archive mode 0600).
- Restore verification: `/private/tmp/lisno-index-backup-a1GRNy/verification.json`. Full archive restored to an isolated ephemeral replica set (222 collections); affected collection records and index definitions match the live source. Temporary replica was stopped. This verifies the archive restores and the affected collection matches; it does not establish a whole-database point-in-time snapshot.
- Seven material-option records; before/after/restore digest agrees. Index metadata retained in `index-metadata-before.json` in the same private directory.
- Refreshed read-only report: `pre-approval-dry-run.json` in the same directory. Both replacements and legacy index present; no conflicts or invalid/duplicate data.
- Local backend port 3000 is active. Activation must include an explicitly authorized brief pause of local backend writes (re-resolve current process), check that material writes/transactions are drained, then resume after verification. If draining cannot be established, do not proceed. No service pause has occurred.
- After explicit target/window authorization, refresh backup/dry-run if source changed. Final command from backend: `node --import=tsx --import=dotenv/config scripts/material-type-category-index.ts --database=lisno_demo --apply --backup-verified --writes-quiesced --index-metadata=/private/tmp/lisno-index-backup-a1GRNy/activation-index-metadata.json`. This path must not already exist.
- Verify legacy absent, replacement protection present and seven records/digest unchanged. Recovery procedure is documented in the existing migration module; never delete or rename records to force rollback.

## Final code verification
- Independent integrity review: no blocking findings.
- Workbook, index migration, authorization-policy and route-operation tests: 160 passed across four files.
- Backend typecheck/build and git diff --check passed. Dirty status set preserved (326 entries).
- Logs: /private/tmp/lisno-index-fix-final-*.log.
- Full workspace suites and browser imports not run. No live index writes, data imports or service pauses performed.
