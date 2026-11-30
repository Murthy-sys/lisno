# Design requirements UI: task plan

Date: 2026-11-30
Status: Complete. Approved Mode A implementation, focused regression checks, and desktop/mobile visual verification finished on 2026-11-30.

Source of truth: [Approved specification](../specs/2026-11-30-design-requirements-ui-design.md).

## Scope and ownership

Improve only the Design requirements panel's presentation: clear Material-selection action, status badges, compact hierarchy, bordered blocker disclosure, and a separate note/action area. Preserve all approval and deferral behavior.

- Primary owns integration, documentation, target diff preservation, and final verification.
- UI implementation owns `frontend/src/features/workflow/ProjectDesignRequirementsPanel.tsx` and `project-design-requirements.css` together. Do not split these tightly related files among simultaneous writers.
- Focused test work is limited to `ProjectDesignRequirementsPanel.test.tsx`; change another test only if this presentation change demonstrably requires it.
- No changes to APIs, backend, shared UI components, Material option editor, dependencies, or service lifecycle.

## Task 1: Capture baseline and confirm styling boundaries

Owner: primary. Dependencies: task-plan approval and execution-mode choice. Acceptance: specification criteria 1–6.

- Capture current dirty paths and per-target contents/diffs before writing. Preserve the previous Material-selection link and test changes already present.
- Inspect existing surface, text, border, primary-action, focus, and field tokens, including Design-screen overrides.
- Identify existing requirement/workflow tests and prepare synthetic pending, acted, read-only, long-label, loading, and error states for validation.

## Task 2: Implement the approved presentation

Owner: one UI implementer. Depends on task 1. Acceptance: criteria 1–5.

- Add compact section explanation and a bordered blocker disclosure with correct singular/plural wording and visible expansion/focus affordances.
- Structure each requirement with distinct item name, requirement description, outlined text status badge, and supporting details.
- Style the existing Material anchor as the prominent olive action. Keep its link semantics, accessible name, and exact item destination.
- Place the note field and backend-permitted actions in a separate warm neutral bordered region. Bound the form width, keep the textarea resizable, and retain visible secondary deferral controls.
- Use section-scoped styles for crisp boundaries, existing typography, reduced gaps, readable disabled/error states, and square corners. Add no icons, animation, shadows, gradients, or new visual dependencies.
- At narrow widths, stack and wrap content without horizontal overflow. Preserve DOM reading/tab order.
- Leave mutation handlers, validation rules, query keys/refresh, permissions, versions, and idempotency unchanged.

## Task 3: Focused regression review and checks

Owner: primary or bounded reviewer/test agent in Mode A. Depends on task 2. Acceptance: criteria 1–4 and 6.

- Review the integrated diff for presentation-only scope and preservation of pre-existing edits.
- Use existing rendered tests to confirm Material link destination, allowed actions, note/checklist validation, read-only state, and error/retry behavior. Add only a meaningful interaction assertion if the changed disclosure or semantics needs coverage; avoid CSS snapshot tests.
- Run from `frontend/`:

```sh
npm test -- src/features/workflow/ProjectDesignRequirementsPanel.test.tsx src/features/workflow/ProjectWorkflowPanel.test.tsx
npm run typecheck
npm run build
```

- Fix failures introduced by this change. Do not repeat the full repository suites for this localized presentation change; record any unrelated pre-existing failure explicitly.

## Task 4: Visual verification and handoff

Owner: primary. Depends on task 3. Acceptance: criteria 1–6.

- Render the actual component using synthetic data without restarting the user's backend. Inspect desktop and 390px screenshots at the same state as the supplied reference.
- Verify the Material action is clearly distinguishable from text, action text contrast is readable, and the note/deferral area has distinct hierarchy.
- Exercise blocker disclosure, keyboard focus, Material anchor navigation, note validation, and permitted actions. Check pending/acted/read-only/error states and long labels for overflow.
- Recheck focused tests only if visual corrections change behavior. Run `git diff --check` and final status comparison.
- Move temporary harness/screenshots/logs outside product source and stop only this task's temporary process.
- Record changed files, exact checks/results, visual evidence location, and remaining limitations in this plan. No deployment, commits, data changes, or backend restart.

## Execution-mode boundaries

Keep one parent task in progress. In Mode A, independent read-only inspection of token/override behavior and existing test/accessibility coverage may run in parallel after task-plan approval and mode selection. Keep the component/CSS implementation with one owner; review the integrated result before final verification. Given this small scope, do not add agents solely for ceremony. In Mode B, perform the same tasks inline.

No product implementation or sub-agent work begins before the execution-choice gate.

## Execution record

- Baseline status, repository diff, and target files preserved in `/tmp/lisno-design-requirements-ui-baseline/`. Prior Material integration changes remain owned by the earlier task.
- One frontend implementer owns the three bounded panel/CSS/test files. Primary owns the separate synthetic browser harness, integration, final checks, and documents.

- Implemented only the three owned frontend files. Primary reviewed the integrated diff against captured target contents: presentation wrappers/copy/CSS and one interaction regression test; mutation, permission, validation, retry, and query logic unchanged. No changed tracked diff outside the three-file scope compared with baseline.
- `cd frontend && npm test -- src/features/workflow/ProjectDesignRequirementsPanel.test.tsx src/features/workflow/ProjectWorkflowPanel.test.tsx`: **39 passed**.
- `cd frontend && npm run typecheck`: **passed**.
- `cd frontend && npm run build`: **passed**; existing Vite large-chunk warning remains. Ignored `frontend/dist/` and normal TypeScript build cache generated.
- `git diff --check`: **passed**.
- Browser verification used the actual component with global brand/role/Designer styles and synthetic API data at 1440px and 390px. Inspected desktop/mobile screenshots, long labels and approved history; no horizontal overflow. Pending, read-only, PO checklist, loading, error and empty states checked. Native disclosure opens/closes with Enter; Tab reaches Material link with visible 2px focus outline; Enter preserves the exact target hash. Required-note deferral and checklist validation still work; synthetic deferral preserves version/source/idempotency command fields. Approved read-only state has no mutation buttons.
- Axe reported **zero violations within the Design requirements region** at both desktop/mobile widths. This is scoped component evidence, not a whole-application accessibility certification. Primary action computes to olive `rgb(61, 74, 50)` with cream text `rgb(246, 244, 236)` and a 46.5px target height.
- Screenshots/harness/logs moved to `/tmp/lisno-design-requirements-ui-qa/`; desktop preview is `browser/desktop.png`, mobile preview is `browser/mobile.png`. Initial harness-only axe import error was corrected before validation; expected synthetic 503 was used for the error state. No product runtime error observed in final interactions.
- Isolated preview on port 4188 and its browser session stopped. User backend untouched. No dependencies, lockfiles, migrations, live-data writes, commits, pushes or deployment. Full backend/repository suites and lint not run: out of scope for this bounded presentation change, and no lint script exists.
