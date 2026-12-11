# Super Admin Finance: Home and All Projects

Status: specification pending approval.

## Goal
Add two Finance subtabs: Home and All Projects. Preserve the current Finance landing view under Home. All Projects lists projects whose Designer signoff is completed, with links to the current project-specific Finance detail screen.

## Evidence
FinanceOverviewPage routes Super Admin to SuperAdminProjectBudgets; Finance Head has a separate overview. The existing SuperAdminProjectBudgets view has backend pagination/filtering, portfolio summaries and payment confirmations. FinanceProjectPage already renders project-specific financial details. projectBudgetNavigation currently allowlists Finance list filters but not a subtab; extend this deliberately so return navigation preserves All Projects context. Existing financeStage is a finance-bucket status and must not be mistaken for Designer signoff eligibility. Shared design-signoff contracts exist; backend signoff records are the eligibility source.

## Requirements
1. Add Home and All Projects subtabs scoped to Super Admin Finance. Default existing /finance links to Home; retain all current Home content and functionality.
2. Persist selected subtab in a shareable URL (prefer existing route with a validated tab parameter), supporting refresh/back/forward and direct links. Preserve each list's applicable filters and page state without mixing query caches.
3. All Projects eligibility is completed Designer signoff, not merely estimate approval, designer assignment, client signoff or a generic execution status label. Use authoritative backend signoff state. Do not infer eligibility in browser from loaded pages.
4. Include all eligible projects, including subsequently completed projects, unless user selects an existing status filter. Historical/revised signoff validity follows existing backend workflow rules; no new state transition or signoff mutation.
5. Provide a compact Lisno dark-green table: Project/name and public ID, Client when authorized, project/execution status from existing authoritative fields, and available finance summary columns (approved budget, used, remaining) plus Open details. Reuse existing labels/money formatting. Missing financial data is explicitly unavailable and must not cause an otherwise eligible project to disappear.
6. Support search, loading, empty, error/retry and server-side pagination with counts reflecting the eligibility filter. Never label a partial fetched page as the entire project set. Existing sorting/filter patterns may be reused without adding unrelated controls.
7. Project name/details links open the existing /finance/projects/:projectId screen with that project's exact data and permissions. Back returns to All Projects with preserved filters/pagination. Keep Home links returning to Home. Validate return URLs using existing allowlist.
8. Preserve current finance calculations, data privacy, immutable approvals, backend access checks and shared Finance Head/Procurement behavior. No changes to project eligibility workflows or payment handling.

## Architecture/data/API impacts
Prefer extending the existing authorized paginated finance listing with an explicit Designer-signoff eligibility option when it can include every eligible project accurately; otherwise add a narrowly scoped authorized projection. Settle the concrete query path in planning after tracing signoff and finance sources. Counts/filtering must be server-side and consistent. Keep frontend types, backend contract validation, route operation inventory and OpenAPI aligned if API shape changes. Reuse the existing project-detail page, not a duplicate implementation.

## UX/responsive behavior
Home retains current composition. All Projects uses the established compact Finance/Vendor table treatment and dark-green selected tab. Project links and tabs are keyboard accessible with visible focus. Handle long names/large amounts; horizontal table scrolling remains contained on mobile. Do not invent project amounts or example dates.

## Risks and constraints
Primary risk is showing pre-signoff projects or omitting signed-off projects because no finance bucket exists. Other risks: stale eligibility after revision, count/page mismatch, lost return context and cross-role data leakage. Reuse authoritative workflow rules and stable IDs. Preserve dirty work from the Finance redesign.

## Acceptance and verification
- Home default is unchanged; direct tab URLs/back/refresh work.
- A completed Designer-signoff project appears; pre-signoff and client-only signoff fixtures do not. Later completed eligible projects remain included.
- Two unequal projects retain independent correct financial detail; missing financial source is explicit, not a zero or exclusion.
- Pagination/search totals apply to eligible set; no client-side page filtering.
- Open/back preserves correct subtab, filters and page; hostile return URLs rejected.
- Existing permissions and other roles are unchanged.
- Focused backend eligibility/pagination/auth tests where API changes, frontend tab/table/navigation tests, rendered desktop/mobile/keyboard checks, relevant typechecks/builds and diff checks pass.

## Non-goals and open decisions
No new chart redesign, financial formula, migration, live data correction, deployment or payment action. No material product choice required. Exact signed-off revision eligibility and list query strategy must follow current backend contracts, with any incompatibility surfaced before implementation.

## Reverted at user request

Home / All Projects implementation reverted to the captured pre-request baseline. Earlier Finance reference redesign and payment behavior preserved. No database changes had been made.
