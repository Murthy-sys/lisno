# Lisno payments: allow shared proof for distinct references

Status: specification pending approval. User explicitly authorized the policy direction: different transaction references may reuse the same proof file.

## Goal and evidence
Unblock legitimate distinct client-to-Lisno payments that reuse proof, while preventing duplicate transaction-reference credit. The reported pending receipt matched another verified Lisno receipt only by file hash, not reference. Current service blocks shared file hashes during submission and verification, and ClientSignoffPaymentReceipt has a unique partial fileHash index for verified records. Merely changing the error or service predicate cannot resolve the database restriction.

## Requirements
- Use normalized transaction reference, not file identity, for duplicate payment credit decisions in this route. Preserve current reference normalization, project pending-reference uniqueness and global verified-reference uniqueness.
- Allow multiple receipts with distinct references to use identical proof bytes, including across projects, subject to existing payable allocation and balance limits.
- Retain fileHash for upload integrity and exact replay/digest checks. Do not remove file validation or authenticated storage access.
- Preserve Finance/Super Admin verification, immutable history, actor audit, transaction fencing, pending reservations, replay and concurrency protections.
- Remove the verified-file uniqueness declaration and provide an explicit targeted index migration for existing databases. Do not use broad syncIndexes or modify reference indexes.
- Keep the reported receipt pending until an authorized reviewer explicitly retries verification. No automatic verification, rejection or receipt rewrite.
- Scope is client-to-Lisno signoff payments, including PMC fees. Vendor receipt duplicate policies are unchanged.

## Migration and safety
Provide read-only dry run showing exact index key/options and relevant conflict counts without receipt/customer details. Apply must validate expected index identity, be idempotent, preserve all records and audit/operator evidence, and require an explicit database target. Capture index metadata and backup/rollback instructions. Rollback may recreate uniqueness only if no shared verified hashes exist; otherwise report conflicts without deleting or changing receipts. Run final dry run before any separately authorized application-database migration. Do not automatically change indexes on server startup.

## Acceptance and verification
- Same file/different references can be submitted and independently verified, in one and two unequal projects.
- Same normalized reference/different files remains blocked from duplicate credit, including concurrent verification.
- Exact replay does not duplicate receipts, audit or credit; pending and confirmed sums still enforce allocation limits.
- Migration dry run writes nothing; apply removes only expected verified-file unique index; repeat apply is safe; reference indexes remain; rollback conflict detection works.
- Existing file integrity/auth checks and existing historical totals remain intact.
- Reported receipt can be retried after application/index changes, without claiming success before actual authorized verification.
- Focused isolated replica tests, relevant frontend error checks, typechecks/builds and diff checks pass.

## Scope, risks and non-goals
Shared proof is no longer sufficient duplicate evidence; reviewers remain responsible for validating distinct transaction references. This tradeoff is explicitly requested. No change to pricing, payment routing, tax, roles, vendor acknowledgements or historic values. No deployment, commit or live receipt mutation. Live index application is a separate exact-target action following concrete dry-run/backup evidence and authorization.

## Open decisions
No further payment-policy decision needed. Implementation plan will identify migration execution mechanism consistent with repository tooling and report any unavailable local validation.

## Cancelled by user

User chose to retain existing duplicate-reference and duplicate-proof restrictions. Shared-proof code/tests restored to captured pre-task baseline; unused migration removed. Local index was never changed. Earlier installment tests and actionable duplicate errors preserved.
