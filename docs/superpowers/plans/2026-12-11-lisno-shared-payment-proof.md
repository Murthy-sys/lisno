# Shared Lisno payment proof: task plan

Status: specification and task plan approved; Mode A code implementation verified; local index application awaits exact-target authorization.

Source: [approved specification](../specs/2026-12-11-lisno-shared-payment-proof-design.md).

## 1. Capture baseline and settle migration interface
Owner: primary. Capture current dirty paths and affected diffs, preserving earlier payment summary and installment work. Inspect signoff receipt submission/verification, model indexes, replay/file checks and existing repository migration conventions. Fix ownership before assigning dirty files.

Document the exact legacy index key/options and expected reference indexes. Define a native-collection migration interface supporting dry run, explicit apply and safe rollback/conflict reporting. Never invoke broad syncIndexes or startup index removal. No live writes in this task without separate exact-target authorization.

Acceptance: approved spec migration scope and immutable-history constraints.

## 2. Change receipt duplicate validation and focused tests
Owner: backend service slice. Depends on task 1. Own `backend/src/services/signoff-payments.service.ts`, `backend/src/models/ClientSignoffPaymentReceipt.ts`, and `backend/tests/signoff-payments.replica-set.test.ts`.

Remove fileHash from duplicate submission/verification predicates and the verified-file unique index declaration. Keep normalized reference checks and their database unique indexes. Retain file hash for integrity, storage and replay/digest identity. Update safe error messages to describe reference conflicts only. Preserve all current balance/allocation limits, pending reservations, actor checks, audit and transaction fences.

Test same proof/different references within one project and across two unequal projects; independent partial-payment verification; same normalized reference/different proof; verification concurrency; exact replay; overpayment prevention; file integrity and existing PMC-fee independence. Update earlier file-conflict expectations to the approved new policy without weakening reference tests.

Acceptance: all service and accounting acceptance criteria.

## 3. Implement targeted index migration and tests
Owner: migration slice; may run parallel with task 2 after interface settles. Own new focused files under `backend/src/migrations` and their tests, plus a narrowly scoped existing runner/package entry only if repository conventions require it. No service/model edits by this writer.

Dry run must read index metadata and safely summarize conflicts with no writes or customer details. Apply validates exact expected legacy unique partial index, confirms reference protections, captures metadata and removes only the verified-file unique index. Missing legacy index is an idempotent no-op; unexpected index shape fails safely. Rollback first checks duplicate verified hashes and refuses restoration if uniqueness is no longer possible. Do not delete or alter receipts to make rollback pass.

Document backup and rollback procedure, explicit target selection and final dry-run requirement. Test apply/reapply, dry-run immutability, unexpected metadata, reference index preservation, rollback success and conflict refusal using isolated MongoDB.

Acceptance: approved migration criteria. Application-database apply remains a later separately authorized action.

## 4. Reconcile frontend feedback and operational notes
Owner: primary or frontend slice, frontend-only explicit ownership. Depends on settled service semantics. Inspect `SignoffPaymentPanel.test.tsx` and affected error expectations. Update obsolete shared-file rejection tests/copy; preserve actionable duplicate-reference error behavior and review controls. Avoid unrelated styling changes.

Prepare concrete operator instructions for the existing local database: code alone cannot remove an existing Mongo unique index. Perform read-only dry run when local access is available. Report backup readiness and exact proposed target/action before seeking application-database apply authorization. Do not verify the pending receipt automatically.

## 5. Independent review and integrated verification
Depends on all writers finished. Mode A: integrity reviewer then verification runner. Mode B: primary performs both sequentially.

Review identity, reference uniqueness under concurrency, replay/file integrity, financial balances and migration blast radius against baseline.

Focused commands:

```sh
cd backend
npm test -- tests/signoff-payments.replica-set.test.ts
npm run typecheck
npm run build
```

Run the new migration test suite, including isolated replica tests if needed, and relevant additional payment tests if shared behavior changes.

```sh
cd frontend
npm test -- src/features/workflow/SignoffPaymentPanel.test.tsx
npm run typecheck
npm run build
```

Run `git diff --check` and `git status --short`. No lint script exists. Tests must use isolated databases. Rendered error/review interaction tests cover the affected UI; no real payment submission or verification is authorized.

Report exact checks/results, changed files, unrun checks and migration status. Clearly distinguish implemented code from applied database changes. No commit, deployment, seed, record rewrite or automatic verification.

## Execution boundaries
One parent task in progress. Mode A may parallelize service/model tests and migration files once the contract is fixed; never overlap dirty targets. Mode B remains inline. Preserve prior work. Rollback code against this task's captured baseline only; database rollback follows validated conflict-aware procedure. Any application-database migration requires exact-target authorization after concrete dry-run and backup/rollback evidence is ready.

## Execution record

- Baseline captured at `/tmp/lisno-shared-proof-baseline/`. Existing payment summary and installment edits preserved.
- Independent ownership: service/model/replica tests; new native-collection migration/tests; frontend panel regression tests.
- Migration uses repository pattern: explicit database, default read-only dry run, verified backup and metadata required for writes. Reference uniqueness remains unchanged. Application-database apply is not yet authorized.

## Final verification and prepared database action

- Service/model changes allow identical files for different normalized references. Reference uniqueness, file integrity/replay and accounting remain intact. New migration and operator notes: `backend/src/migrations/lisno-payment-proof-index.ts` and `.md`; new migration replica tests. Frontend test adjusted, no production UI change.
- Independent review found no defects. Final backend command: `npm test -- tests/signoff-payments.replica-set.test.ts tests/lisno-payment-proof-index.replica-set.test.ts --fileParallelism=false`: 28 passed. Frontend panel command above: 37 passed. Total 65, no failures. Both typechecks/builds and diffcheck passed. Existing frontend chunk advisory remains.
- Logs `/tmp/shared-proof-final-*.log`; full repository/OCR suites and separate viewport QA not run. Rendered interaction tests passed. No lint script. Ignored build/incremental artifacts generated.
- Local read-only dry run on `lisno_demo.clientsignoffpaymentreceipts`: exact legacy `fileHash_1` exists, both reference unique indexes correct, no index conflicts, zero duplicate verified proof groups.
- Restricted full local backup `/tmp/lisno-shared-proof-backup/lisno_demo.archive.gz` (1,135,613 bytes) created and validated with mongorestore dry run; no database writes. Backup directory mode700/archive600. Retain for pending operation.
- Prepared action: final dry run, capture index metadata, remove only legacy verified-file unique index in that local collection; retain all documents and reference indexes. Application requires separate exact-target approval. No live receipt verification or rejection included.
- Rollback recreates file uniqueness only while verified proof hashes remain unique; otherwise report conflicts without altering receipts. No application migration, seed, deployment or commit performed.

## Cancelled by user

User chose to retain existing duplicate-reference and duplicate-proof restrictions. Shared-proof code/tests restored to captured pre-task baseline; unused migration removed. Local index was never changed. Earlier installment tests and actionable duplicate errors preserved.
