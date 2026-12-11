# Execution workspace density task plan

Specification: [Approved execution workspace design](../specs/2026-12-10-execution-workspace-density-design.md).

Status: specification and task plan approved; user selected Mode A. Implementation, integrity review and scoped final verification complete; unrun checks are explicitly recorded below.

Execution record:
- Immutable pre-edit source: `/tmp/lisno-execution-density/before/src`; this includes the previous compact-workspace changes and is the baseline for this pass.
- `execution_layout` owns vendorWork.css and, only if needed, VendorExecutionSummary.tsx/VendorAssignmentList.tsx.
- `vendor_projects` owns vendorProjects.css and, only if needed, its two page components.
- `execution_qa` owns temporary actual-component browser harness and visual evidence only.
- Primary owns integration, documents, baseline tests and any required ExecutionWorkspace.tsx change. No such component change is currently needed.

## Scope and ownership
Implement the approved compact hierarchy on the real Execution & Work Summary screen and reconcile its shared vendor project list/detail consumers. Preserve the earlier compact-workspace changes, all execution behavior, data, permissions and printed order content. No dependencies, migrations, deployment, commits or external mutations.

Initial dirty product paths are AppShell.tsx, common-shell.css, admin-project-grid.css, knowledge-configuration-ui.css, knowledge-overview-table.css, index.css and the new workspace-density.css from the preceding task. Existing specification/plan documents are also untracked. Preserve them; vendor/execution targets are currently clean. Recheck status and per-target diffs before writing.

Primary owns the shared density contract, cascade decisions, integration, and this plan. Only one parent task is in progress at a time. In Mode B all work remains inline. In Mode A, ownership is divided as described below; never assign the same file to concurrent writers.

## Tasks in dependency order

### 1. Capture the actual execution-screen baseline
Owner: primary, or a dedicated QA agent in Mode A. No product edits.

- Inspect `ExecutionWorkspace.tsx`, `VendorExecutionSummary.tsx`, `VendorAssignmentList.tsx`, `vendorWork.css`, `vendorProjects.css`, and related project pages. Trace the final desktop/mobile cascade, control sizing, pagination margins, and print consumers.
- Render the actual `VendorExecutionWorkspace` with mocked API/auth boundaries and existing providers. Reuse current fixtures where appropriate; do not reconstruct the screen with generic placeholder markup. Exercise the real summary and assignment components.
- Prepare synthetic four-record data matching the screenshot's text lengths and status variety, plus a populated dataset of at least 12 records. Include long names, deadline explanations, different actions, and missing dates. Do not copy private screenshot identifiers.
- Preserve a baseline source snapshot before edits and run relevant focused tests to establish current failures independently of this change.
- Capture screenshot-sized 1691×805, 1366×768 and 1440×900 baselines. Measure table-header offset from workspace content top, four-record content height, complete visible records, typography, controls, and rows. Record 390px/768px responsive baselines.
- Inspect actual vendor project list/detail screens for shared-style dependencies.

Acceptance: AC1; reproducible baseline for AC2–AC5. Resolve harness issues before product changes or preserve an immutable source snapshot that supports reliable baseline measurement.

### 2. Implement the compact execution layout
Depends on task 1 and the settled cascade contract.

Owner: one execution-layout writer. Owned paths: `frontend/src/features/vendor/vendorWork.css`, `VendorExecutionSummary.tsx`, and `VendorAssignmentList.tsx`. The primary owns any necessary edit to `frontend/src/features/execution/ExecutionWorkspace.tsx` and coordinates it sequentially.

- Consolidate competing reference rules, using screen-scoped styles rather than another broad override layer.
- Set page heading 18px, section heading 14px, body/table text 12–13px, metadata/labels 12px and summary values 18px. Use approximately 1.35–1.45 content line height and preserve existing font families.
- Replace oversized metric-card treatments with a 44–52px desktop summary strip using the existing definition-list semantics. Retain loading/unavailable states, label/count relationships and meaningful status distinctions. Adapt to a compact two-column mobile presentation.
- Reduce header/icon containers, nested padding and section gaps. Keep Refresh and disclosure visible and operable.
- Align search and filters in one desktop row; use 30–32px desktop controls, 8–12px gaps, and sensible responsive wrapping.
- Use intrinsic table rows with 6–8px vertical cell padding and 10–12px horizontal padding. Keep all work identity, status and deadline information visible.
- Make action buttons fit their labels; allow wrapping without filling excessive column width. Preserve all accessible names and behavior.
- Replace negative-margin pagination coupling with a stable compact layout; preserve pagination states and ordering.
- Preserve 44px coarse-pointer/mobile interactive targets and 16px input text. Keep print content unaffected.

Acceptance: AC2–AC4; no altered statuses, totals, action semantics or permissions. Verify computed dimensions on the actual execution composition before declaring this slice complete.

### 3. Reconcile related vendor project screens
Depends on the shared reference sizes from task 2 being established.

Owner: vendor-project writer. Owned paths: `frontend/src/features/vendor/vendorProjects.css`, and only if necessary `VendorProjectsPage.tsx`/`VendorProjectDetailPage.tsx`. Do not edit vendorWork.css concurrently.

- Inspect effective heading/filter/table sizing after task 2. Remove local conflicts with the approved hierarchy while retaining project-specific layouts.
- Check project list and project detail with long names, different work counts, populated and empty lists, and open work detail.
- Confirm desktop labels/actions fit, touch controls remain accessible, and shared pagination/section changes do not overlap content.

Acceptance: AC3–AC5 for the shared consumers. In Mode A, this slice can run in parallel with the remaining execution-specific work only after the shared CSS contract is communicated and files remain disjoint. Otherwise execute sequentially. Baseline/QA preparation may run independently on temporary artifacts; final measurements must wait for all writers.

### 4. Review and verify the integrated user experience
Depends on tasks 2–3 finishing.

Owner: primary; in Mode A use `integrity_reviewer` after writers finish, then integrate confirmed fixes before final verification.

- Compare identical baseline/after datasets at all desktop widths. Target table start within 220px and four-record height approximately 560px at 1691×805; demonstrate at least 25% more complete rows in the populated fixture at both 1366×768 and 1440×900. Investigate any missed target without clipping content to force a pass.
- Inspect screenshots as images, including typography hierarchy, alignment, wrapping, icons, status explanations and action sizing. Confirm actual computed values, not just CSS declarations.
- Test 390px mobile, 768px coarse-pointer tablet, long labels and 200% native browser zoom where available. Clearly label any zoom-equivalent substitute. Allow intentional table scrolling, never page-level overflow.
- Exercise search/status/attention/sort filters, section disclosure, Refresh, pagination, row actions and work-detail close/focus restoration. Check loading, unavailable/error and empty results. Use mocked local requests only.
- Review print-media output for issued-order content and verify no execution/business logic or authorization changes.

Acceptance: AC1–AC5 with exact coverage and remaining limits recorded. Fix confirmed regressions and repeat affected checks.

### 5. Final checks and handoff
Depends on integrated review and fixes.

Owner: primary in Mode B; `verification_runner` in Mode A after review and writers finish.

- Run `cd frontend && npm test -- src/features/vendor/VendorWorkPage.test.tsx src/features/vendor/VendorExecutionSummary.test.tsx src/features/vendor/VendorAssignmentList.test.tsx src/features/vendor/VendorProjectsPage.test.tsx src/features/vendor/VendorProjectDetailPage.test.tsx src/features/vendor/VendorApprovedOrder.test.tsx src/features/execution/ExecutionWorkspace.test.tsx src/features/execution/ExecutionDetailPanel.vendor-project.test.tsx`.
- Add focused tests only for materially changed markup/behavior or accessibility invariants. Use rendered measurements for CSS density rather than implementation-mirroring source assertions.
- Run `cd frontend && npm run typecheck` and `cd frontend && npm run build`. Expand testing if shared behavior changes or unexplained failures warrant it. The previous whole-suite failure baseline is background evidence, not proof that new failures are unrelated.
- Run `git diff --check` and `git status --short`; no lint script exists.
- Report actual before/after measurements, changed paths, exact checks/results, remaining failures and unverified states. Link temporary browser evidence and retain no runtime artifacts in tracked source. Stop QA services.
- Do not claim exhaustive completion if the actual execution screen or required interactions were not rendered and checked. No publish/deploy/commit action is authorized.

## Approval boundary
After this task plan is approved, ask the repository's exact execution-mode question. Begin product edits only after the user selects A or B for this pass.

## Implementation and measured outcome

Only two product files changed in this pass: `frontend/src/features/vendor/vendorWork.css` and `frontend/src/features/vendor/vendorProjects.css`. All earlier dirty work is preserved. No React component, API, permission, workflow or data changes; no dependencies added.

The vendor reference styles now have one compact screen contract and retain the original reference cascade under print media. Heading/body hierarchy, metric strip, filters, row padding, label-sized actions and footer spacing were reconciled. Existing note clamping is removed within the execution screen so density does not conceal explanations. Mobile/coarse controls stay 44px and inputs 16px. The reduced metric text required a small In Progress color correction to maintain contrast (5.00:1); all checked metric/status/text pairs pass the applicable 4.5:1 threshold.

Actual `VendorExecutionWorkspace`, `VendorProjectsPage` and `VendorProjectDetailPage` were rendered with synthetic API responses and mocked auth/live boundaries. Poppins loaded. No screenshot identifiers or customer data were reused.

| Measurement | Before | After |
| --- | --- | --- |
| Table start from workspace top, 1691×805 |339.6px|215.8px|
| Four-record workspace height |805.6px|561.3px|
| Complete rows, 1366×768 with 16 records |4|7|
| Complete rows, 1440×900 with 16 records |5|9|
| Page heading |24px|18px|
| Description/table text |14px|12px|
| Desktop filters |46px|32px|
| Summary strip |82.2px|48px|
| Desktop action |42px|32px|

The four-record target was approximately 560px; 561.3px retains full explanations and long names. Desktop populated views exceed the required 25% increase. At 390px the visible-record count improved from 0 to 3, with intentional horizontal table scrolling and no page overflow. Related project list/detail were checked at 1366px and 390px; coarse-pointer 768px controls measured44px with 16px input text.

Rendered interactions passed: search/empty results, status and attention filters, sort requests, Refresh, disclosure, next/previous pagination, actual work-detail content loading, Escape close and focus restoration. Empty/error/loading states were rendered. Print computed heading/table/row/filter values match baseline. No JavaScript page errors were reported. Zoom-equivalent 683×384 reflow was checked without page overflow; native browser 200% zoom and full printed-order pagination were not exercised.

Review: `integrity_reviewer` found and verified the contrast fix; no unresolved product defects. Baseline focused 8 files / 95 tests passed; integrated focused 8 files / 95 tests passed. Final build and mobile state evidence are recorded below.

Evidence: `/tmp/lisno-execution-density/` contains immutable baseline source, harness, browser scripts, before/after screenshots, `before-results.json`, `after-results.json` and command logs. Product screenshot: `after-execution-1691.png`. Build artifacts remain ignored. A temporary duplicate symlink created during harness setup was removed after its exact target was verified; repository status contains only intended changes.

### Final mobile-state refinement
Actual mobile error/loading screenshots exposed a label/value collision in the compact summary and the shared PageState's inherited 50vh minimum height. Within screen-scoped vendor styles only, loading/unavailable metric labels and values now stack below 900px; vendor-body states use intrinsic compact height, smaller empty-state padding and a bounded loader minimum. Normal populated-list measurements above are unchanged. The integrity reviewer cleared both refinements.

All six combinations of 390px/768px and empty/error/loading were rechecked, including label/value text rectangles: no overlap, metric overflow or page overflow. Inputs remain 44px. The actual work detail rendered before closing; focus returned to its row action. The browser harness and servers were stopped.

Verification record:
- The full eight-file focused command in task 5 passed 95 tests on both baseline and integrated worktree.
- `cd frontend && npm run typecheck && npm run build` passed before the final state-only correction. Build retained the existing large-chunk warning.
- After that correction, `cd frontend && npm test -- src/features/vendor/VendorExecutionSummary.test.tsx src/features/vendor/VendorWorkPage.test.tsx` passed 26 tests.
- Final `npm run build` (including TypeScript) passed after the state correction: 3,553 modules transformed, 12.39s Vite build, existing large-chunk warning only.
- `git diff --check` passes. No lint script exists. Full application suite, backend and OCR checks were not repeated for two scoped stylesheets with focused coverage; this pass does not claim to resolve prior unrelated suite failures.
- Browser evidence and limitations: `/tmp/lisno-execution-density/qa-report.md`. Native browser zoom and full issued-order pagination are the remaining unrun checks; print computed styles and zoom-equivalent reflow passed. No migration, external mutation, commit or deployment occurred.
