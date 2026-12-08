# Material Configuration reference styling task plan

Date: 2026-12-08
Status: Implemented and verified (Mode A)

Approved specification: [Material Configuration reference styling](../specs/2026-12-08-material-form-reference-styling-design.md). User approved the specification in this conversation.

## Scope and ownership
Primary implementer owns the integrated form markup, presentation variant, styles and regression tests. Preserve the existing dirty worktree by recording initial status and per-target diffs before edits. No backend or shared data-contract changes.

Likely targets:
- `frontend/src/features/procurement/ProcurementMaterialConfigurationPage.tsx`
- `frontend/src/features/ai-estimator-knowledge/KnowledgeMaterialModePanel.tsx`
- `frontend/src/features/ai-estimator-knowledge/KnowledgeMaterialDetails.tsx`
- `frontend/src/features/ai-estimator-knowledge/KnowledgeMaterialBrandPicker.tsx` only if a scoped presentation prop is necessary.
- Procurement-scoped CSS, plus scoped hooks in existing material/workbook styles where necessary.
- Adjacent Material Configuration, shared material-mode and workbook component tests.

## Dependency-ordered tasks
1. **Baseline and integration boundary.** Inspect form consumers, theme tokens, existing icons, attachment handling and runtime availability. Record target diffs. Establish a Procurement-only presentation variant/wrapper; confirm default shared Configuration rendering remains unchanged.
2. **Form composition.** Consolidate the Add/Edit/Variant heading. Place Category, Type, Name, SKU and Unit in one responsive information grid; retain dependent selectors, inline master creation, hints and errors. Group Brands and Image below it without duplicate headings. Keep DOM reading order consistent with visual order.
3. **Section and upload styling.** Add solid theme-green section headers, compact spacing, a matching Technical Specifications disclosure and Description section. Style the image upload action and selected-image preview through existing upload handling; revoke local object URLs and preserve saved attachment access/removal. Do not restore removed product/datasheet fields or change upload limits.
4. **Header and toolbar.** Compact the page heading and workbook actions, using established icons or small inline SVGs if needed. Preserve instructions, filters, selected filename, Apply and validation states. Keep remaining form sections and saved items functional.
5. **Focused interaction coverage.** Update/add meaningful rendered tests for scoped headings/layout structure, dependent fields, add/edit/variant behavior, brand and image actions, technical disclosure/invalid-field reveal, and workbook controls. Confirm the default shared form consumer retains its existing behavior.
6. **Integrated review and verification.** Review the final scoped diff; resolve findings before final checks. Inspect desktop, 768px and 390px screenshots and exercise keyboard focus, long labels, loading/error states and image selection/removal using existing test data or mocked browser responses. Do not mutate real records merely for visual QA.

Keep only one parent task in progress. Tasks 2–4 share component boundaries and should not have overlapping writers.

## Acceptance trace
- Specification requirements 1–2: task 4 plus toolbar/navigation tests.
- Requirements 3–5: tasks 2–3 plus form and attachment interaction tests.
- Requirements 6–8: task 3 plus disclosure, validation and save regressions.
- Responsive/accessibility criteria: tasks 5–6 with wide/tablet/mobile rendered inspection.
- No behavior or shared-screen regressions: tasks 1, 5 and 6; no API/schema edits.

## Verification commands
- `cd frontend && npm test -- src/features/procurement/ProcurementMaterialConfigurationPage.test.tsx src/features/ai-estimator-knowledge/KnowledgeMaterialModePanel.test.tsx src/features/procurement/MaterialWorkbookPanel.test.tsx`
- Run any additional focused attachment/brand tests changed by the implementation.
- `cd frontend && npm run typecheck`
- `cd frontend && npm run build`
- `git diff --check` and `git status --short`.
- Browser visual/keyboard checks at wide desktop, 768px and 390px. Report exact evidence and limitations if runtime access is unavailable.

## Execution modes and parallel boundaries
After Mode A selection, independent read-only audits of form composition and theme/attachment reuse may run in parallel. Keep the shared form implementation under one writer; a separately assigned test writer may work only after the presentation contract is settled. Run integrity review after writers finish, then final verification on the integrated result. In Mode B the primary agent performs equivalent steps inline.

## Operational boundaries
No dependencies, database migration, service restart, commit, deployment or external communication is planned. Use ignored temporary paths for screenshots/runtime artifacts and report them in the handoff. Preserve the previously simplified workbook Apply UI and all existing validation rules.

## Execution evidence
- User approved both documents and selected Mode A. One frontend writer implemented the scoped presentation; independent integrity review identified and verified the fix for category/type focus loss.
- Focused test command additionally includes `src/features/ai-estimator-knowledge/KnowledgeMaterialDetails.test.tsx`: 57 tests passed. Final verification's initial run had one 5-second timeout; unchanged rerun passed all 57.
- Browser checks used fully intercepted synthetic API data at 1440, 768 and 390 pixels. No horizontal overflow at tablet/mobile; native Technical Specifications disclosure opens/closes with Enter; category and type keep focus after selection. All five desktop information controls measure 50px high. No browser console errors observed.
- Screenshots/logs are temporary QA artifacts in `/private/tmp/lisno-material-style-qa/` and `/private/tmp/material-style-final-390.png`, `/private/tmp/material-style-final-768.png`. No real saved materials were mutated.
- No dependencies, backend changes, migrations, restarts, commits or deployment. Full test suite and live upload/save were not run for this presentation-only scope.
- Final frontend typecheck and production build passed; `git diff --check` passed. Vite reports its large-chunk warning.
