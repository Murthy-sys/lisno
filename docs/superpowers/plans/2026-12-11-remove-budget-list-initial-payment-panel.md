# Remove budget-list initial-payment panel: task plan

Status: approved, Mode A implemented and verified.

Source: [approved specification](../specs/2026-12-11-remove-budget-list-initial-payment-panel-design.md).

1. Primary captures dirty paths and target diffs. Trace ProjectInitialPaymentStatus consumers and confirm older projects retain a reachable project-level confirmation action. Preserve earlier budget-list redesign and receipt workflows.
2. Frontend owner removes only DesignPaymentConfirmations import/mount from SuperAdminProjectBudgets and exclusively unused list-panel styles. Do not remove shared component, Finance Head usage, backend actions, history or deadline gates. If no alternate project path is reachable, stop removal and report the evidence before broadening scope.
3. Update focused list regression to assert panel absent and Details remains usable. Verify existing project-level payment component behavior with its tests. No new implementation-mirroring tests beyond this user-visible regression.
4. Review incremental diff against baseline. In Mode A use a bounded frontend writer, then independent review/verification proportional to this small change; do not split overlapping files. In Mode B perform inline.
5. Run frontend `npm test -- src/features/finance/SuperAdminProjectBudgets.test.tsx src/features/finance/FinancePages.test.tsx src/features/finance/DesignPaymentConfirmations.test.tsx`, `npm run typecheck`, `npm run build`, and repository `git diff --check`/`git status --short`. Perform rendered list check confirming panel removed and pagination/details retained. No live payment actions.

Acceptance: list panel absent; project receipt review and older confirmation path retained; no backend/data changes; prior work preserved. Report exact results and limitations. No migration, deployment, commit or approval mutations. No lint script exists.

## Outcome

Removed only list import/mount and exclusive spacing rule; updated rendered regression to require absent panel with Details/pagination retained. Legacy path remains /admin/projects/:projectId through Super Admin Design tool and ProjectWorkflowPanel to ProjectInitialPaymentStatus. Finance Head/shared usages and receipt verification unchanged.

Three planned focused suites passed67 unique tests; independent list rerun19 passed (included in67). Frontend typecheck/build passed, existing chunk advisory remains. Independent review no defects; git diffcheck passed. Logs `/tmp/remove-initial-panel-{tests,typecheck,build}.log`. Baseline `/tmp/lisno-remove-initial-baseline/` preserves earlier redesign. No backend/live data changes. Rendered component checks used; separate viewport QA/full repository/backend suites not run for removal-only change. No lint script or deployment/commit.
