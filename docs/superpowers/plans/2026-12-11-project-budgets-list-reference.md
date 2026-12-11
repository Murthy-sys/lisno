# Project Budgets list reference: task plan

Status: specification and task plan approved; Mode A implementation and integrated verification complete.

Source: [approved specification](../specs/2026-12-11-project-budgets-list-reference-design.md).

## 1. Capture baseline and settle list contract
Owner: primary. Capture dirty paths, relevant diffs and untracked Finance reference components; preserve prior detail restoration. Inspect actual `/finance` under Super Admin shell and capture desktop/mobile baseline with synthetic data where live access is unavailable.

Confirmed: API accepts limit 1–100 and offset, frontend defaults to ten; project/client sorting is not currently exposed. Set optional `sortBy=project|client` and `sortDirection=asc|desc` with existing default order when omitted. Sort the complete authorized filtered result before pagination, using stable project ID tie-breaks; define missing client labels consistently. Preserve portfolio summaries and observedAt semantics. Confirm both memory and Mongo service paths before edits. Frontend page-size choices 10/25/50/100 use existing validated limits. Reset offset on size/sort/filter changes.

Acceptance: truthful data and functional controls; exact public contract shared before parallel writers.

## 2. Implement bounded sorting support
Owner: backend slice, depends on task 1. Own project-finance route query schema, service query type/list ordering, relevant OpenAPI query documentation and focused tests. Do not change budget arithmetic, source selection, permissions or writes. Preserve default ordering for callers that omit sort options. Verify global sorting with more rows than one page, duplicate names, missing clients and stable IDs; summaries remain identical across sorts/pages. Keep memory/Mongo implementations aligned.

Acceptance: specification sorting and pagination correctness; no page-local sorting masquerading as global sorting.

## 3. Recompose list UI and scoped theme
Owner: frontend slice, depends on settled contract; may run beside task 2. Own SuperAdminProjectBudgets.tsx/.css, projectFinanceApi.ts filter/query shape, projectBudgetNavigation.ts URL preservation and focused tests. No edits to individual Project Budget detail components.

Implement image 1 composition: icon/title/subtitle and aligned filter group; five compact separated cards; reconciliation notice below cards; slim context/as-of strip; compact search/filter/export toolbar; themed table header and alternating compact rows; stage/utilization badges; one-line outlined View Details; numbered footer pagination and page-size selector. Reuse existing/native SVG icon approach, no new dependency. Use Lisno tokens and scoped shell-safe CSS rather than global overrides.

Preserve financial caveats in accessible compact disclosures, truthful unavailable values and missing-data notices. Keep search form keyboard submit with an integrated accessible icon submit control. Project/client header sort buttons expose aria-sort on headers and preserve filters in URL/query keys. Pagination uses actual server counts/limits and accurate range labels; disable stale/in-flight navigation. Preserve current-page export scope and project detail return URL. Retain initial payment confirmations below the list. Do not add a meaningless overflow menu.

Acceptance: screenshot visual hierarchy, functional controls, unchanged financial and authorization semantics.

## 4. Rendered visual and interaction QA
Owner: primary or dedicated frontend QA slice after integration, with no overlapping product edits. Inspect at screenshot-like wide width, 1366px, tablet and 390px inside actual Super Admin shell styling. Compare screenshots as images. Verify five-card layout, card density, notice/context order, filters, table badges/actions and footer. Ensure long project/client names and large amounts remain readable; only table container scrolls when needed.

Exercise keyboard search, date validation/apply, all filters, more filters, ascending/descending global sorting, page size/number navigation, export enablement and details/back links. Include two unequal projects, unavailable portfolio usage with valid rows, over-budget, empty/loading/error/stale states and focus visibility. No real mutations/publications. Keep artifacts temporary and stop QA-only servers.

## 5. Review and final verification
Depends on finished writers. Mode A uses independent integrity review then verification runner; Mode B primary performs sequentially. Review backend sort scope/identity, preserved totals and frontend stale queries/export/page boundaries against baseline.

Frontend focused:

```sh
cd frontend
npm test -- src/features/finance/SuperAdminProjectBudgets.test.tsx src/features/finance/projectBudgetNavigation.test.ts src/features/finance/projectFinanceApi.test.ts src/features/finance/FinancePages.test.tsx
npm run typecheck
npm run build
```

Backend: run the existing project-finance route/service suites identified during task 1, including both memory and isolated Mongo coverage for changed list ordering; then `npm run typecheck` and `npm run build`. Add contract/OpenAPI checks if their inventory changes. No application database tests or data writes.

Run `git diff --check` and `git status --short`; no lint script exists. Report exact checks/results, actual screenshot comparison, unrun checks and remaining limitations. No commit, deployment, seed, migration or live finance change.

## Ownership and execution boundaries
One parent task in progress. Mode A permits parallel backend and frontend writers only after sort contract settles; primary owns shared decisions and integration. Mode B remains inline. No overlapping dirty targets without explicit ownership and baseline review. Review and final verification follow integration. Material scope changes require updating the affected approved document. Rollback affects only this task's edits.

## Execution record

- Dirty baseline captured `/tmp/lisno-budget-list-baseline/`; prior detail restoration preserved.
- Contract: optional sortBy project/client and sortDirection asc/desc, default asc when field chosen; omitted keeps existing ordering. Sort authorized filtered results before paging, stable project ID tie-breaks. Page sizes10/25/50/100.
- Backend owns route/service/OpenAPI/tests. Frontend owns list/style/query/navigation/tests. QA owns only temporary real-shell browser harness.

## Final outcome

- List redesigned with compact reference header/filter group, five separated cards, notice after cards, context strip, integrated search, themed alternating rows/stage and utilization badges, outlined Details, page sizes and numbered pages. Financial unavailable values preserved. No fake overflow menu; no portfolio utilization badge because no authoritative summary percentage exists.
- Backend optional global project/client ordering added before pagination; omitted sorting keeps existing order, missing clients last, project ID tie-break. Financial calculations and permissions unchanged.
- Frontend parser ownership included projectBudgetList.ts for sort/limit URL support. Main affected files: SuperAdminProjectBudgets.tsx/.css/tests, projectFinanceApi.ts/tests, projectBudgetNavigation.ts/tests, parser; backend project-finance route/service/OpenAPI/tests. Prior detail restoration preserved.
- Independent review found no defects. Final backend command `npm test -- tests/project-finance-routes.test.ts tests/project-finance.test.ts tests/project-finance-mongo.replica-set.test.ts --fileParallelism=false`: 54 passed. Frontend four-suite command above: 51 passed. Total105, zero failures. Both workspaces typecheck/build and diffcheck passed. Existing frontend bundle warning (4,404.78 kB main JS) remains. Logs `/tmp/budget-list-final-*.log`.
- Browser28 assertions passed at2240/1366/1024/390: no page overflow, table-contained scroll, global sort request/ARIA, sizes/pages, client/search/date filters, current-page export, return navigation, empty/error/unavailable. Desktop/mobile screenshots inspected by QA; primary inspected desktop and final unavailable wide image. Artifacts `/tmp/lisno-budget-list-qa/final-{2240,1366,1024,390}.png` and `final-unavailable-2240.png`. QA-only services stopped.
- Browser fixtures synthetic; live data not independently verified. Full repository/OCR suites not run. No lint script. No migrations, seeds, installs, deployment, commit or finance mutations. Ignored build and incremental artifacts generated.
