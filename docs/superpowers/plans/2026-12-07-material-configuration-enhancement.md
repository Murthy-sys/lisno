# Material Configuration enhancement implementation plan

**Date** 2026-12-07

**Source of truth** [Approved Material Configuration enhancement specification](../specs/2026-12-07-material-configuration-enhancement-design.md)

The implementation extends the existing Procurement Material Configuration page and shared Main Line editor. It uses the installed material engine, existing catalogue and asset services, existing inspection and handover workflows, and both current workbook entry points. All implementation and verification are local.

## 1. Baseline, shared contracts and authorization

**Owner** Primary implementation thread. Own shared shapes, operation permissions, OpenAPI, integration and cross-workspace decisions.

- [ ] Capture the initial status and per-target diffs for the material editor, routes, workbook, procurement lifecycle, handover, estimate projectors, and order services. Preserve previous work on catalogue and ID-free workbook imports. Confirm the current worktree matches the approved workbook audit and record baseline failures against the untouched checkout.
- [ ] Define optional, additive material master references, category, unit and conversion shapes, stable brand variant fields, typed specification values, commercial, quality and delivery objects, and independent stage policies. Use a single shared vocabulary for form, storage, workbook and downstream projectors.
- [ ] Set the source of authority for each mutation. Retain Procurement material management, restrict master/definition administration to Super Admin, and keep pricing writes behind the existing pricing permission. Introduce narrowly scoped delivery-verification operations with project access and issued-policy checks for `designer`, `procurement`, `site_manager` and `super_admin`. Update route inventory, permission fixtures, frontend capability checks and OpenAPI together. Keep the existing workspace isolation gate on material operations.
- [ ] Set snapshot and digest boundaries. Preserve the representation of legacy rows and issued artifacts when new optional data is absent. Define the change set bound by preview tokens, including expanded variants, label resolution, definition versions and protected fields.

**Exit check** The shared model expresses a legacy row, two variants with distinct values, a current type/category definition, two different verification owner lists, and a mixed workbook batch. A permission matrix identifies both direct and delegated project access, protected fields, denied mutations and snapshot visibility.

## 2. Catalogue persistence and material write path

**Owner** Backend catalogue. Own the material domain schemas, revision and master models, item service, option/specification services, material API handlers, and shared upload integrations. Publish contract changes through the primary thread.

- [ ] Add reusable Material Names and categories through the existing Configuration catalogue pattern. Use unique normalized identity for name/category/type, reuse on concurrent creation, and validation for active references. Keep stable material and variant IDs trusted across reads and writes. Preserve legacy descriptions when no material master reference exists.
- [ ] Extend the existing UOM master with applicable material/pack roles, dimension, symbol, base-unit factor and precision. Reuse master CRUD and dropdown lookups. Validate decimal inputs and compatible master factors. Validate explicit per-material cross-dimension pack ratios separately. Keep work UOM references and historical quantity snapshots usable.
- [ ] Extend the existing definition lifecycle with keys, help and ordering, applicability and scope, expanded field kinds and validation, and existing scoped file handling. Define resolution priority between type defaults and specific category matches. Preserve historical revisions and validate optional partial drafts under existing save and activation semantics.
- [ ] Extend item and brand selection commands with per-brand product metadata and asset references. Preserve the per-variant storage model and linked-consumption protections. Add optional lead-time days, sample and quality dependencies, ordering and delivery settings, with a common validator for single-item and bulk changes.
- [ ] Reuse vendor and pricing references for reference price, unit/basis, GST, validity, terms and preferred/alternative vendors. Enforce integer paise and field authorization. Keep actual purchase and finance pricing on their current paths.
- [ ] Enforce independent before/after responsibility validation on new and changed enabled settings. Normalize disabling a stage to an empty active owner set after frontend confirmation. Preserve an unchanged ownerless legacy value during unrelated updates and produce an explicit resolution issue when using it for new operational work.
- [ ] Reuse existing draft opening, revision compare-and-set, audit and transaction boundaries. Validate updates using the original saved row and requested changes, with explicit clears. Validate asset ownership, attachment type, upload failures and retry behavior through existing storage utilities.

**Exit checks** Real route tests cover concurrent master reuse, independent brand variants, retained old fields, retired specifications, exact decimal ratios, scope and asset ownership, protected prices, role requirements on each stage, drafts, old rows and stale saves. Additive reads and writes leave historical artifacts unchanged.

## 3. Add/Edit form and protected configuration settings

**Owner** Frontend catalogue. Own `KnowledgeMaterialModePanel`, the brand picker, specification editor and validators, material items table, `ProcurementMaterialConfigurationPage`, and its API adapter. Workbook controls remain owned by the workbook slice.

- [ ] Extend the existing editor into Material Information, Brand & Product Details, Technical Specifications, Packaging & Ordering, Commercial Details, Quality & Inspection, and Stock & Delivery. Reuse project controls, expansion panels and styles.
- [ ] Use searchable material and brand selection, separate material/pack unit dropdowns, permissioned option creation, product details for each selected brand and version-aware dynamic fields. Keep legacy record viewing, add, edit, remove, variant and discard actions working.
- [ ] Render separate role checkboxes only when the corresponding verification stage is enabled. Validate at least one owner using canonical role keys. Confirm discarding a configured owner selection. Provide accessible errors for missing references, required fields, unauthorized changes, stale state and failed uploads.
- [ ] Refresh the appropriate lookup, configuration, demand and related project queries after writes. Preserve current focus and error recovery. At narrow widths keep inputs, preview tables, section controls and submit actions usable.

**Exit checks** Interact with real entry points as Super Admin and Procurement. Test keyboard brand search, independent brand details, unit/category selectors, all dynamic field types, optional uploads, before/after Yes and No, owner validation and disabling, long values, and legacy saves on desktop and mobile.

## 4. Operational snapshots and physical verification

**Owner** Backend workflow for demand, issued-order projection, lifecycle/evidence, and role checks. Frontend workflow owns existing inspection, delivery and handover views and access affordances. Primary thread integrates route and contract changes.

- [ ] Trace stable material IDs through `project-material-demand.service.ts`, material sign-off and purchase-order issuance. Carry before/after owner lists, policy/version, and applicable quality and unit snapshots through direct and basket purchases. Keep already-issued and approved data immutable. Keep excluded or unavailable legacy ownership visible and require a current configuration resolution where new work depends on it.
- [ ] Derive stage checks from the project and issued order/revision or delivery scope together with the stable material. Extend existing inspections to record a before-delivery result without using a project visit slot. Extend delivery/handover to record the after-delivery result and link both surfaces to the canonical stage record. Source delivery chronology from existing recorded evidence. Preserve late, failed and corrected records with their actual times.
- [ ] Reuse the existing project access, evidence, finding, assignment, notification and transaction helpers. Authorize every completion with active identity, operation permission, project and issued-order scope, stored role membership and required individual assignment. Check the source version and deduplicate concurrent completion/retry. Attach remarks, result, actor, recorded/performed times and evidence. Append corrections and audit the actual actor and role.
- [ ] Surface due/completed/failed states to eligible users in their existing workspaces. Readiness and handover use canonical records for applicable enabled checks. Preserve existing material sign-off, vendor scope, visit count, project access and financial semantics.

**Exit checks** Run separate before/after flows for two distinct projects, buyers, Designers and Project Managers. Cover denied cross-project, wrong stage, unselected role, stale assignment, completed result, previewed policy changing before issue, issue freezing and role changes after issue, replay, concurrent attempts, missing delivery evidence, late and failed outcomes, findings and corrections. Check Super Admin only completes stages that include that role. Confirm no visit is consumed and existing issued work and finance remain intact.

## 5. Extend current Excel and printable reference

**Owner** Workbook slice. Own the workbook shared layout under primary-thread review, parser/worker, downloads, help panel, workbook services, preview/apply tests and printable guidance.

- [ ] Confirm and record the actual baseline of both v1/v2 workbook formats with generated fixture workbooks and the column report in the approved spec. Keep the existing worksheet name, metadata rows, hidden IDs/versions, hierarchy and column order. Append optional new columns through the agreed extended layout, with both old readers retained.
- [ ] Generate named columns for material, category, units, stage roles, and the remaining new configuration fields. Extend structured cells for brand-specific product fields and dynamic specification values by configured keys and named brand. Keep earlier brand and specification cells readable. Interpret asset references only within existing upload and access controls. Keep blank values on update distinct from explicitly clearing allowed values.
- [ ] Route preview/apply through the shared material validator. Resolve name paths, parse canonical role labels, match material and variant identities, validate version and ownership, expand brand changes with row/destination issues, and check resolved permissions and bounds. Keep preview read-only and apply transactional with the existing idempotency receipts and conflict handling.
- [ ] Round-trip both downloads. Extend the existing instructions and offer printable guidance from the workbook area with column meanings, named example rows, matching rules, per-brand structure, material vs pack units, and before/after verification owner examples.

**Exit checks** Main Line and catalogue round-trips and v1/v2 uploads succeed where supported. Verify named brands/types, optional old omissions, reference and scope errors, formula rejection, expanded row limits, stale previews, incomplete owners, no automatic IDs, legacy round-trip, no-change rows, atomic rollback and repeat submit. Verify printed guidance uses the actual shipped column labels and contains both destinations and examples.

## 6. Integrated regression, verification and handoff

**Owner** Primary thread owns final diff and handoff. Verification is sequential after integrated edits.

| Scope | Suites and evidence |
| --- | --- |
| Backend authority and material metadata | Run the material replica-set, pricing, demand, route registry, authorization, OpenAPI and workbook suites. Include distinct projects and records created before the change. Use the version-matched local MongoDB executable. |
| Operational lifecycle and issued snapshots | Run inspection and handover domain and replica-set tests, project manager quality, material sign-off/order, procurement purchase flow, and vendor execution suites. Compare prior issued material snapshots with new issued and current editable ones. |
| Independent consumers | Run estimator catalogue and estimate publication/revision tests, material selection, pricing, procurement and finance rounding/commitment regressions. Prove configured GST and reference prices do not alter existing ledger or commitment totals. Exercise the current stock-check path with old and new records. |
| Frontend and Excel | Run `ProcurementMaterialConfigurationPage.test.tsx`, `KnowledgeMaterialModePanel.test.tsx`, workbook parser and panel, material selections, and affected workflow/adapters tests. Open the fixture-backed workspace at desktop and phone widths, save and edit an item, inspect both stage controls and complete both scoped flows, and round-trip both Excel entry points. |
| General | In each of `backend` and `frontend`, run `npm run typecheck`, `npm test` and `npm run build` after focused runs. The repository has no lint script. Run `git diff --check`, compare to the starting status, and record pre-existing failures separately. |

Validate an additive rollout in local fixtures with mixed old and new data. Keep actual live migrations and deployment outside the scope of this implementation. The completion report includes the audit, workbook layouts and printable guidance, frontend/backend files, MongoDB schemas, API operations, workflow and authorization results, migration status, exact test commands/results, limitations, and manual E2E navigation for both roles and workbook locations.

## Parallel work and integration boundaries

The primary thread settles the shared contract before implementation slices start. The editor can build against the agreed contracts while the catalogue backend builds its validations and persistence. After the project snapshot shape settles, the operational frontend and backend can proceed on separate files. The workbook parser and help can proceed against the agreed layout while catalogue persistence is built. Workbook apply and operational completion integrate after the common backend validators and source fences. Only one owner edits shared schema, authorization, OpenAPI or the merged item service at a time. Run the final review and verification after all owned changes are integrated.
