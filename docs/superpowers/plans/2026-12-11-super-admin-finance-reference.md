# Super Admin Finance reference redesign: task plan

Status: specification and task plan approved; Mode A implementation and integrated verification complete.

Source: [approved specification](../specs/2026-12-11-super-admin-finance-reference-design.md).

## 1. Map the route, data and visual composition
Owner: primary. Capture dirty paths and relevant diffs before writers; preserve all prior payment changes. Trace FinanceProjectPage, ProjectFinancePanel, ProjectBudgetOverview, BudgetLiquidStage/Scene, workflow controls, document/publication flows and SignoffPaymentHistory. Identify exact Super Admin project-budget route and scope presentation to it. Current budget navigation contains Overview, Transactions, Cost Breakdown and Overheads; map Workflow and Documents to real existing content/actions.

Produce a section/data/action mapping and desktop/mobile layout contract. Keep backend finance projection and permission checks authoritative. Inspect existing project/interior assets; use interior imagery only as decoration and real project imagery only when supplied by project data. No fake owner/status/count. Resolve any missing nonessential reference content using documented empty/unavailable state. Material new API needs require updating the spec before implementation.

Acceptance: spec scope, financial invariants and authentic content requirements.

## 2. Implement page composition and working section navigation
Owner: page integration slice. Depends on task 1. Own FinanceProjectPage.tsx, ProjectFinancePanel.tsx and page-level tests; primary assigns any extracted component ownership explicitly before writing.

Build reference header and action alignment, five compact metrics, and Overview/Transactions/Cost Breakdown/Overheads/Workflow/Documents navigation. Reuse record-cost modal, publication and document actions; preserve their permission gates and query refresh. Place supporting contract/baseline, documents, workflow, payment breakdown, awarded Main Lines and receipt-history sections in reference order. Recompose existing components rather than duplicating queries or financial calculations. Keep shared non-target routes unchanged through scoped props/classes.

Acceptance: reference section arrangement, working actions and unchanged financial/RBAC behavior.

## 3. Implement budget visual row and scoped theme
Owner: visual slice. Depends on task 1; can run beside task 2 after props/layout boundaries settle. Own ProjectBudgetOverview.tsx/.css and BudgetLiquidStage/Scene/styles plus focused tests only as explicitly assigned. Do not edit page-integration files.

Match three-column chart/summary/insights composition at desktop width. Adapt existing cylinder chart, legend and financial labels without adding a heavy library. Apply Lisno dark-green tokens, reference surface treatment, restrained depth, compact type hierarchy and highlighted summary rows. Integrate suitable existing interior decoration without impairing contrast. Preserve chart fallback/reduced motion and truthful zero/missing/overrun states. Ensure chart segments do not double-count overheads or commitments.

Acceptance: reference visual treatment, correct proportions and accessible chart content.

## 4. Integrate responsive and interaction behavior
Owner: primary after writers. Reconcile shared section styles, remove duplicate headings/summaries introduced by composition and check all actions remain reachable. Implement five-metric and three-panel collapse at content-driven breakpoints; table scrolling stays contained. Test long names, large currency values, focus, keyboard navigation, loading/error/no-budget states, over-budget and denied permissions.

If both writers need the same stylesheet, primary owns it or assigns one writer; never concurrent edits to a shared file. No new dependencies without a demonstrated requirement.

## 5. Integrity review and final validation
After writers finish, Mode A runs independent integrity review then verification runner. Mode B performs equivalent stages inline. Review financial source preservation, permissions, query invalidation, route isolation and chart semantics before final QA.

Focused frontend checks:

```sh
cd frontend
npm test -- src/features/finance/ProjectBudgetOverview.test.tsx src/features/finance/BudgetLiquidStage.test.tsx src/features/finance/FinancePages.test.tsx src/features/finance/SuperAdminProjectBudgets.test.tsx src/features/finance/FinanceProjectWorkflowControl.test.tsx
npm run typecheck
npm run build
```

Add affected finance/document/payment interaction tests where integrations change. Run backend checks only if a separately approved backend change is necessary. No lint script exists. Run git diff --check and git status --short.

Use actual rendered application/components with synthetic fixtures at 1440/1920 desktop, 1024 laptop/tablet, 768 and 390 mobile widths. Inspect screenshots visually against supplied reference at comparable desktop dimensions, including section order, chart size, color, typography and action alignment. Exercise navigation, disclosures, record-cost dialog, receipt/document viewing controls and keyboard states without publishing or recording real transactions. Check page overflow, console errors and reduced-motion/chart fallback. Keep screenshots/logs in temporary or ignored output; stop QA-only services.

Acceptance: every approved visual, responsive, financial and interaction criterion. Final report lists changed files, exact test results, visual evidence, remaining differences from reference, unrun checks and no deployment/live actions.

## Parallelism and safety
Keep one parent task in progress. Mode A permits independent read-only component/data audits in task 1, then tasks 2 and 3 in parallel with concrete non-overlapping file ownership. Integration, review and final verification follow sequentially. Mode B implements inline. Do not spawn before mode selection.

No pricing/ledger migration, payment policy change, live publication, database mutation, commit or deployment. Roll back only this task's changes against captured baseline. Preserve unrelated dirty work and existing APIs/styles outside the target presentation.

## Execution record

- Baseline dirty paths and diffs captured at `/tmp/lisno-finance-reference-baseline/`.
- Page slice owns header/navigation/supporting section composition and page scoped CSS/tests. Visual slice owns five metrics, ProjectBudgetOverview, chart variant/styles/tests. Shared financial projections remain unchanged.
- Screenshot calls for a single stacked allocation cylinder; preserve existing multi-vessel chart outside target presentation, avoid double-counting expense/overhead legend values in the allocation.

## Integrated outcome

- Implemented scoped Super Admin header, six sections, dark-green actions, five metrics and single stacked SVG allocation cylinder. Reference supporting rows reuse existing document/workflow/payment components and authoritative values. Standard Finance role remains unchanged.
- Owned files include FinanceProjectPage/ProjectFinancePanel, ProjectBudgetOverview CSS/component/tests, BudgetLiquidStage, new FinanceProjectReference.css, FinanceBudgetWorkflowPreview, FinanceReferenceTabs test, FinancePages/workflow tests and bounded SignoffPaymentPanel presentation wrappers.
- Independent review found tab unmounting could lose drafts; fixed by keeping supporting panels mounted hidden and tested document/workflow/receipt draft retention. Final review has no confirmed defects.
- Browser QA: 76 assertions at1920/1440/1024/768/390; full composed actual page with synthetic data; navigation, cost dialog/dirty guard, keyboard/disclosures, missing/error/reduced-motion/overbudget states passed. No page overflow/errors or header overlap. Parent visually inspected desktop/mobile. Artifacts `/tmp/lisno-finance-reference-qa/`; QA-only processes stopped.
- Fidelity limits: existing Lisno typography retained; existing interior decoration reused; project imagery and unsupported critical/task counts not fabricated. Compact workflow uses truthful Project completed state instead of inventing execution task count. No full-shell or real PDF download-content/live-data verification.
- Final focused seven-suite run initially139/140 passed; obsolete workflow mock/navigation assertion corrected, affected12-test suite rerun passed. All140 unique tests pass. Frontend production build passed with existing large-chunk advisory (main4401.10kB). Final post-test-edit typecheck passed. Git diff check passed. Logs `/tmp/finance-reference-final-*.log`.
- Backend/full repository/OCR suites not run (frontend-only redesign); no lint script exists. No backend, pricing/ledger, database, dependency, deployment or commit changes. Ignored build/typecheck artifacts generated.

## Restoration task plan (new request)

Status: restoration implemented and verified in Mode A. Earlier execution record remains historical evidence, not verification of the current UI.

### R1. Reproduce and identify the cause
Owner: primary. Capture current git status and per-target diffs before any writers. Preserve existing Finance home/all-projects and reference redesign changes, including untracked assets/components. Trace the actual Super Admin Finance project-detail route to FinanceProjectPage, its role-specific reference class and stylesheet import. Inspect current runtime/available development server, active role, selected tab, CSS loading and cascade. Compare rendered DOM/computed styles to the existing reference layout. Do not assume missing styles mean deleted code.

Deliverable: concrete cause and smallest correction, plus baseline screenshot when browser access permits. If live authentication is unavailable, use a representative isolated render and label that limitation. No payment mutation, publication, upload or unrelated server interruption.

### R2. Restore reference layout and Lisno theme
Depends on R1. Primary owns route/role integration and shared contracts. Frontend writer owns explicitly assigned Finance component/style files only after dirty diffs are understood. Restore the current approved composition: compact project header, six navigation sections and actions, five metrics, three-column allocation/summary/insights, paired baseline/documents, workflow/payment details, awarded lines/receipt history. Use existing dark-green Lisno theme tokens and chart implementation. Preserve actual backend amounts, all permissions, financial semantics, missing-data states and existing actions.

Fix only demonstrated route/style/component issues. If no code defect is found, report the evidenced runtime cause rather than rewriting working components. Do not duplicate components or introduce new dependencies/assets unless necessary and within the approved scope.

### R3. Responsive and interaction verification
Depends on R2. Verify matching desktop composition against the screenshot and readable mobile layout, no page overflow, table-contained scrolling, long labels, tab/disclosure keyboard behavior, focus visibility and chart fallback/reduced motion. Exercise Overview, Transactions, Cost Breakdown, Overheads, Workflow and Documents without real record/publication mutations. Verify authorized controls remain reachable and shared non-Super-Admin presentation is unaffected.

Use two unequal project fixtures and zero/committed/over-budget/unavailable states to confirm no financial presentation regression. Capture temporary screenshots under /tmp and inspect them visually.

### R4. Review and final checks
Depends on finished writers. Mode A: independent integrity review followed by verification runner; Mode B: primary performs both inline. Review incremental changes against the captured baseline so earlier edits are preserved.

Focused frontend checks:

```sh
cd frontend
npm test -- src/features/finance/FinancePages.test.tsx src/features/finance/ProjectBudgetOverview.test.tsx src/features/finance/FinanceReferenceTabs.test.tsx src/features/finance/FinanceProjectWorkflowControl.test.tsx src/features/finance/SuperAdminProjectBudgets.test.tsx
npm run typecheck
npm run build
```

Run relevant chart tests if chart code changes. Finish with `git diff --check` and `git status --short`. There is no lint script. Report exact results, actual runtime cause, changed files, screenshot evidence, unrun checks and remaining limitations. No commits, deployment or database changes.

### Restoration execution boundaries
Keep one parent task in progress. Mode A may parallelize independent read-only route/runtime and style audits after selection. Implement parallel slices only with non-overlapping files; route/render dependencies must be settled first. Mode B stays inline. Approval of this restoration plan does not authorize overwriting earlier work or changing financial formulas.

### Restoration findings

- User confirmed `/finance`, the all-projects budget list. The supplied screenshot is the dedicated `/finance/projects/:projectId` detail screen; its composition remains present.
- Baseline `/tmp/lisno-finance-restore-baseline/` captures prior redesign work; none reverted.
- Concrete shell cascade conflicts: Super Admin title rule overrides green title; generic budget/surface rules override transparent reference wrapper. Added narrowly scoped overrides in FinanceProjectReference.css only. No route, financial or interaction behavior changed.
- Browser QA uses real shell styles and synthetic data; localhost available but live authenticated comparison is separately assessed.

### Restoration verification outcome

- Incremental production change confined to FinanceProjectReference.css: real-shell scoped dark-green heading and transparent/no-border/no-shadow outer budget panel. Prior redesign preserved.
- Independent review found no defects. Final five-suite command above passed 95 tests; frontend typecheck/build and git diff check passed. Existing main bundle advisory 4,401.10 kB remains. Logs `/tmp/finance-restore-final-*.log`.
- Rendered shell QA: /finance View details navigates to dedicated project budget; all six sections selected correctly; 1366px/390px no overflow; computed title rgb(23,90,53), wrapper transparent. Desktop/mobile screenshots inspected by QA and desktop by primary. Artifacts `/tmp/lisno-finance-restore-before-1366.png`, `/tmp/lisno-finance-restore-after-1366.png`, `/tmp/lisno-finance-restore-after-390.png`. QA-only services stopped.
- Composition remains existing reference implementation; /finance is deliberately the all-projects list, not one project's budget. No authenticated live project data inspected; browser used synthetic fixtures with shell CSS.
- Backend/full repository/OCR suites not run for CSS-only change. No lint script, database change, dependency, deployment or commit. Ignored frontend build/incremental outputs generated.
