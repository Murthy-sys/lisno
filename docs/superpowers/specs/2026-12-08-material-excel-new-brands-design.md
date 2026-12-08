# Material Excel master creation and linked hierarchy dropdowns

Status: Implemented and verified; Excel desktop interaction remains unverified. Supersedes the earlier brand-only and brand/type scope.

## Goal
Allow material imports to create new material master entries, while selecting existing destination hierarchy through linked Excel dropdowns: Main Basket -> Sub Basket -> Main Line.

## Current behavior and evidence
- The workbook service rejects unknown Brand names and resolves other material master references against saved options.
- Existing manual creation flows cover brands, material categories/types, names and units. Material Types require a parent category; normalized master names have uniqueness constraints.
- Catalogue workbooks currently have hierarchy text columns. The workbook generator has no hierarchy data-validation dropdowns.
- Catalogue export currently derives rows from saved material items, which is insufficient as the sole dropdown source: valid destination lines without materials must also be selectable.
- Main Line and catalogue Apply paths already use Mongo transactions, preview validation and idempotency receipts.

## Requirements
### Existing destination hierarchy
1. In catalogue Excel templates, Main Basket is a dropdown of available existing baskets. Sub Basket lists only children of the selected Main Basket. Main Line lists only children of the selected Sub Basket.
2. Include valid destinations even if they have no saved material items. Source the hierarchy from authorized current catalogue data and preserve stable parent/child IDs in reference mapping. Same-named children under different parents must not be conflated.
3. Do not create baskets, sub baskets or main lines from Excel text. Validate the complete selected path again during preview and Apply. If a parent selection changes and leaves an invalid child value, require reselection rather than silently redirecting the row.
4. A template downloaded from a specific Main Line remains bound to that Main Line and its existing metadata. Do not permit destination changes through its workbook.
5. Preserve the existing legacy import path for direct Main Lines without Sub Baskets; do not reparent or invent a Sub Basket. The requested new cascading dropdown path lists Sub Basket-linked Main Lines.

### New material values
6. Accept new valid Material Category, Material Type, Brand, Material Name, Material Unit and Pack Unit names. Reuse existing normalized matches. New Material Types link to the row's resolved category, and Material Names link to the resolved category/type.
7. Create missing material masters only when Apply succeeds, atomically with material changes, audit and the import receipt. Preview lists proposed creations and parent relationships without writing records. Unused references must not create orphan records.
8. Repeated names resolve to one saved entry under existing uniqueness rules. Reject incompatible parent assignments, ambiguous/inactive matches and invalid names explicitly. Do not move or reactivate existing entries silently.
9. Derive a new unit's material/pack purpose from its input column. Do not guess conversion factors or dimensions. Preserve existing unit validation; technical measurement unit text continues using its established rules rather than creating unrelated unit records.
10. Ordinary text/numeric fields continue accepting valid new values. Fixed workflow choices, Yes/No fields, roles, operation codes and metadata retain their existing validation; “new items” does not mean creating new workflow states or changing protected IDs.
11. Resolve brand references consistently in Brand, Brand Products and linked specification rows. Preserve per-brand technical values and existing product selector validation.
12. Refresh material master selectors after successful Apply so the new entries are available in the corresponding dropdowns.
13. Preserve current import and manual master-creation authority, stable IDs, stale-version checks, preview signatures, atomicity, actor audit and idempotency. Concurrent imports must not duplicate masters; a changed catalogue can require a refreshed preview.
14. Preserve all 20 technical columns, legacy workbook formats and existing required-field rules. New types may use common technical fields; do not invent additional specification definitions.

## Scope and non-goals
Scope: master resolution/creation during import, existing hierarchy reference data, dependent Excel dropdowns, preview disclosure, query refresh, workbook guidance and focused regression tests. No general UI redesign, new management screen, automatic hierarchy creation, pricing changes, migrations, live imports, service restarts or deployment.

## Assumptions and decisions
- Excel refers to standard .xlsx dropdown validation without macros or external links. Use internal reference ranges compatible with the established workbook library.
- A valid unmatched material master name requests creation on reviewed Apply. Hierarchy names must already exist and be selected from their linked lists.
- Preserve the 100-material-row import limit and prepare dropdown coverage for supported input rows.
- Existing direct-line legacy compatibility remains separate from the user's Sub Basket-linked selection path.
- No outstanding product decision is required for this scope.

## Data/API and compatibility
Expose only the authorized hierarchy/reference data needed by template generation, including empty destinations. Align shared types, runtime validation and OpenAPI for any preview/reference additions. Use existing master models and normalized uniqueness; no database migration intended. Extend the workbook reader's internal-reference allowance narrowly where necessary for validation support, retaining formula, external-link, size and archive protections. Stored materials reference stable saved IDs, not names or temporary IDs. Rollback is a code rollback; successfully created masters remain normal catalogue entries.

## Risks and failure behavior
Dependent list mismatches, stale parent selections, same-name children, duplicate master creation, guessed unit conversions, orphan records and stale selector caches are primary risks. Preview must report actionable sheet/row/column errors. Apply revalidates permissions and current hierarchy; any failure rolls back all creations and material changes.

## Acceptance and verification
- Generated catalogue XLSX has actual dropdown validation and correct dependent reference ranges for all three hierarchy columns, including two baskets with same-named children and valid empty destinations.
- Verify selection behavior in an available spreadsheet engine; if unavailable, report that limit and inspect workbook validation formulas/ranges plus importer rejection of invalid parent/child combinations.
- Import rows with new category, type, brand, name and units; preview performs no writes, Apply persists correct links, reopen and selectors show saved values.
- Test repeated/mixed existing/new values, conflicting parents, inactive entries, cancelled preview, invalid/stale imports, rollback after failed save, idempotent retry, concurrent same-name imports and unauthorized actors using an isolated replica set.
- Test rendered creation disclosure and selector refresh, Main Line-bound imports, legacy hierarchy handling, technical columns and per-brand specification preservation.
- Run focused tests, affected typechecks/builds and git diff --check. No live data mutation or external actions.
