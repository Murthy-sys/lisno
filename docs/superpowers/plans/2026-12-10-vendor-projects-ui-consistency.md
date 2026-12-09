# Vendor All Projects UI consistency task plan

Status: Specification and task plan approved on 10 December 2026; Mode A selected. Implementation, integrity review and final frontend/browser verification complete. Not deployed.

Source of truth: [Approved specification](../specs/2026-12-10-vendor-projects-ui-consistency-design.md).

## Scope and ownership

Only vendor All Projects and vendor project-detail presentation changes. My work is the styling reference. Preserve current routes, API calls, authorization, query keys, counts, filters, work actions and draft handling. No backend, native, global CSS, Payments or other-role changes.

Application write boundary:

- `frontend/src/features/vendor/VendorProjectsPage.tsx`
- `frontend/src/features/vendor/VendorProjectDetailPage.tsx`
- `frontend/src/features/vendor/vendorProjects.css`
- `frontend/src/features/vendor/VendorProjectsPage.test.tsx`
- `frontend/src/features/vendor/VendorProjectDetailPage.test.tsx`

Read-only references: `ExecutionWorkspace.tsx`, `vendorWork.css`, `VendorExecutionIcon.tsx` and existing vendor UI primitives. Reuse their existing exports/classes without changing their sources. No dependencies required.

## 1. Capture baseline and map styles

Owner: primary. Required before writers start.

- Capture current dirty paths, per-target diffs and copies of untracked target files. These screens already contain approved work; preserve it incrementally.
- Compare My work's heading, disclosure, count badge, body, filters, buttons, table and footer with both project screens.
- Determine which existing vendor classes can be reused without global changes. Keep project-specific layout rules in vendorProjects.css.
- Preserve existing accessible labels used by navigation, tests and work actions. Ensure decorative icons remain hidden from assistive technology.

Acceptance: explicit five-file application boundary and captured baseline; no changes to data or workflows.

## 2. Align both project screens with My work

Depends on step1.

In Mode A, use two non-overlapping slices:

- **Markup/interaction owner:** both TSX screens and their two test files.
- **Style owner:** vendorProjects.css only.

Primary coordinates the class contract before concurrent edits. Both owners preserve each other's changes and do not edit reference files. In Mode B, implement the same tasks inline.

Markup tasks:

- Apply My work's page-heading structure: existing decorative icon, actual title/project identity and compact teal Refresh control.
- Wrap the list in an initially expanded native disclosure with a tinted section header, chevron/icon and existing server-provided project count. Use a distinct section title such as Project List rather than duplicating the page heading.
- Wrap project work in the corresponding disclosure, titled Your work, retaining its existing scoped counts and assignment table.
- Keep filters, tables, pagination and state messages inside the section body. Keep any open work dialog outside the collapsing body so it retains its existing state and close protections.
- Keep disclosure contents mounted; collapsing/reopening must not reset filters, pagination or drafts. Do not change query lifecycle or add redundant fetches.
- Retain current actions, links and labels. Do not add summary cards or derive totals from one page.
- Render loading/unavailable count states correctly; do not display zero when the count is unknown or access is denied.

Style tasks:

- Match reference section surfaces, borders, header treatment, body padding, table headings/dividers and pagination alignment.
- Match search-icon/input treatment, label hierarchy, select dimensions and primary/secondary buttons while retaining existing filter choices.
- Keep page headings at most24px, section headings18px, body/controls12–14px and practical keyboard/touch targets. No wide-screen font enlargement.
- Wrap filters and header actions at narrow widths. Preserve horizontal table access and avoid page overflow.
- Scope overrides beneath vendor project classes. Do not modify vendorWork.css, shared primitives or global rules.

Acceptance: specification requirements1–10; the two project views share My work's styling while preserving their own data and behavior.

## 3. Integrate and review

Owner: primary. Depends on both writers stopping.

- Compare the integrated markup/CSS with My work and inspect loading, empty, denied and error rendering.
- Review the incremental diff against baseline. Verify only the five allowed application files changed.
- Confirm authorization gates, query keys/functions, filter/pagination handlers and mutation/draft guards remain semantically unchanged.
- Confirm section toggling is keyboard accessible and does not alter work-dialog state.
- In Mode A, perform a proportional read-only integrity review after integration. In Mode B, primary performs equivalent review inline. Resolve confirmed issues before final verification.

Acceptance: no behavior, scope or preservation regressions.

## 4. Verify and report

Owner: final verification after all writers stop; primary owns visual acceptance.

From frontend:

```text
npm test -- src/features/vendor/VendorProjectsPage.test.tsx src/features/vendor/VendorProjectDetailPage.test.tsx src/features/vendor/VendorWorkPage.test.tsx src/features/vendor/VendorPaymentChecks.test.tsx src/features/execution/ExecutionWorkspace.test.tsx
npm run typecheck
npm run build
```

Rendered coverage:

- Expanded initial sections, keyboard collapse/reopen and retained search/filter state.
- Existing pagination, project navigation, vendor-only detail guards and work-panel behavior.
- Unknown count versus zero, loading, empty, denied and refresh failure.

Browser verification with synthetic data and actual components:

- Inspect screenshots at 390, 768, 1440 and 2792px, comparing header/section/filter/table/footer treatment with My work.
- Verify compact typography, long titles, control fit, keyboard focus and no page overflow.
- Exercise section toggling, search/filter, project View Details, work-panel opening and back navigation.
- Do not submit real work updates, uploads or payment actions.

Finish `git diff --check`, `git status --short` and baseline preservation checks. Remove only task-created QA artifacts and stop task browser/server. Record exact commands/results, build warnings and unrun checks. No lint claim: the repository has no lint script. Backend/native tests are unnecessary because their sources/contracts are unchanged.

## Sequence and approval boundary

Sequence: baseline/style mapping → parallel markup and scoped CSS → integration/review → final verification. Primary owns shared decisions and documentation; only one parent phase is active at a time.

No open business decisions or migration requirements. Rollback restores only this task's incremental vendor presentation edits. No commit, push, deployment, production mutation or configuration change is authorized.

After this plan is approved, ask the required execution-mode question once. Implementation begins only after that selection.

## Implementation and verification evidence

Aligned both vendor project screens with My work using its existing heading/icon, teal refresh control, tinted native disclosure header, count badge, search/select styling, bordered table and footer. Project data and interactions remain unchanged. The work dialog remains outside the collapsible section. All application edits are confined to the five approved vendor files.

Integrity review found no behavior or scope regressions. Browser QA identified narrow detail-grid overflow; a vendor-scoped `min-width: 0` rule on section-body children fixed it. The final production build includes that correction.

Verification:

- The five-file frontend test command in step 4 passed 87 tests. Coverage includes collapse/reopen retaining filters, unknown versus zero counts, open-dialog placement and existing project/My work/Payments behavior.
- `npm run typecheck` and `npm run build` passed. Vite retained the existing large-chunk warning (main bundle approximately 4,334.26kB); bundle optimization is outside this presentation scope.
- Actual browser screenshots were inspected at 390, 768, 1440 and 2792px for both screens. Final layouts have no page overflow; narrow tables scroll within their sections. Page headings remain 24px and section headings match My work's 18px desktop/15px narrow treatment.
- Native Enter and Space toggling passed in the browser, retaining search/filter state on both screens. Unit tests use click activation because jsdom does not emulate the native summary keyboard default; no custom product keyboard workaround was added.
- Project/work navigation and the project-scoped work-detail request were verified using synthetic data. No work submission, upload or payment mutation was performed.
- `git diff --check` passed. Baseline comparison found no unexpected application changes outside the five approved files.

Frontend logs: `/tmp/lisno-project-style-final-{tests,typecheck,build}.log`. Ignored build output: `frontend/dist/`. Backend/native and full repository suites were not run because application changes are confined to vendor presentation. No lint script exists. No backend/API, role permissions, database, configuration, dependency, deployment, commit or push changes were made.

Final browser navigation, pagination, search, active filter, empty states and back navigation passed with no application console errors. Task fixtures/screenshots/logs were removed; browser/server stopped. Browser evidence: `/tmp/lisno-project-style-visual-qa.txt`.
