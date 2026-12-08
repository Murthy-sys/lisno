# Remove Configuration material sign-off entry

Approved specification: [Removal specification](../specs/2026-12-08-remove-configuration-material-signoff-entry-design.md).

## Scope and ownership
One implementation owner modifies only `frontend/src/features/ai-estimator-knowledge/KnowledgeBaseIndexPage.tsx`. Preserve existing templates, backend behavior, project checklists, and other toolbar actions. Capture the current status and target diff before editing; preserve unrelated changes.

## Tasks in dependency order
1. Remove the `MaterialTemplateEditorButton` import and its toolbar render. Do not add a replacement or placeholder. Covers specification acceptance criteria 1 and 2.
2. Run frontend `npm run typecheck`. Perform a rendered Configuration toolbar check as Super Admin: the removed button is absent and remaining actions are present with normal layout flow. Use existing test/browser tooling; do not add a redundant test for this simple removal. Covers criteria 1–3.
3. Inspect the final target diff, run `git diff --check`, and check `git status --short`. Report verification results and any limitations. Covers criterion 4.

## Parallelism
This is a single-file change. Implementation and verification are sequential. In Mode A, a separate read-only verification agent can check the integrated result after the writer finishes; no concurrent writers are needed.

## Completion criteria
The requested toolbar entry is removed, other actions remain intact, frontend typecheck passes, rendered verification is recorded, and the diff is limited to the approved scope and working documents.

## Implementation and verification completed
- Removed only the toolbar component and its import from KnowledgeBaseIndexPage.tsx.
- Frontend `npm run typecheck`: passed.
- Existing rendered `KnowledgeIndexPage.test.tsx`: 60 tests passed, verified by the independent verification agent.
- Temporary rendered toolbar assertion: passed; confirmed the removed button is absent and reusable-values, timeline, and request actions remain. Temporary test removed after execution.
- `git diff --check`: passed. No browser screenshot/layout inspection or full build was run for this two-line removal. No backend, data, migration, or deployment changes.
