# Workbook Apply: legacy Material Type index

Status: Approved; code verified and local activation prepared, awaiting explicit operational authorization.

## Goal
Resolve the local Material Configuration Apply failure caused by legacy global material-type name uniqueness while retaining category-scoped uniqueness and existing material records.

## Evidence
- User reports POST /procurement/material-configuration/main-lines/:mainLineId/workbook/apply returns INTERNAL_ERROR 500 after preview proposed Laminate under Material- Cat.
- Read-only diagnostic on local lisno_demo confirms legacy unique index kind_1_normalizedName_1 remains alongside replacements material_option_global_name and material_type_category_name.
- Read-only query confirms existing Laminate type with no categoryId. Creating another Laminate for Material- Cat conflicts with that legacy index regardless of category.
- Dry run: seven option records; no index conflicts, invalid IDs, scoped duplicates or rollback duplicates.
- The generic error handler masks non-ApiError exceptions. Exact failed request exception was not logged/captured, so this diagnosis establishes a concrete matching database blocker rather than claiming a captured stack trace.

## Recommended approach
Use the existing material-type-category-index migration, not a new migration or data rewrite. It verifies replacement indexes before removing legacy uniqueness. Prepare and verify a restorable backup and index metadata, quiesce material-option writes, then take a fresh dry run immediately before the explicitly authorized local migration. Separately add a narrow actionable workbook error for this known index conflict if existing error mapping does not already handle it.

## Scope and non-goals
Local lisno_demo material-options index transition and bounded workbook error regression coverage. Do not rename/delete/reparent materials, alter hierarchy/technical validation, expand permissions, import the user's workbook, restart services, or modify production. Preserve all unrelated work.

## Invariants and acceptance
- Both category-scoped type uniqueness and global uniqueness for brands/categories/pack sizes remain enforced.
- No material records or approved values change during migration.
- Backup is verified, original index metadata retained, and dry run remains clean.
- Re-running migration is idempotent; rollback prerequisites and conflicts are reported.
- Isolated tests demonstrate same type name in distinct categories succeeds, duplicate within one category fails, and unauthorized users remain blocked.
- Known legacy-index conflict produces an actionable response without exposing database internals or private data.
- User's workbook is not applied automatically; after the backend/index fix, user previews again and submits normally.

## Approval boundary and recovery
Spec/plan/mode gates authorize code and isolated tests only. Prepare the migration and recovery evidence before requesting explicit approval to change indexes in local lisno_demo. No live index mutation until that target/action is approved. Rollback uses the existing verified procedure; newly introduced same-name types across categories may prevent reinstating global uniqueness and must never be deleted to force rollback.

## Risks and open decisions
Concurrent material writes can race index replacement: require a quiesced window. Separate local database activation was pending from the previous flexible material-type change and is now needed for this workbook. No product decision remains; exact operational activation approval remains required.
