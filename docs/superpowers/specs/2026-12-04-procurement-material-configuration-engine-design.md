# Material Configuration Engine

Extend **Procurement → Material Configuration** so Super Admin can configure material types, specifications, work mappings, and sourcing without category-specific forms. Both existing role entry points continue to open the existing Main Basket, Sub Basket, Main Line and Material Items experience.

The supplied brief ends at “Examples:” in the Pack Size section. This proposal covers all requirements visible in the attachment. Pack size defaults and the details of later integrations are proposed here for review.

## Repository audit

| Area | Existing behavior | Gap |
| --- | --- | --- |
| Catalogue and editor | Both role routes render `ProcurementMaterialConfigurationPage`. It uses the established Main Line hierarchy and `KnowledgeMaterialModePanel`. Material types and pack sizes support inline creation. Brands use an expandable multi-select. | Material types are named options. They do not have versioned specification definitions or a lifecycle management screen. |
| Material data | `AiEstimatorKnowledgeRevision` stores material rows by stable ID, with a legacy single-material representation and a limit of 100 rows per Main Line. Each row is a brand-specific entry. Existing item, brand and variant actions already preserve independent row IDs. | The fixed validation schema has no typed specification values, structured pack quantities and units, or material consumption rules. |
| Access and history | The scoped Procurement API has read and manage operations, a price-filtered DTO, version-checked draft saves and audit events. The first edit of an eligible active Main Line can create its draft. | Type lifecycle, templates, vendor-price associations and workbook operations need scoped permissions and protected views. The inspected catalogue models use workspace-level records without a per-company tenant key. |
| Downstream use | Designer Material Selections reads the current Main Line and freezes published client options. Estimation and Procurement already use their own Configuration, approval and pricing rules. | Material-to-work mappings and consumption are not a governed common input to estimate, vendor, execution and finance flows. |
| Excel | The Quality checklist workspace already supplies an ExcelJS parser, upload preview, workbook validation tests and export patterns. | Material Configuration needs its own versioned workbook contract, reviewed updates, conflict handling and audit history. |

## Recommended architecture

Keep Main Line revisions as the source for saved material rows. Add versioned specification definitions keyed by existing Material Type ID. Give each definition field a stable ID, type, label, unit or allowed choices, and validation rules. Pin saved item values to a definition version so a label change or newly required field does not invalidate historical values. Super Admin can draft, activate and retire definitions. A retired definition remains readable on existing records.

Keep the existing Type of Material dropdown and its **Add item** interaction, the multi-brand control, description, pack size, MOQ, delivery verification, stock check, lead time, **Add Item** action and **Saved Items** table. Selecting a type reveals its additional specification fields. The initial field types are text, decimal, choice and yes/no, with declared units for quantities. Render server validation next to the relevant fields and preserve unsaved-change handling and focus return. Expose Super Admin management, workbook actions and history from the same module.

Keep existing brand and variant row IDs. Add a stable grouping ID where a material is explicitly saved with several brand variants. Retain each variant’s independent specifications and purchasing settings. Existing rows stay independent unless linked explicitly. Support saved and custom pack labels, with optional structured pack amount and unit. Preserve legacy display labels and require explicit units before using a pack in a calculation.

A fully separate materials catalogue would make independent item lifecycles easier, but would require migrating saved Main Line rows and their existing selection links. Versioned type definitions with additive Main Line data meet the request with fewer changes to those consumers.

## Work mapping and integration

- Let Super Admin link a material or variant to a Work scope using stable Main Line or existing component IDs. Store consumption as a positive decimal material quantity per approved Work unit, with explicit compatible units. Calculate required material quantity from the Work quantity. Apply pack rounding and MOQ only to purchasing quantities. Surface missing mappings, incompatible units and unavailable conversions at the relevant line.
- Keep work rates, Designer-approved Custom costs, client selling prices, vendor quotes and material vendor prices distinct. Vendor associations are keyed by stable vendor and variant IDs, with price basis, pack unit and effective dates. Preserve integer paise at money boundaries and apply existing GST and approval rules. Shared vendor pricing remains Super Admin-managed.
- Give Estimation a read-only material requirement projection, and give Procurement internal demand and vendor comparison inputs. Freeze the selected material, definition and consumption lineage when creating a vendor BOQ or issued work record. Vendor and execution views receive the authorized material scope and delivery or verification requirements. Finance consumes approved purchase-order commitments and existing ledger entries. Catalogue saves and imports create no spend entries.
- Keep published material selections, approved estimates, issued orders and recorded financial amounts on their saved lineage. Apply new rules to current draft work or new operations through existing freshness and approval checks. Include material rules in digests that govern new scope while retaining compatibility with existing saved digest formats.

## Permissions and isolation

Reuse the existing sidebar, route guards and backend operation registry. Super Admin manages specification definitions, work mappings, consumption, shared vendor pricing, activation and history. Procurement reads those definitions and can manage permitted material, brand and delivery settings. Workbook preview, apply and export each require an operation permission and validate every row and field against the actor’s scope. Existing create and edit grants continue to work for existing actions. Procurement receives only permitted fields, including in workbook downloads and preview errors.

Apply the same workspace boundary to material data, workbook batches and references. For isolated deployments this is the existing workspace database. A deployment with multiple companies in the same database needs a trusted company identity and scoped queries and indexes before enabling the new operations there. Resolve that boundary from the authoritative account or deployment configuration. Treat company names and IDs in a workbook as untrusted data.

## Excel import, updates and export

Use a versioned `.xlsx` template and export with a declared data dictionary. Identify an update by stable Main Line and row IDs with the expected revision. Require an explicit create operation for a new row and use the existing option picker and creation rules for references. Keep new type definitions and vendor price administration in authorized configuration actions unless later workbook requirements specify their import format.

Show a preview with proposed additions, changes, ignored rows and row-and-field issues. Validate workbook structure and bounded file, sheet and row sizes. Treat workbook formulas and external links as invalid inputs. Recheck role, scope, references and versions when applying. Use version-checked draft writes and an idempotent batch identity so retrying an apply does not duplicate items. Apply valid workbook changes transactionally within the supported batch size. A stale or invalid submission keeps its preview issues and leaves saved configurations intact. Record the actor, outcome and affected stable IDs in history. Export only fields the current role may read, in a format that can be re-imported.

## Acceptance and rollout

1. An authorized Super Admin configures two materially different types using the same editor and adds a third type without a code change. Existing material rows and brands remain visible, editable within role permissions and compatible with existing selection history.
2. An authorized user round-trips a workbook, creates rows and edits existing IDs. Duplicate, stale, malformed, cross-company and unauthorized data is rejected without partial writes. Preview has no catalogue side effects, and retries are idempotent.
3. Verify material consumption and pack conversion with fractional quantities, incompatible units, multiple brands, differing prices and two distinct authorized projects. Verify approved estimates, published options, issued scope, finance totals and vendor visibility against their source records.
4. Verify lifecycle authority, revision activation, history, mixed legacy and new rows, mobile and keyboard interaction, and error or conflict recovery. Run replica-set tests for transactional writes and focused frontend and backend checks.

Introduce the additive fields with backward-compatible reads. Roll out definitions and item specifications first, workbook operations next, then mapping and operational consumers. Existing records require no mass rewrite. For any optional later backfill, establish a read-only inventory, conflicts and rollback before separately authorizing writes. Feature rollout can pause at a consumer boundary while saved material and approval records remain readable.

## Assumptions and open decisions

- Pack quantities and units are optional on legacy rows. The attachment ends before listing pack-size examples, workbook columns, or any later requirements. The proposed defaults above cover the supplied scope and can be revised when the rest of the brief is available.
- Verify whether installations use a separate database per workspace or share one across companies. This determines the required isolation work before new operations can be enabled for a shared database.
- Use existing approval and calculation policies at downstream boundaries. Product decisions that would change customer pricing, vendor payable amounts or project approval stages require their own explicit rules.
