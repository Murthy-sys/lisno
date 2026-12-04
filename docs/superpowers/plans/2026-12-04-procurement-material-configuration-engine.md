# Material Configuration Engine implementation plan

Implements the [approved specification](../specs/2026-12-04-procurement-material-configuration-engine-design.md). Deliver changes incrementally through the existing Procurement → Material Configuration module.

## 1. Shared contract and authorization

The primary thread owns the shared contract and cross-layer decisions. Capture the existing dirty paths and owned diffs. Trace the current source and authorization paths before editing, including `backend/src/domain/route-operations.ts`, the item service, and the existing Material Configuration routes. Use the current workspace database as the isolation boundary only where it is isolated by deployment. Operation-specific guards must verify a trusted tenant scope on shared databases before the new operations are enabled there.

Define stable Material Type and field IDs, immutable definition versions, typed values, multi-brand grouping identity, structured pack amount and unit alongside the retained label, mapping and consumption units, and permitted display fields. Agree on what goes into each revision or downstream digest. Old records must continue to verify against their original digest format. Keep names as display values. Register operation-specific permissions and response projections for definition management, activation, authorized workbook preview/apply/export, work mappings, vendor price associations and history. Keep current basic material grants in place.

**Exit checks:** The contract can represent two different type definitions and legacy items with no definition. Route inventory, OpenAPI and frontend permissions agree. Permissions cover both roles and deny unauthorized direct URLs, restricted pricing and out-of-scope references. A shared-database deployment has a documented tenant boundary or leaves the new operations disabled.

## 2. Versioned definitions and Main Line material editing

The backend catalogue owner owns `backend/src/domain/ai-estimator-knowledge-material.ts`, the material option service, the Main Line item service, the relevant revision and option models, and material route integration. Add versioned definition storage and additive item fields. Keep the named Material Type itself anchored to the existing option ID. Validate values against their pinned definition and keep activation checks separate from draft editing. Reuse the existing draft-on-first-save transaction, stable row IDs, aggregate version checks and audit path. Persist explicit multi-brand grouping only when users create or link such a group. Keep previously stored rows individually addressable.

The frontend catalogue owner owns `ProcurementMaterialConfigurationPage`, `KnowledgeMaterialModePanel`, `KnowledgeMaterialItemsTable` and the material API client. Keep current navigation and controls. Add Super Admin definition actions inside the same page. Render the additional fields according to the selected definition. Preserve the Type of Material inline add and expandable Brands multi-select. Show labels, validation, per-variant fields, draft versus active state and history, and support saved or custom pack labels. Keep archived lines and retired definitions readable within scope.

**Exit checks:** An admin creates a type and two different field sets through the same editor. Procurement can use permitted fields without editing the definitions or protected prices. Legacy materials, brand variants, pack labels, linked Designer selections, and the Work settings on the Main Line continue to open and save. Conflicting definition and material edits fail predictably. Verify both role routes and narrow-width and keyboard interactions.

## 3. Excel template, validation and bulk revision writes

Use the existing Quality and Vendor Induction workbook patterns for bounded Excel parsing, preview issues and downloads. The workbook owner owns the template contract, parser and export, scoped preview/apply/export operations and import history. Reuse the existing ExcelJS approach where appropriate. Keep untrusted workbook parsing bounded, reject formulas and unsupported archive entries, and send only structured commands into the shared catalogue validation path. The backend revalidates the entire normalized command set and remains authoritative for access and writes.

Document the workbook schema, stable row identity, explicit create/update operations and expected revision fields. Make empty and unchanged cells distinguishable from explicit clears. Do not infer deletes from omitted rows. Preview changes with row and column errors and no catalogue writes. Apply a reviewed batch in a bounded transaction using the same draft and validation rules as single-item edits. Recheck scope, version and field permissions before applying. Persist the batch identity and audit outcome so a retry cannot create another item or revision accidentally. Export only the authorized columns and make them round-trip through the same template. Keep client and vendor artifacts outside the workbook paths.

**Exit checks:** A mixed workbook previews, applies once and exports a round-trippable result. Cover malformed archives, formulas, duplicate IDs, blank versus clear, stale authoring, cross-company references, ungranted operations, restricted columns, rollback when one row fails, authorization changes between preview and apply, and replay after a lost response.

## 4. Work mapping, consumption and operational consumers

The mapping owner builds stable Main Line or Work component links, typed consumption rates and vendor/variant price associations. Compute material demand from the authoritative Work quantity and explicit compatible units. Preserve decimal precision and separate demand from purchasing pack and MOQ rounding. Keep vendor money in paise with an explicit price basis and effective dates. Apply the established tax, client approval, Designer costing and procurement dispatch rules.

Consumer owners integrate in dependency order:

1. **Estimation and Designer:** Expose scoped requirements for current editing and choices. Preserve approved customer prices and published material selection snapshots.
2. **Procurement and vendor work:** Show demands and allowed vendor associations, validate current mapping before new dispatch, and freeze material and rule lineage into outbound artifacts. Project only authorized vendor fields. Preserve issued snapshots and the Designer-approved Custom bidding basis.
3. **Execution and finance:** Carry delivery and verification requirements into the authorized work view. Finance reads commitments and ledger records through the existing approved work paths. Material saves, previews and imports create no financial entries.

**Exit checks:** Verify distinct projects and users, fractional Work and pack units, multiple brands and vendors, mismatched units and absent mappings. Trace demand, vendor scope and financial commitments for the same stable source. Check that a catalogue update invalidates only affected current reads, and fresh-work rules can be enforced while approved, published and issued artifacts retain their recorded values.

## 5. Review and verification

- **Catalogue and roles:** Run the existing Material Configuration, Knowledge Material Mode Panel and material replica-set suites. Add focused tests for definition versions, typed values, pack compatibility and the new operation inventory.
- **Import and concurrency:** Run workbook validation and export round-trip suites, authorization tests and replica-set apply tests. Cover concurrent edit and activation, replay and partial-failure rollback.
- **Operational behavior:** Run affected Material Selections, purchase-order mode, tender, execution and finance regressions. Use two asymmetric fixtures for project, role and financial comparisons. Exercise the new snapshots and unchanged historical artifacts together.
- **Integrated checks:** Run affected frontend and backend typechecks and builds, API contract checks, desktop and narrow-screen browser checks, and `git diff --check`. Verify keyboard access, focus, error recovery and unauthorized paths. Compare the final diff against the initial dirty state and document any checks or deployment steps outstanding.
- **Rollout:** Ship additive reads before expanding writes and consumers. Exercise rollback by disabling the newly enabled consumer path while older data remains readable. Any live backfill or enforcement change requires the separately authorized scope and dry-run evidence described in the specification.

After the shared contract is settled, catalogue UI and backend work can proceed in parallel on their owned files. Workbook parser, template and UI work can start from the agreed workbook contract while catalogue persistence is being built. Apply depends on the shared transactional write path. Consumer projections can be developed in parallel on separate modules after mappings and unit contracts settle. The primary thread owns integration, shared files and the final review and verification gates.

## Rollout and supported scope

- Set `MATERIAL_CONFIGURATION_WORKSPACE_ISOLATED=true` only on an API deployment whose database belongs to one workspace. The local loopback development launcher enables the engine by default. Shared databases need trusted workspace identity and scoped catalogue queries before enabling it.
- Super Admin has definition, Work consumption, vendor price and workbook administration. Procurement can view published definitions and use the permitted material fields. Workbook permissions are separately registered and are reserved for Super Admin by the current role policy.
- An import targets one saved Main Line revision, with up to 100 rows per file and a 290 KiB normalized command. Specification cells use Excel's 32,767-character limit. Export preflights those limits. A blank update cell keeps its value. Use `clearFields` for optional delivery checks, lead time, stock checks and structured pack quantity. Update the values within a specification to preserve its pinned definition.
- Tender BOQs and basket-issued work orders freeze approved material scope with delivery checks and technical specifications. The existing material approval workflow allows one selected variant per Material Type per project line. Configure independent required materials of the same type separately from alternative brand variants. Ordinary purchase orders and consolidated purchase-order requests do not allocate a Main Line's material demand among independently ordered child rows.
