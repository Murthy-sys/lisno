# Flexible material values in Excel imports

Status: Implemented and verified in Mode A; live index activation pending explicit authorization. See the task plan for evidence and local activation procedure.

## Goal
Allow users to enter new material values without first configuring them. Restrict destination selection to existing linked Main Basket -> Sub Basket -> Main Line, and retain existing technical specification validation and optional fields.

## Current behavior and evidence
- Workbook import already proposes new categories, types, brands, names and units and creates them on Apply.
- `backend/src/services/material-workbook-masters.ts` matches Material Types globally by normalized name, then rejects a type under another category. This produces the reported category/type error and subsequent Material Name error.
- `AiEstimatorKnowledgeMaterialOption.ts` enforces unique `(kind, normalizedName)` across all categories, so changing only the error message or frontend cannot fix this correctly.
- Workbook reference resolution also uses name-based option matching. Existing material data and technical definitions reference stable type IDs and must stay linked to their original records.

## Requested behavior
1. Accept new Material Category, Material Type, Material Name, Brand, Material Unit, Pack Unit and ordinary descriptive values during import; do not require pre-existing catalogue names.
2. Resolve Material Type by the row's category and normalized type name. If the same type name belongs to another category, create a separate type under the entered category on Apply. Never rename or reparent an existing type to accommodate an import.
3. Resolve Material Name within the entered Category and Type. New names are valid and saved with those parent IDs. Do not issue a dependent Material Name error merely because an earlier parent field failed; identify the actionable cause.
4. Continue selecting existing linked Main Basket, Sub Basket and Main Line. Reject mismatched hierarchy paths, without creating hierarchy entries.
5. Keep technical specification fields, formats, allowed choices, required/optional rules and units unchanged. A new type does not inherit another category's same-named type specifications.
6. Keep basic field formats rather than catalogue-membership restrictions: quantities remain positive decimals where appropriate, lead time whole days, check fields Yes/No, and responsible roles real supported roles. Import controls such as operation and saved update IDs remain structural controls, not arbitrary material values. Do not invent units/conversions or accept malformed file references.
7. Preview remains read-only and lists proposed new entries with parents. Apply creates and saves atomically, deduplicates within the correct scope, preserves permissions/audit/version/retry behavior, and refreshes existing material selectors.
8. Preserve current and legacy workbook formats and existing technical columns. No unrelated UI changes or material-screen redesign.

## Data and compatibility approach
Scope Material Type uniqueness to its category; preserve existing category and brand uniqueness. Align manual and workbook lookup/validation paths with that identity so existing dropdowns and material references remain unambiguous. For legacy type references with no category, retain stable saved identity; require a category only when needed to resolve an otherwise ambiguous new selection. Never choose an arbitrary type by name.

Existing global Mongo uniqueness requires a controlled index transition before duplicate names across categories can be persisted. Prepare an idempotent migration with a read-only dry run, conflict report, explicit backup/rollback steps and index verification. Do not execute a live index/data migration as part of code implementation without specific target authorization. Preserve saved record IDs and historical technical definitions; no bulk reparenting or data rewrites.

## Assumptions and non-goals
“Any value” means user-entered valid values, not removing numeric formats, authorization, file validation or import control rules. This is a material-value change, not a permission expansion. Existing role-specific creation authority remains. Technical Rating, its unit, Warranty Period and its unit retain their current optional behavior. No pricing/workflow changes, new approval flow, dependencies, deployments or restarts.

## Risks and failure handling
Category-scoped same-name types can expose older global lookups: audit all affected material option consumers and update only paths needed to preserve identity. Fail ambiguous unscoped selections clearly. Validate new indexes and uniqueness races in isolated replica-set tests. Keep inactive-entry handling consistent with existing lifecycle rules; do not silently reactivate disabled masters.

## Acceptance criteria
- Import an existing type name under a different category successfully as a new scoped type, with new Material Name linked to that category/type.
- Import two rows with the same type name under different categories; both resolve independently and retain distinct stable IDs.
- Existing same-category types are reused and repeated rows do not create duplicates; rename/recreate and concurrent imports retain correct identity and retry behavior.
- Existing materials, technical definitions and saved approvals remain untouched by the new scoped entry.
- New names/brands/units remain accepted; valid plain material values do not require prior configuration. Invalid numeric values receive format-specific errors.
- Hierarchy restrictions and technical specification rules are unchanged; no extra dependent error obscures the actual parent problem.
- Preview makes no writes; failed Apply rolls back. Existing permissions, exports and older imports remain compatible.
- Focused frontend/backend tests, affected typechecks/builds, index migration dry-run tests and independent review pass. Live migration status is explicitly reported.

## Open decisions
No product decision pending. The exact live database target and index migration execution require explicit authorization only after a concrete migration and dry-run report are ready.
