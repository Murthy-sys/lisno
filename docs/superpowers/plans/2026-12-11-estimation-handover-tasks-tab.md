# Estimation Handover Tasks tab implementation plan

Status: implemented and verified after task-plan approval and Mode A selection.

Source of truth: [approved specification](../specs/2026-12-11-estimation-handover-tasks-tab-design.md).

## Scope and ownership

Frontend-only change on `/estimator-sales`. Preserve existing task endpoint, pagination, actor/review-session query scope, checklist acknowledgements and backend permissions. No dependencies, backend changes, migrations, live handoff submissions or commits.

Primary owns integration, dashboard navigation, approval documents and final reconciliation. A bounded presentation writer may own `SalesHandoffTasks.tsx`, `sales-handoff-tasks.css` and `SalesHandoffTasks.test.tsx`. Primary owns `LeadDashboard.tsx`, its tests and any dashboard-specific styles. Shared `SalesDesignHandoff` behavior and `useUnsavedKnowledgeGuard` remain unchanged unless a demonstrated requirement cannot be met locally; settle any such dependency before assigning edits.

The worktree already contains completed low-quantity changes across backend, shared estimation and frontend estimate files, plus their documents/tests. They are outside this task. Capture a fresh status and per-target diff before implementation. Do not overwrite, stage, revert or reformat unrelated work.

## Dependency-ordered tasks

### 1. Confirm navigation and presentation contracts

Owner: primary. Dependencies: plan approval and execution-mode choice before implementation.

- Capture dirty-path baseline and target diffs; inspect current tab pattern, ContextPanel focus behavior and relevant test baselines.
- Use URL search parameter `tab=handover` for Handover Tasks, with Leads as the default. Preserve other parameters; invalid/unauthorized values display Leads safely.
- Match existing Sales role and `estimation.estimate.read` eligibility for both tab visibility and task rendering. Keep endpoint authorization authoritative.
- Reuse the current data-router blocker: it receives the dirty/busy boolean and blocks search-parameter navigation as well as path navigation. Do not set independent local tab state before navigation succeeds. This keeps the form mounted while a tab change is blocked.
- Agree scoped CSS hooks for compact rows/panel; avoid changing shared Designer presentation.

Acceptance: A1, A4–A7. Deliverable: settled local integration contract and baseline evidence.

### 2. Add dashboard tabs and preserve Leads behavior

Owner: primary/dashboard slice. Depends on task 1.

- Add accessible Leads and Handover Tasks tabs below the current header, using established tab keyboard/focus conventions and linked tabpanel IDs.
- Put existing revision approvals and lead content in Leads; render handoff tasks only under the eligible Handover Tasks tab.
- Keep lead search/stage state in the dashboard and preserve quick-review/initiation state and interactions.
- Drive selection from router location, including direct links, refresh and Back/Forward. Route tab changes through navigation so the existing handoff blocker protects unsaved and busy forms.
- Add dashboard tests for default/deep-linked tabs, query preservation, history, role boundaries, search/stage persistence and revision approvals placement.

Acceptance: A1, A5–A7.

### 3. Compact the handover list and local panel

Owner: presentation slice. Depends on task 1; can run alongside task 2 after contracts are agreed.

- Replace spacious task rows with compact Project, Client, Status and Action columns, preserving stable composite task identity.
- Remove raw UUID strings from visible list rows; retain necessary identifiers in the detailed workflow and API calls.
- Use existing theme tokens and Vendor density: approximately 13px body, 12px labels, 6px by 10px cells, 8px gaps and single-line 32px actions. Retain clear read-only and status presentation.
- Adapt narrow layouts to labeled rows without horizontal page overflow. Handle long names and statuses.
- Keep existing pagination, server total, query freshness, denial clearing, retry and mutation invalidation. Keep explicit empty/loading/error states.
- Compact only this handoff panel's local spacing and headings. Preserve checklist, save/acknowledge and busy/dirty behavior. Verify focus returns to the opening action when it remains available.
- Update focused component tests for compact content, exact task selection with duplicate names, pagination, read-only/denied states and preserved save/close behavior.

Acceptance: A2–A6.

### 4. Integrate and review navigation protection

Owner: primary, followed by integrity reviewer in Mode A or inline review in Mode B. Depends on tasks 2 and 3.

- Exercise the integrated dashboard with a data router, rather than relying only on isolated MemoryRouter tests.
- Verify dirty tab switching opens Leave handoff; Keep editing preserves values; Discard and leave completes navigation. Busy submissions must not be discarded or silently unmounted.
- Verify browser Back/Forward protection, denied refresh clearing, actor/review scope and acknowledgement invalidation.
- Inspect keyboard tab selection, panel focus restoration and shared Designer styling isolation. Resolve findings before final verification.

Acceptance: A4–A7, plus A1–A3 integration checks.

### 5. Verify integrated result and report

Owner: verification runner after writers/review fixes in Mode A; primary in Mode B. Depends on task 4.

Focused checks from `frontend/`:

```sh
npm test -- src/features/leads/LeadDashboard.test.tsx src/features/leads/LeadDashboard.pdf.test.tsx src/features/leads/SalesHandoffTasks.test.tsx
```

Locate and run existing `SalesDesignHandoff.test.tsx` and `useUnsavedKnowledgeGuard.test.tsx` as regression checks for shared behavior exercised by the change. Run `npm run typecheck` and `npm run build`, then repository `git diff --check` and `git status --short`. No lint claim: the repository has no lint script.

Render actual components with synthetic authorized task fixtures at desktop (1366px), tablet (768px) and mobile (390px). Inspect tab/list/open-panel layouts, long names, unwrapped actions, keyboard focus and page overflow. Exercise loading, empty, error, denied and read-only states. Do not submit real acknowledgements or expose client data in artifacts. Keep temporary QA files in ignored output or `/tmp` and report their paths.

Trace evidence to A1–A7. Distinguish pre-existing failures from regressions using focused baseline comparison; do not weaken unrelated tests. Final handoff reports changed files, exact check results, unrun checks and remaining limitations. No deployment or data mutation is included.

## Execution and rollback

Only one parent task is in progress at a time; tasks 2 and 3 are independent child slices under implementation. Mode A permits those slices in parallel with explicit non-overlapping ownership, followed by sequential integrity review and final verification. Mode B performs the same work inline. Do not spawn agents until the user selects Mode A.

Rollback, if needed, is limited to this task's frontend edits using the captured baseline. Preserve all unrelated working-tree changes. No persistence rollback is necessary.

## Execution record

- Baseline captured in `/tmp/lisno-handover-baseline/`: status and clean per-target diff before handover writers. Existing low-quantity changes preserved.
- Dashboard URL tabs and integrated tests implemented by primary; compact task list/panel and component tests implemented by `handover_list` on non-overlapping files.
- Initial focused runs: 23 dashboard tests and 8 handoff component tests passed. Removed two unsupported test option properties identified by typecheck before final verification.
- `handover_integrity` found no confirmed workflow/permission defects. Added focusable tabpanels for empty/loading states and increased task-surface CSS specificity to avoid shell shadow/glass overrides.
- Final automated verification ran after writers/review fixes: **6 files, 41 tests passed**, frontend typecheck/build and `git diff --check` passed. Build retains the existing advisory for chunks larger than 500 kB.
- Exact focused command from `frontend/`: `npm test -- src/features/leads/LeadDashboard.handover.test.tsx src/features/leads/LeadDashboard.test.tsx src/features/leads/LeadDashboard.pdf.test.tsx src/features/leads/SalesHandoffTasks.test.tsx src/features/workflow/SalesDesignHandoff.test.tsx src/features/ai-estimator-knowledge/useUnsavedKnowledgeGuard.test.tsx`. Then `npm run typecheck`, `npm run build`; hygiene from repository root. Logs: `/tmp/lisno-handover-final-{tests,typecheck,build}.log`, status `/tmp/lisno-handover-final-status.txt`.
- Browser QA: **62 assertions passed**, plus settled drawer bounds checks at 1366/768/390px. Actual components used synthetic fixtures, never live handoff submissions. Verified loading/empty/error/denied/read-only, stale refresh, route history/refresh, dirty/busy protection, focus restoration, long-name wrapping and no page/panel overflow. Computed list body 13px, headers 12px, action height 32px; panel body 13px and heading 16px. No surface shadow/backdrop effects.
- Primary visually inspected desktop/mobile list and settled mobile panel screenshots. Initial panel screenshots captured the opening transition and were replaced after settling; no source defect. Artifacts: `/tmp/lisno-handover-qa/list-{1366,768,390}.png`, `panel-{1366,768,390}.png`, matrix/interactions result files. QA server/browser stopped after checks; existing user server untouched.
- A1/A5/A6/A7 covered by dashboard integration tests and browser navigation/state checks; A2/A4 by task/shared-workflow/guard tests; A3 by rendered width matrix and screenshot inspection.
- Full frontend/backend suites were not run for this bounded frontend-only change. No lint script exists. No dependencies, migrations, real data changes, deployment, staging or commits. Ignored frontend build output remains in `frontend/dist`.
