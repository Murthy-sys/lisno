# Direct Design selection items: task plan

Date: 2026-11-30
Status: Complete. Implementation, review, focused tests, typecheck/build, and browser checks passed on 2026-11-30.

Source of truth: [Approved specification](../specs/2026-11-30-direct-design-selection-items-design.md).

## Scope and ownership

Remove generic requirement rows that already have a Material selection task, keeping the actual selection workflow and unrelated checklists intact.

- Primary owns baseline preservation, integration, review, browser verification, and documentation.
- One frontend implementer owns `frontend/src/features/workflow/ProjectDesignRequirementsPanel.tsx` and its focused test file together.
- `ProjectWorkflowPanel.test.tsx` may be updated only for an integration regression proving the actual Material section remains visible. Production workflow mounting, Material editor, backend, shared components, and API contracts stay unchanged.
- Preserve all existing uncommitted changes, including the preceding UI improvements for unrelated requirements.

## Task 1: Baseline and presentation trace

Owner: primary. Depends on plan approval and execution-mode selection. Acceptance: AC1–AC4.

- Capture dirty paths and target contents/diffs before writing.
- Confirm `materialSelectionId` identifies rows represented by the separate Material selections area.
- Inspect loading/error, cached refresh, mutation feedback, and retry branches before introducing an early return.
- Prepare fixtures for linked-only, mixed, legacy unlinked, empty, and failed-refresh states.

## Task 2: Remove duplicate presentation

Owner: one frontend implementer. Depends on task 1. Acceptance: AC1–AC3.

- Derive visible generic requirements by excluding rows with `materialSelectionId`; never join or filter by names.
- Render category groups from those remaining entries.
- Hide the generic panel after a successful linked-only response when no loading/error or outstanding mutation feedback needs presentation. Avoid displaying a misleading empty-state message for requirements represented in Material selections.
- Keep existing empty-state behavior for a genuinely empty response and preserve unlinked legacy requirements.
- Preserve fetch error/retry and uncertain mutation recovery. Do not hide cached-content errors or outstanding mutation feedback when visibility changes.
- For mixed projects, retain the backend's complete blockers list under “Project submission checks”, explaining that it includes Material selections. Do not calculate a filtered blocker count or parse message strings.
- Leave action authorization, payloads, validation, idempotency, query refresh, and backend submission enforcement unchanged. Do not add a replacement deferral form to the Material editor.

## Task 3: Focused review and regression checks

Owner: primary or bounded test/review agent in Mode A. Depends on task 2. Acceptance: AC1–AC5.

- Review the diff for frontend-only scope and preservation of existing work.
- Replace the now-obsolete linked-row display expectation with regression coverage for hidden linked-only presentation.
- Check mixed rows, legacy unlinked rows, fetch errors, mutation recovery, and existing checklist/note validation. Preserve the disclosure/deferral test using an unlinked requirement where appropriate.
- Add or extend the workflow integration test to demonstrate the Material section remains available while the duplicate generic panel is hidden.
- Run from `frontend/`:

```sh
npm test -- src/features/workflow/ProjectDesignRequirementsPanel.test.tsx src/features/workflow/ProjectWorkflowPanel.test.tsx src/features/workflow/ProjectMaterialSelectionsPanel.test.tsx
npm run typecheck
npm run build
```

- Resolve failures introduced by this change. Do not repeat full repository/backend suites for this bounded presentation change.

## Task 4: Browser verification and handoff

Owner: primary. Depends on task 3. Acceptance: AC1–AC5.

- Render the real requirement and Material components with synthetic data and existing Designer styles, without restarting the user's backend.
- At desktop and 390px, verify the linked-only item appears once in Material selections with its two-option preparation UI; no duplicate heading, link, or deferral form remains.
- Check a mixed project retains unrelated requirements and labelled project-wide checks. Verify legacy and error states remain accessible and no horizontal overflow is introduced.
- Run `git diff --check` and compare final changed paths with baseline. Move temporary QA artifacts outside product source and stop only this task's temporary preview.
- Record exact checks/results, affected files, remaining limitations, and artifact locations. No commits, deployment, dependencies, migrations, or live-data changes.

## Execution boundaries

Keep one parent task in progress. In Mode A, keep component/test edits with one implementer; the primary can independently prepare synthetic browser fixtures. Perform integrated review before final verification. No overlapping writers or ceremonial agent split. In Mode B, perform these tasks inline.

Implementation and sub-agent work begin only after the execution-choice gate.

## Execution record

- Baseline status, diff and target files saved in `/tmp/lisno-direct-selection-baseline/`. One implementer owns the panel and bounded test files; primary prepares independent browser fixtures with both real components.

- Source change filters generic requirements by stable `materialSelectionId`, hides successful linked-only presentation, and retains error/busy/retry/notice feedback. Mixed projects keep the complete server blocker list under Project submission checks. The now-unreachable duplicate link was removed; API/mutation/Material code and CSS unchanged.
- Primary review confirmed only the three assigned tracked files changed relative to baseline. Existing unrelated dirty diffs preserved.
- Focused three-file run: **57 passed**. Typecheck found an unsupported `exact` option on a Testing Library role query; primary removed this redundant test-only option. Final workflow-file rerun: **33 passed**. Final typecheck/build pending.
- Browser checks rendered both actual components with Designer styles and synthetic APIs: linked-only item appears once; no duplicate requirements heading/form; two material choices save correctly and expose two image inputs. At 1440px and 390px, no horizontal overflow; mobile Material-region axe found zero violations. Mixed projects retain only the unrelated generic item; legacy unlinked rows retain their controls; fetch errors expose Retry requirements. Screenshots inspected.
- Synthetic harness/screenshots/logs moved to `/tmp/lisno-direct-selection-qa/`. Preview port 4189 and browser session stopped. Existing backend untouched.

## Final verification

- `cd frontend && npm test -- src/features/workflow/ProjectDesignRequirementsPanel.test.tsx src/features/workflow/ProjectWorkflowPanel.test.tsx src/features/workflow/ProjectMaterialSelectionsPanel.test.tsx`: **57 passed**.
- After the test assertion typing correction, `npm test -- src/features/workflow/ProjectWorkflowPanel.test.tsx`: **33 passed**.
- `cd frontend && npm run typecheck`: **passed** on final code.
- `cd frontend && npm run build`: **passed**; existing large-chunk warning remains. Ignored `frontend/dist/` and TypeScript cache generated.
- `git diff --check`: **passed**. No tracked changes outside the three assigned files relative to the captured dirty baseline.
- Browser checks used synthetic data and actual frontend components; no live-data writes. Selection save used two distinct IDs and revealed two upload inputs. Existing Material approval/upload behavior was covered by its unchanged rendered test suite rather than repeated end-to-end backend testing.
- No API/backend/CSS/dependency changes, migrations, commits, deployment, or service restarts. Full repository/backend suites were intentionally not repeated for this bounded frontend presentation change. No lint script exists.
