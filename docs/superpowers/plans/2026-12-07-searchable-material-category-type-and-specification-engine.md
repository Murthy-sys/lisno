# Searchable material selection and dynamic specifications implementation plan

**Date** 2026-12-07

**Approved design** [Searchable material selection and dynamic specifications](../specs/2026-12-07-searchable-material-category-type-and-specification-engine-design.md)

## 1. Baseline and cross-layer contracts

**Owner** Primary implementation thread. This task precedes parallel implementation.

- [ ] Capture the initial dirty paths and per-target diffs. Run the current focused material, workbook and route authorization suites to identify existing failures. Save fixture copies of the catalogue and Main Line workbook layouts, covering the 29-column catalogue and supported legacy formats.
- [ ] Specify the additive option fields, paginated query and selected-ID lookup, deterministic cursor, mutation preconditions and error shapes. Preserve current lightweight option consumers until they can switch without losing records. Define active selection, saved legacy compatibility, and shared validation at item save and workbook preview/apply.
- [ ] Freeze the permission matrix with the operation registry, routes, OpenAPI and frontend capabilities. Super Admin and Procurement manage the material items, categories, types and units and use both Excel entry points. Both can draft or request specification changes. Super Admin controls publication. Existing scoped consumers retain their existing access.
- [ ] Define the published specification snapshot and workbook row-reference contracts. Keep the existing header order, row-5 header and hidden identity/version columns. Define how a workbook preview binds the resolved masters and applicable specification version and how stale options are rejected at apply.

**Exit check** The contracts cover new valid and invalid pairs, saved inactive and unlinked selections, both Excel destinations, a pinned historical definition, a published mapping with brand-specific values, and a conflicting workbook row. The primary thread owns edits to shared contracts, routes, authorization registry and OpenAPI.

## 2. Category/type relationship and authoritative validation

**Owner** Backend catalogue. Own the option model, material option and details services, catalogue-specific persistence and tests. Coordinate item-service integration with the primary thread.

- [ ] Add the owning category to a type, active status and display order to both kinds, and indexes appropriate to the category and search scopes. Preserve existing IDs and normalized name uniqueness. Implement category/type list search and selected-ID hydration, ordering and paging, and audited create, edit, deactivate and reorder mutations. Check duplicates, concurrent edits and dependent records before changing a parent.
- [ ] Validate category and type together for new selections and for updates touching the pair. Retain an unchanged historical pair during an unrelated edit. Apply the same rule to Material Name applicability and both workbook entry points. Resolve legacy selected labels by ID, including inactive values that cannot be chosen again.
- [ ] Implement an idempotent seed for the 18 approved categories and example types and a dry-run-first reconciliation that reports unique evidence, missing evidence and conflicting assignments. Preserve conflicting records and make corrective linking explicit. Exercise repeated seed and migration runs against legacy fixtures. Record rollout order and recovery commands for deployment handoff.

**Exit check** A reader sees active paginated category/type matches and can resolve a saved inactive label. Two roles can configure within scope. Unauthorized actors, cross-category writes, invalid parent changes, duplicate names and stale concurrent writes fail. An unrelated edit to an unchanged saved legacy pair still succeeds.

## 3. Searchable form and workbook selection UX

**Owner** Frontend catalogue. Own the shared searchable master selectors and material editor wiring in the AI Estimator Knowledge feature. The workbook task owns Excel panel integration.

- [ ] Adapt the existing SearchCombobox and TanStack Query. Debounce typed searches, preserve keyboard and accessible-name behavior, cancel obsolete requests, share matching requests and handle page continuation. Keep the query and ID independent, hydrate saved selections, and present loading, retryable error, empty and disabled states. Choice lists contain active masters from the correct category.
- [ ] Replace the category and type controls in KnowledgeMaterialDetails and KnowledgeMaterialModePanel. Preserve a valid saved selection on edit and retain validity across category changes. Clear incompatible type and Material Name selections together. Report affected filled specifications before a valid change is saved. Preserve permissioned category creation and the configured unit list with Add Unit at the top.
- [ ] Expose the same selector for the Excel selected-types template. Bind each selected type to its current category during selection and submission. Reuse the same errors, result cache and ID hydration.
- [ ] Preserve Material Information, Brand & Product Details, Technical Specifications, Packaging & Ordering, and Stock & Delivery. Distinguish material measurement, pack container and pack contents units. Test configured conversion and historical snapshot retention with the existing UOM services and fields.

**Exit check** Keyboard-only add and edit work with controlled selections, category changes, delayed responses from competing categories, empty and error states, and saved labels beyond the first result page. Open both configuration entry points as each allowed role to verify matching behavior.

## 4. Reusable specifications and publication

**Owner** Backend specifications for reusable definitions, groups, mappings, publication and validation. Frontend specifications for the configuration screens, request flow and dynamic renderer after the API contract is fixed. Keep edits to the form owned by its current owner or integrate them serially.

- [ ] Extend the existing versioned specification service. Manage reusable stable group and field keys, lifecycle and ordering, help, bounds, choice rules, unit and precision, defaults, context and required status. Map fields to types with validated overrides and material or brand/product scope. Reuse existing revision persistence and file authorization.
- [ ] Build configuration UI for group, definition and mapping edits, defaults and applicability. Provide request, review and publication workflows with access control, conflict feedback and actual actor audit. Only Super Admin can publish global definitions. Avoid cached draft rules appearing in the published editor.
- [ ] Publish an immutable effective definition. Read pinned values with their historical version, apply current defaults on creation, validate current values on changed mappings and retain matching stable fields through explicit upgrades. Show actionable incompatibility errors and require a valid save. Reuse this validator for manual saves and Excel operations.
- [ ] Verify text, number, single choice, multi-select, boolean, measurement, date, and file handling. Cover required/default values, bounds and precision, safe pattern behavior, scope isolation, overrides, duplicate mappings, archived definitions and failed or stale publication.

**Exit check** Super Admin can publish one shared field used in multiple types with different effective rules. Procurement can draft or request a change. New items render published rules, existing items retain pinned definitions on an unrelated edit, and brand/product values resolve independently.

## 5. Workbook extension and operator PDF

**Owner** Workbook frontend and backend, including shared workbook layout with primary-thread coordination. Implementation can start from the frozen sheet contract. Apply validation integrates after Tasks 2 and 4.

- [ ] Keep all legacy readers and both entry points. Extend output with a tagged format, optional workbook-local Material Row ID appended after existing columns, and Material Specifications, Specification Master, and Instructions / Reference sheets. Preserve metadata hiding, name-based catalogue routing, selected Main Line scope, and the existing material type list workflow and empty template. Add the filtered template path using the selectors from Task 3.
- [ ] Parse known sheets with current formula, link and bound checks. Resolve child values through the same typed validator, including permitted units and brand/product applicability. Normalize legacy JSON and worksheet values identically for duplicate/conflict detection. Preserve omitted values and explicit clearing semantics. Check row references, matching ambiguities, required fields and legacy verification role handling.
- [ ] Surface errors with sheet, row and field locations and provide a downloadable report. Bind preview to the resolved state. Recheck master status, definition versions and item versions during transactional apply and keep existing retry receipts and idempotency.
- [ ] Extend existing help and add a downloadable PDF via the current PDF tooling. Include both entry points, hierarchy and master names, references and row examples, technical and brand values, unit meanings, responsible roles and troubleshooting. Check file viewing, readability and download permissions.

**Exit check** The supplied workbook and legacy workbooks import. Both new scopes round-trip material and brand values and applicable verification roles. Bad rows, concurrent catalogue changes, unauthorized references and stale preview apply atomically fail with useful errors. Operators can download the generated template and PDF using allowed roles.

## 6. Integrated verification and handoff

**Owner** Primary implementation thread. Run after merging all authorized slices.

| Coverage | Verification |
| --- | --- |
| Compilation and build | Run `npm run build` in backend and frontend and lint where a relevant script exists. Check `git diff --check`, review shared contracts, and confirm unrelated existing diffs are untouched. |
| API and data | Run backend focused Vitest suites for `ai-estimator-knowledge-material.replica-set.test.ts`, `material-configuration-workbook.replica-set.test.ts`, `authorization-policy.test.ts` and `route-operation-registry.test.ts`. Verify seeded and historical data using a local MongoDB replica set. Cover two workspaces, distinct actor identities, conflicting associations and simultaneous version edits. |
| UI and authoring | Run frontend Vitest for `SearchCombobox.test.tsx`, `ProcurementMaterialConfigurationPage.test.tsx`, `materialWorkbook.test.ts` and the focused dynamic specification tests. In a browser test keyboard search, result states, saved legacy values, configuration permissions for each role, narrow and desktop widths, both import/export flows and the PDF. |
| Procurement regression | Run the material selections, material verification, signoff source/order, procurement inspections and handover suites. Check existing material and pack unit handling, stock checks, and independent before/after role snapshots through issued work. Exercise representative estimation material selection on existing records. |
| Workbook adversarial input and retries | Round-trip generated files and preview legacy files. Check bounded inputs, invalid row links, duplicate worksheets or conflicting values, formula/link rejection, role validation, stale masters and versions, rollback and repeated apply. Verify that worksheet labels contain no operator-entered database IDs. |

Keep a fixture comparison and actual command results for the handoff. Report changed APIs, models, UI, workbook layouts and tested migration behavior. Record unresolved master reconciliation and any runtime checks that were unavailable. Deployments and live data changes require their own authority.

## Parallel work boundaries

After the primary contract is fixed, the backend catalogue and shared selector work may proceed independently. Design and storage for reusable specification masters may proceed alongside those slices if each owns separate files. Workbook parsing, fixture generation and documentation can proceed from the frozen sheet contract. Workbook apply integration follows backend validation and publication. Workbook UI follows the selector interface. Coordinate or serialize all shared contract, route registry, form integration and material item validation edits. Run integrity review and final verification against the combined result.
