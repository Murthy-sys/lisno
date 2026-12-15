# Material Configuration reference implementation plan

## Authority and source

The user approved the [design specification](../specs/2026-12-15-material-configuration-reference-design.md), this plan, and Mode A execution. Its acceptance criteria AC1–AC6 and supplied screenshot govern implementation.

## Execution status and settled contracts

- Task 1 complete. Initial audit confirmed existing Super Admin create/delete operations and reusable dialogs. Procurement lacks structural permissions. No atomic reorder or sub-basket upload contract exists, so those controls are omitted.
- Counts use existing pagination totals for visible hierarchy groups; no backend or shared-contract extension is needed. Code/Type/Technical Specification have no catalogue projection and will show explicit missing values without per-line detail requests.
- Create/delete wrappers must also refresh Procurement hierarchy/count caches; existing knowledge mutation helpers alone are insufficient. Delete eligibility comes from authoritative detail on demand.
- Tasks 2–3 complete: catalogue/table and opt-in toolbar implemented. Toolbar tests pass 19 cases; catalogue/helper tests pass 41 cases including the final review fix. Both role layouts inspected at 2408, 1440, 768 and 390px with no page overflow and zero axe violations after correcting inherited header text contrast. Mobile table keyboard scrolling and type-filter Escape/focus restoration passed.
- Task 4 complete. Integrity review's direct-line deletion recovery finding was fixed and re-reviewed with no remaining confirmed defects. A real-dialog regression verifies last-row removal, failed refresh, retry without repeated deletion and focus preservation. Independent verification reports 251 tests passed and one unchanged shared-card assertion failure; frontend typecheck/build and diff hygiene passed.
- Task 5 complete: evidence and limitations recorded below. No dependencies or production actions.

Initial dirty-path set: the untracked specification only. Its current heading includes a user-edited leading `A`; preserve the document rather than overwriting user edits. Capture status and target diffs again before implementation. No dependencies, migrations, commits, pushes or deployment are planned.

## 1. Settle catalogue data and action integration

Owner: primary agent. Dependencies: plan approval and execution-mode selection. Acceptance: AC2–AC5.

- Trace existing role capabilities, Main Line create/edit/delete/order flows, workbook scopes and saved technical fields. Record which screenshot actions can reuse established authorized operations. Omit unsupported controls as approved; do not create new permissions or write endpoints.
- Define the presentation contract: basket/sub-basket identity, authoritative counts, Main Line order/name, optional authoritative code/type/specification summary, and allowed actions. Missing values remain explicit. Use draft-first revision selection where summaries exist.
- Choose count retrieval using paginated totals for visible groups with bounded requests, or a minimal authorized read-summary extension if required. Do not fetch complete catalogues for counts or fan out detail reads for every row. Make unknown/error counts distinguishable from zero.
- Resolve ownership of any contract extension before writers start. Backend/shared-contract files belong to the primary agent; catalogue and toolbar writers consume the settled contract.
- Capture baseline page/workbook tests and reference screenshots with synthetic data. Record existing failures separately.

Deliverable: integration decisions recorded in this plan, including supported actions per role and exact summary/count source. If a needed operation would exceed the approved scope, stop that extension and report it rather than inventing a fallback.

## 2. Implement the reference presentation

Dependencies: task 1. Acceptance: AC1–AC5. This is the single active parent task while its independent slices run.

### Catalogue slice

Owner: frontend catalogue implementer in Mode A; primary agent in Mode B.

Exclusive paths: `frontend/src/features/procurement/ProcurementMaterialConfigurationPage.tsx`, its test, and new page-scoped catalogue components/styles/tests under the same directory. Do not edit workbook files or global shared basket styles.

- Replace card-based Main Lines with a semantic table. Match reference columns, row density, neutral number/code badges, olive icons and separators; do not fabricate data or inactive drag handles.
- Build page-scoped Main Basket and Sub Basket headers with reference colors, images, chevrons, counts and expanded/collapsed treatments.
- Retain stable keys, pagination, direct Main Lines, errors/retry, empty groups and existing single-open-Main-Basket behavior.
- Integrate supported actions using existing handlers and confirmation flows. Keep editor deep links, unsaved protection, saved state refresh, return focus and role restrictions.
- Add page-scoped responsive CSS: wrapping toolbar integration, long titles, table-only horizontal scroll and no page overflow. Keep accordion toggles separate from action buttons.
- Test both roles, unknown versus zero counts, multiple pages, long names, direct lines, missing fields, permission loss, editor navigation and action scope.

### Workbook toolbar slice

Owner: frontend workbook implementer in Mode A; primary agent in Mode B.

Exclusive paths: `MaterialWorkbookPanel.tsx`, `MaterialWorkbookTypeFilter.tsx`, `materialWorkbook.css` and their tests. Do not edit catalogue/page files or workbook parsing/business logic unless a directly necessary integration defect is identified and agreed with the primary agent.

- Add an explicit catalogue presentation option if needed so compact/editor usages remain unchanged.
- Match the reference toolbar order, outlined download/export controls, olive upload, accessible help icon, divider and compact type trigger.
- Preserve the existing category-aware multi-type workflow and selected-type limit. Clearly expose selected state; retain unfiltered template behavior without claiming unsupported contents.
- Preserve async feedback, permission-based visibility, help, workbook preview/apply, validation and export scope. Avoid a sub-basket upload control unless its scope is already supported end to end.
- Test keyboard opening/closing, focus restoration, selected types, clear/reset, busy/error states and unchanged editor presentation.

In Mode A these two slices may run in parallel after the integration contract is settled. Each writer must preserve others' edits and stay within their paths. In Mode B execute them sequentially. The primary agent owns cross-slice API decisions, backend/shared files if needed, planning documents and final integration.

## 3. Integrate and compare against the screenshot

Owner: primary agent. Dependencies: both slices complete. Acceptance: AC1–AC5.

- Confirm both role routes render the same shared visual hierarchy with the appropriate action set.
- Compare screenshots using synthetic fixtures with expanded and collapsed baskets, five visible Main Lines, longer titles, empty/missing values and additional pages. Sample fixture content must never enter production data.
- Validate wide desktop near the reference width, standard desktop 1440px, tablet 768px and mobile 390px. Inspect toolbar wrapping, typography, row alignment, header proportions, images, borders, contrast and scrolling.
- Exercise template download/type selection, export, upload preview/apply, editor entry/back and permitted structural actions where present. Verify errors and unsaved changes still behave correctly.
- Check unrelated Configuration basket screens and compact workbook/editor presentation for CSS leakage. Refine only the owned presentation until the approved reference is represented accurately.

## 4. Integrity review and final verification

Dependencies: task 3 and all writers finished. Acceptance: AC1–AC6.

Mode A: run a read-only `integrity_reviewer`, resolve confirmed findings, then run `verification_runner` on the integrated result. Mode B: primary agent performs equivalent sequential review and verification. Review checks backend-authoritative permissions, draft-first summaries, stable-ID joins, count correctness, pagination, scoped upload semantics and cache invalidation.

| Acceptance | Verification evidence |
| --- | --- |
| AC1 | Both routes and roles; screenshot comparison at all four widths. |
| AC2 | Accordion keyboard interaction; authoritative totals over multiple pages; empty, direct-line and long-name cases. |
| AC3 | Semantic table and missing-data states; edit/back, deep-link and focus tests. |
| AC4 | Per-role controls and API calls; workbook filtering/export/import/help regressions; no unauthorized requests or misleading action scope. |
| AC5 | Shared Configuration/editor regression checks; scoped CSS and unchanged finance/revision/permission contracts. |
| AC6 | Focused tests, rendered accessibility/visual checks, typecheck/build and hygiene; backend checks if read contracts changed. |

Start with:

```sh
cd frontend
npm test -- src/features/procurement/ProcurementMaterialConfigurationPage.test.tsx src/features/procurement/MaterialWorkbookPanel.test.tsx src/features/procurement/materialWorkbook.test.ts
npm run typecheck
npm run build
```

Include any new component/filter tests. Run relevant route/authorization tests when integration changes route visibility or permission-dependent presentation; do not broaden authorization itself. If backend read summaries change, run their focused contract/authorization tests plus backend `npm run typecheck` and `npm run build`; transactional tests are required only if an existing transactional path changes. No lint script exists.

Use browser tooling with synthetic data for visual checks; run axe and manual keyboard checks for nested accordions, icon names and scroll regions. Do not claim visual matching from JSDOM alone. Finish with `git diff --check`, final diff inspection and `git status --short`.

## 5. Handoff

Owner: primary agent. Dependencies: final verification.

Record exact checks/results, affected files, screenshot locations, differences from sample content caused by real data/permissions, and any remaining limitations. Report full suites or browser checks that were not run. Keep screenshots, logs and build outputs ignored; do not commit runtime artifacts. No migration or deployment is included. The same shared presentation is used in local and production builds without a new environment flag.

## Final evidence and handoff

### Changed areas

- Catalogue page and tests; new `MaterialCatalogueBasket.tsx`, `MaterialCatalogueStructureActions.tsx` and its tests, and page-scoped `materialCatalogue.css`.
- Workbook panel/filter and panel tests, with opt-in catalogue styling in `materialWorkbook.css`. Existing compact/editor presentation remains separate.
- No backend, shared schema, permission registry or dependency changes. No fake codes/classifications, reorder controls or sub-basket uploads. Existing authorized Super Admin creation/deletion and Procurement material editing are reused.

### Commands and results

From `frontend/`:

```sh
npm test -- src/features/procurement/ProcurementMaterialConfigurationPage.test.tsx src/features/procurement/MaterialCatalogueStructureActions.test.tsx src/features/procurement/MaterialWorkbookPanel.test.tsx src/features/procurement/materialWorkbook.test.ts src/features/ai-estimator-knowledge/KnowledgeMainLineDeletion.test.tsx src/features/ai-estimator-knowledge/CreateKnowledgeItemDialog.test.tsx src/features/ai-estimator-knowledge/KnowledgeBasketCard.test.tsx src/features/ai-estimator-knowledge/knowledgeRelatedItemCreation.test.ts
# 238 passed, 1 failed; exit 1
npm test -- src/features/ai-estimator-knowledge/KnowledgeBasketCard.test.tsx
# 10 passed, same 1 failed; exit 1
npm test -- src/app/router.test.tsx src/api/authorization-contract.test.ts -t 'procurement independently|Material Configuration route|scoped material specification'
# 13 passed, 150 intentionally filtered; exit 0
npm run typecheck
npm run build
# both exit 0
```

The unique passing test count is 251. The one failure is an untouched shared-card test expecting a separate “Sub-Basket” label that its unchanged component does not render; isolated execution reproduces it and neither file has a diff. It was not hidden or modified to pass. Root `git diff --check` and `git status --short` passed. Build retains the existing warning about chunks over 500 kB.

### Browser evidence

Both roles checked at 2408, 1440, 768 and 390px using synthetic catalogue data: no page-level horizontal overflow, zero axe violations, readable hierarchy and table-contained horizontal scroll. Desktop and mobile screenshots visually inspected. Procurement exposes material editing but no structural create/delete controls. Mobile ArrowRight scrolls the focused table; Enter opens the type filter and Escape restores trigger focus. Initial inherited dark text in the expanded header was corrected before final capture.

Final screenshots: `/tmp/lisno-material-reference-qa/{super_admin,procurement}-{2408,1440,768,390}-final.png`. Temporary browser/server stopped and temporary repository harness removed. Synthetic screenshot rows intentionally show missing metadata where the catalogue has no code/type/specification summary.

### Limits and artifacts

Full frontend suite, backend/OCR suites and deployed/production checks were not run; backend/OCR are unchanged. No real workbook or production configuration was mutated. The local build targets the local API; production requires its normal build environment. No commit, push, migration, seed or deployment was performed.

Logs: `/tmp/lisno-material-final-{tests,shared-card-baseline,routes,typecheck,build}.log`; earlier focused logs `/tmp/lisno-material-toolbar-*.log` and `/tmp/lisno-material-catalogue-*.log`. Ignored generated outputs: `frontend/dist`, TypeScript build cache and `.release` metadata. Browser screenshots are retained outside the repository for review.
