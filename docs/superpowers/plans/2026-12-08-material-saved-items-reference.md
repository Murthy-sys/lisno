# Saved Items reference styling task plan

Date: 2026-12-08
Status: Implemented and verified; Mode A

Approved specification: [Saved Items table styling](../specs/2026-12-08-material-saved-items-reference-design.md).

## Scope and ownership
A single frontend writer owns the table markup, scoped styles, compact presentation wiring and focused tests. Record initial dirty paths and target diffs; preserve the preceding Material Configuration form changes. No backend, workbook or data-contract changes.

## Dependency-ordered tasks
1. Inspect `KnowledgeMaterialItemsTable.tsx`, its consumers, current action permissions and adjacent tests. Capture the existing diffs before editing.
2. Pass the existing compact presentation setting from `KnowledgeMaterialModePanel.tsx` to the table. Keep the default shared Configuration rendering unchanged.
3. Add a labelled Search materials control to the compact Saved Items header. Filter description, displayed brand and type without changing source items; show matching/total count and no-results state. Keep action identity based on stable item IDs.
4. Apply scoped theme-green table headers, compact aligned rows and action controls. Use outlined Details with its expansion indicator, immediately followed by accessible pencil Edit and trash Delete icon buttons. Remove Add variant from the compact table and remove the duplicate Remove control inside expanded Details. Reuse the existing removal handler and confirmation, permission, busy-state and unsaved-editor guards. Do not add Add Material; preserve the form's Add Item action.
5. Verify search/clear/no-results behavior, row identity, expansion, Edit/Delete callbacks, absence of Add variant in the compact table, read-only/busy states and unchanged default shared presentation using focused rendered tests. Preserve unsaved-editor guards.
6. Review the integrated diff and check desktop/tablet/mobile rendering, horizontal overflow and keyboard interaction. Run frontend typecheck/build and repository diff hygiene. Resolve any findings before reporting completion.

Only one parent task remains in progress at a time. Tasks 2–4 share files and require one writer.

## Affected areas
- `frontend/src/features/ai-estimator-knowledge/KnowledgeMaterialItemsTable.tsx`
- `frontend/src/features/ai-estimator-knowledge/KnowledgeMaterialModePanel.tsx`
- `frontend/src/features/ai-estimator-knowledge/knowledge-material-mode.css`
- Adjacent table tests and existing material panel/Procurement page tests as needed.

## Acceptance and verification
- Spec criteria 1 and 4: scoped markup/style review and shared-consumer regression checks.
- Criterion 2: rendered search tests for description, brand, type, clearing and no matches.
- Criterion 3: existing action callbacks, expansion and permission/busy-state tests.
- Criterion 5: browser checks at 1440px, 768px and 390px, keyboard focus/disclosure checks, plus commands below.

Commands:
- `cd frontend && npm test -- src/features/ai-estimator-knowledge/KnowledgeMaterialItemsTable.test.tsx src/features/ai-estimator-knowledge/KnowledgeMaterialModePanel.test.tsx src/features/procurement/ProcurementMaterialConfigurationPage.test.tsx`
- `cd frontend && npm run typecheck`
- `cd frontend && npm run build`
- `git diff --check` and `git status --short`.

Use synthetic browser data; do not mutate saved materials for visual checks. Report any unrun checks or existing warnings accurately.

## Execution boundaries
After Mode A selection, use one implementation writer; independent read-only visual preparation may proceed concurrently. Review follows completed writes, then final verification on the integrated result. In Mode B, perform these steps inline. Do not spawn agents before execution-mode selection.

No dependencies, migrations, service restarts, commits, deployment or external communication. Keep temporary QA artifacts outside tracked source paths.

## Verification results
- Integrated focused tests: 3 suites, 49 tests passed. Frontend typecheck/build and git diff --check passed.
- Browser with synthetic data: 1440/768/390px checked; no page overflow; narrow table scroll, search/count/empty state and keyboard disclosure/action focus order passed. Details, Edit and Delete appear together; compact Add variant and Add Material absent.
- Read-only integrity review found no actionable defects. Existing edit/delete callbacks, confirmation and permissions retained.
- Vite retains a large-chunk warning. Full frontend suite not run for this scoped UI change; no backend/dependency changes or live data mutations.
- Browser artifacts: /private/tmp/saved-items-final-{1440,768,390}.png. Build output: ignored frontend/dist/; TypeScript caches: frontend/node_modules/.tmp/.
