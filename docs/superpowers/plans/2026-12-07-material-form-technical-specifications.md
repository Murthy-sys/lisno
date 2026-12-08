# Material Configuration technical specifications correction

Status: Implemented in Mode A; independent integrity review and focused final verification passed.

Source: [Approved specification](../specs/2026-12-07-material-form-technical-specifications-design.md).

## 1. Establish the correction boundary and field mapping

Owner: primary agent. Dependencies: execution-mode selection.

- Capture current dirty paths and relevant diffs before edits. Identify only the technical-field additions from the earlier Configuration work; do not revert whole files.
- Establish one shared mapping of the 15 form fields to material-item properties, validation and stable workbook keys. Reuse existing product model/code/datasheet properties where their semantics agree. Store remaining measurements/text in optional material-item technical details using the existing measurement/value validation.
- Keep product-selector codes distinct from technical values in Excel. Keep brand-specific product values associated with their existing material/brand records.
- Inspect explicit saved dynamic field identities before binding equivalent fields; do not merge records or overwrite values based only on matching labels. Preserve additional dynamic specifications and resolve duplicate editable controls through one canonical binding. Record any existing conflicting values as an explicit validation state rather than silently choosing one.
- Preserve absent values, zero as an explicit valid measurement, paired units, existing version checks and permissions. No automatic definition creation or activation.

Owned areas: shared contracts/mapping and integration decisions. Acceptance: requirements 1–8 and saved-data preservation.

## 2. Material persistence, validation and Excel backend

Owner: backend implementer. Depends on task 1.

- Extend material-item request validation, persistence and responses for the settled optional technical fields, using existing material save/read paths.
- Reuse authenticated material attachment uploads; validate PDF type and same-Main-Line ownership. Do not use the Configuration-specific datasheet endpoint for new material uploads.
- Extend existing workbook field resolution/export and reference data so all 15 fields work without an active material-type definition. Keep the current sheets and preview/Apply flow; use explicit stable technical keys to avoid collisions with dynamic field names.
- Preserve legacy workbook formats, omitted-field updates, pinned dynamic values, unchanged import no-op, per-brand identity, atomicity and row-specific errors.
- Add isolated transactional tests for two materials/types/brands, save/reopen, partial updates, invalid measurement units, wrong file type and cross-Main-Line attachments.

Ownership: backend material services/contracts/models and workbook backend tests only. Covers requirements 1–8.

## 3. Correct form placement and restore Configuration

Owner: frontend implementer. Depends on task 1; can run alongside task 2 after contracts settle.

- Render the existing technical field component under Technical Specifications in `KnowledgeMaterialModePanel.tsx`, using material-item data and attachment APIs. Show the 15 fields even when no dynamic definition exists.
- Keep current layout compact. Avoid a duplicate section heading or duplicate product/specification controls. Preserve existing additional dynamic fields, material fields and brand behavior.
- Make Material Type visibly a dropdown with an indicator, preserving searchable category-filtered options, keyboard navigation, selected values and explicit add-type action.
- Remove the misplaced technical fields, Configuration-specific upload actions and busy-state/data-source wiring from `KnowledgeSpecificationBuilder.tsx`, `KnowledgeModePanel.tsx`, section editor and related API/data-source code where used only by the recent feature.
- Preserve original Configuration edit/copy/save behavior. Existing legacy technicalDetails must not be dropped during ordinary edits or copied into new Configuration specifications.
- Extend workbook generation, references and parser to use task 1's canonical mapping. Include all 15 fields in templates without requiring a dynamic definition; retain upload/preview/apply UI.
- Add rendered tests for field visibility, selection, saves, reopen, upload errors and absence of the misplaced Configuration controls.

Ownership: frontend only. Covers requirements 1–10.

## 4. Remove unused Configuration-only backend wiring and integrate

Owner: primary agent. Depends on tasks 2 and 3 completing.

- Remove newly introduced Configuration-only upload routes, operation registry/OpenAPI entries and helpers that are no longer used. Retain authenticated reads or passive compatibility only where needed to preserve access to saved files or avoid destructive data loss; no new Configuration uploads or editing actions remain.
- Keep existing saved technicalDetails opaque/pass-through where necessary. Ensure normal Configuration edits are not newly blocked by misplaced optional fields. Do not delete uploaded objects or mutate stored records.
- Update tests to verify original Configuration behavior and ensure retained compatibility cannot enable new misplaced edits. Reconcile shared types and every consumer with the approved mapping.
- Check real XLSX parsing, backend preview/Apply and reopened material values using isolated records; ensure Main Line pricing data remains unchanged.

Acceptance: requirements 7–10 and all original Configuration regression checks.

## 5. Review and verify

Owner: integrity reviewer followed by verification runner in Mode A; primary agent sequentially in Mode B. Depends on integration.

- Review stable IDs, per-brand mappings, duplicated fields, legacy preservation, authorization, attachment ownership, import no-op and omitted-field behavior. Resolve confirmed issues before final verification.
- Backend focused checks: material configuration/save and workbook replica-set tests, technical value validation, and route-operation inventory tests affected by removals.
- Frontend focused checks: Material Mode form, technical field component, Material Master selection, Configuration Specification builder/Mode save, workbook parser and preview/Apply tests.
- Run `npm run typecheck` and `npm run build` in backend and frontend, then `git diff --check` and inspect status. No lint script exists.
- Use isolated browser fixtures or test data to inspect this exact Material Configuration form at desktop and mobile widths: dropdown selection, all 15 fields, save/reopen, PDF upload, keyboard/focus and compact layout. Also inspect Configuration to confirm the recent technical section is absent.
- Report exact checks, unrun checks, temporary outputs and limitations. No live customer records are used for verification.

## Parallel execution and ownership

Keep one parent task in progress. Only tasks 2 and 3 run in parallel, after task 1 establishes the contract. Backend and frontend agents must not edit shared files or each other's paths. Task 4 starts after both writers finish; review and final verification follow integration. In Mode B perform the same tasks inline.

No dependencies, data migration, backfill, service restart, deployment, commit or live mutation are included. Existing files and uploaded data are not deleted as part of this correction.

## Settled mapping

MaterialConfigurationDetails.technicalDetails stores the eight measurements plus Colour, Finish, Material Grade and Material Composition. Existing product.model, product.code and product.datasheetId store the other three fields. Workbook keys are technical.<camelCaseKey>, with technical.datasheet for the saved PDF reference. Export rows carry the saved brand/product selector when available; every row remains attached to its material ID. Existing arbitrary dynamic field IDs remain separate additional type specifications, with no name-based merging. Existing product/quality warrantyMonths retain their existing semantics; the new technical Warranty Period is not automatically converted. Configuration keeps legacy technicalDetails only as passive data: ordinary edits preserve them by stable specification ID, new values and copies are rejected, and no new Configuration upload endpoint remains.

## Final evidence

- Fixed fields appear in the Material Configuration form without a material-type definition. Common measurements/text save in material details; model/code/PDF save with the selected brand. Material Type has a dropdown indicator and retains category filtering and keyboard search. Existing arbitrary dynamic fields remain separately labelled Additional type specifications; no unsupported name-based alias or data migration was introduced.
- Configuration no longer has technical inputs, upload actions, busy wiring or technical-copy behavior. Its new datasheet POST route was removed from runtime, registry, OpenAPI and fixtures. Authenticated GET remains for legacy files. The compatibility guard preserves existing opaque values by stable specification ID and rejects new/changed values.
- Backend command: `npm test -- tests/material-configuration-workbook.replica-set.test.ts tests/material-technical-details.test.ts tests/knowledge-technical-specifications.test.ts tests/route-operation-registry.test.ts tests/ai-estimator-knowledge-material.replica-set.test.ts --maxWorkers=2`: 109 tests across 5 files passed. Sandbox local-listener EPERM required isolated replica-set escalation.
- Frontend: 158 tests across 8 focused suites passed (technical fields, Configuration builder/Mode saves, material selection/page, workbook parser/panel). Both workspaces passed typecheck and production build; git diff --check passed. Independent integrity review found no confirmed defect.
- A real XLSX generation/edit/parse/preview/Apply/reopen regression passed against isolated Mongo, followed by unchanged export/import no-op. It covers fixed values without definitions, two types/brands, omitted values, zero/scientific numbers and attachment validation.
- Browser QA used the actual Material form with isolated mocked APIs at 1440px and 390px: all 15 fields, category/type keyboard selection, brand-specific fields, PDF upload, save/reopen and no horizontal overflow passed. Accessibility scan reported no violations with colour contrast disabled. Parent inspected desktop/mobile captures. Temporary fixture, screenshots, browser and port5193 server were cleaned up. This was not a live backend browser journey.
- Frontend retains existing large-bundle warnings. Full workspace suites, OCR, full contrast audit and live-data verification were not run; no lint script exists. Backend logs are `/private/tmp/lisno-material-correction-final-backend-{tests-escalated,typecheck,build}.log`; final status log is in the same temporary directory. Ignored build outputs and TypeScript caches remain.
- No dependencies, live-data changes, file/data migration, application restart, commit or deployment performed.
