# Finance Home / All Projects: implementation plan

Status: specification and task plan approved; Mode A implementation and integrated verification complete.

Source: [approved specification](../specs/2026-12-11-finance-home-all-projects-design.md).

## 1. Settle authoritative eligibility and list contract
Owner: primary. Capture dirty paths and affected diffs before writers. Trace project-finance list service/routes, DesignPlanSignoff and the canonical design-signoff reader, existing finance list filters and projectBudgetNavigation. Current DesignSignoffView differentiates signed_off, stale and source_issue; do not treat any historical signature as current approval.

Settle an explicit backend filter/projection for completed current Designer signoff, including eligible projects whose finance source is unavailable. Existing Finance list starts from approved finance candidates, so prove it covers the full eligible set before extending it; otherwise use a bounded authorized list projection. Reuse canonical signoff state, stable project IDs and source freshness rules. Define nullable finance data where needed, server counts, pagination and search. Preserve existing Home queries/defaults and shared role behavior.

Deliverable: exact route/query/type contract and affected file ownership. Any material conflict with approved scope returns to the specification gate, not an invented fallback.

## 2. Backend eligible projects projection and tests
Depends on task 1. Backend slice owns relevant project-finance service/domain/contracts/routes/OpenAPI plus focused tests, explicitly assigned after tracing. Implement server-side eligibility before counting/pagination. Preserve backend authorization and operation inventory. No migrations or signoff mutations.

Regression matrix: completed current Designer signoff included; pre-signoff, client-only and stale signoff excluded according to canonical rules; later completed project included; missing finance bucket explicitly represented; two unequal projects/clients remain isolated; search/status/pagination counts reflect eligible set; Home default unchanged. Keep money values sourced from existing finance projection, never request-page aggregates.

Acceptance: spec eligibility, complete list/counts, unavailable-data and authorization criteria.

## 3. Finance subtabs, table and return navigation
Depends on settled task 1 contract; frontend slice can work beside backend after contract agreement. Own FinanceOverviewPage/SuperAdminProjectBudgets integration, new All Projects component if appropriate, projectFinanceApi/types, projectBudgetNavigation and focused tests; avoid overlap with primary-owned shared contracts.

Add Home/All Projects with validated URL state. Existing /finance opens Home and retains current content. Render All Projects as compact Lisno dark-green table with public project ID/name, authorized client/status, available budget/used/remaining and explicit Open details. Preserve server pagination/search and empty/error/loading states. Different tab/filter combinations use distinct query keys.

Extend return URL allowlist for the chosen tab value only; detail links and Back preserve subtab, filters and page, including direct refresh/browser navigation. Do not duplicate the current project detail page. Keep Finance Head and Procurement navigation unchanged. Missing amounts render unavailable rather than zero.

Acceptance: spec navigation, table/theme and project-specific detail criteria.

## 4. Integrate and inspect
Owner: primary after writers. Reconcile contracts and actual query semantics. Check Home state is unchanged, tab switches do not mix cached projects, returnTo cannot escape Finance, and missing data is not mistaken for empty eligibility. Preserve prior Finance redesign/payment work. Add a targeted compatibility check for old /finance and detail URLs.

Mode A: independent integrity reviewer after writers. Mode B: equivalent inline review. Resolve concrete defects before final verification.

## 5. Final verification and visual QA
Mode A verification runner after review; otherwise primary. Start focused, expanding only for changed shared behavior:

```sh
cd backend
npm test -- tests/project-finance.test.ts tests/project-finance-routes.test.ts tests/project-finance-mongo.replica-set.test.ts
npm run typecheck
npm run build
```

Add the new eligibility-focused suite if extracted and canonical signoff regressions if that shared reader changes. Use isolated replica-set databases, never application writes.

```sh
cd frontend
npm test -- src/features/finance/SuperAdminProjectBudgets.test.tsx src/features/finance/projectBudgetNavigation.test.ts src/features/finance/FinancePages.test.tsx
npm run typecheck
npm run build
```

Include new All Projects/tab tests and API tests when changed. Render actual components with synthetic unequal projects at desktop/tablet/mobile; exercise Home/All Projects, direct links, search/pagination, project open/back, keyboard focus, empty/error/unavailable values and contained table scrolling. No live payment/publication actions. Run git diff --check and git status --short. No lint script exists.

Report exact results, affected files, visual evidence and unrun checks. No deployment, migration, seed, commit or live workflow mutation.

## Ownership and parallelism
Keep one parent task in progress. Mode A may delegate independent read-only source and navigation audits after selection, then parallel backend/frontend slices after contract settles. Assign dirty targets only after inspecting existing changes. Shared contracts have one owner; review and final verification follow writers sequentially. Mode B remains inline. Rollback only this task's edits against captured baseline.

## Execution contract

- Baseline `/tmp/lisno-finance-tabs-baseline/`; prior Finance redesign preserved.
- Dedicated Super Admin GET /finance/execution-projects keeps Home response unchanged. Search/projectStatus/limit/offset; server canonical signed_off eligibility before pagination. Row has stable project identity/public number/client/status/designerSignedOffAt and nullable finance approvedSubtotalPaise/budgetUsedPaise/remainingUsablePaise. No fakezero for missing financial source.
- Frontend URL tab=projects; default Home. Distinct query cache and safe returnTo tab allowlist.
- Backend owns service/route/contract/registry/OpenAPI/tests; frontend owns tabs/table/API/navigation/tests; separate QA owns temporary fixture browser harness only.

## Final results

- Implemented dedicated Super Admin execution-project list using canonical current Designer signed_off state before search/count/pagination; nullable financial data sourced from existing snapshot projection. Registry/OpenAPI/route fixture aligned for new endpoint.
- Added Home/All Projects wrapper and compact table, tab=projects URL, safe return links and cache invalidation compatibility. Existing Home/detail and other roles preserved.
- Parent performed integrated read-only source/authorization/navigation review because agent runtime refused additional reviewer/verification threads (thread limit reached). No confirmed defects.
- Final backend command from plan: 53 tests/3 suites passed. Frontend final command included FinanceAllProjects, SuperAdminProjectBudgets, projectBudgetNavigation, projectFinanceApi and FinancePages: 55 tests/5 suites passed. Both workspace typechecks/builds passed, git diff check passed. Total108 focused tests. Frontend existing large-chunk advisory remains.
- Broader route-operation-registry suite has4 pre-existing failures (43 pass): baseline reproduced in isolated HEAD archive `/tmp/lisno-finance-registry-baseline`; baseline725vs716/current726vs717 operations, workflow48vs39, permissions286vs284. Logs `/tmp/finance-all-registry-baseline.log` and `/tmp/finance-all-route-registry.log`. No new registry failures introduced.
- Browser QA51 assertions passed at1440/768/390: actual overview/detail with synthetic23-project data, Home retention, tabs, search/filter/pagination, direct refresh, detail/back, missing data, keyboard/error/empty states. No page errors or page overflow. Parent inspected desktop screenshot. Artifacts `/tmp/lisno-finance-tabs-qa/`; QA-only processes stopped.
- Changed backend: new finance-execution-projects contract, project-finance service/routes, route registry/OpenAPI and finance route/replica fixtures/tests. Frontend: new SuperAdminFinance/FinanceAllProjects components/style/test; FinanceOverviewPage, API, navigation and related tests. Earlier Finance redesign preserved.
- Final logs `/tmp/finance-tabs-final-*.log`. Full repository/OCR suites, production-scale list performance and live project eligibility were not tested. No lint script. No application DB writes, migration, seed, install, deployment or commit. Ignored build/incremental artifacts generated.

## Reverted at user request

Home / All Projects implementation reverted to the captured pre-request baseline. Earlier Finance reference redesign and payment behavior preserved. No database changes had been made.
