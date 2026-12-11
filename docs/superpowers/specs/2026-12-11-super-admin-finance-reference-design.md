# Super Admin Finance: reference-matched project budget

Status: specification pending approval.

## Goal
Redesign the Super Admin Finance project-detail screen to match the supplied screenshot's composition, hierarchy, chart treatment and section arrangement, using Lisno dark green as the primary theme. The screenshot is the visual source of truth; its example financial values are not application data.

## Current evidence
`FinanceProjectPage.tsx` composes project finance, procurement payment controls, Lisno receipt history and workflow controls. `ProjectBudgetOverview.tsx` already renders backend-derived budget summary/insights and `BudgetLiquidStage`; its current CSS lays out a full-width visual followed by summary/insights, with square borders. The reference instead has a compact project header, navigation/actions, five metrics, a three-column chart/summary/insights row and paired supporting sections. Existing finance projections already separate recorded costs and commitments; preserve those calculations.

## Scope and visual requirements
1. Project header: Back to Project Budgets, Project Finance / Project Budget title, concise subtitle, project identity/status, owner and critical-count context when authoritative data exists. Retain application shell search/account controls rather than duplicating them.
2. Horizontal section navigation matching reference: Overview, Transactions, Cost Breakdown, Overheads, Workflow, Documents. Keep Record Project Cost and Publish PDF actions aligned to the right when permitted; all controls use working existing flows.
3. Five compact metrics: total project budget excluding GST, reserved margin, usable budget, budget used and remaining usable. Use existing backend values/labels; never hardcode sample amounts or infer missing values.
4. Desktop overview row: Budget Allocation liquid-cylinder visual plus legend; Budget Summary with emphasized usable/remaining rows; Budget Insights with readable content and understated interior imagery where a suitable local asset is available.
5. Supporting rows match reference order: approved contract/GST/baseline disclosure and terms/document publication; workflow milestones and PMC/non-PMC payment details; awarded Main Lines table and Lisno receipt history. Keep detailed content progressively disclosed without removing required controls.
6. Match reference proportions, borders, surface separation, restrained rounding and depth. Dark green comes from Lisno tokens; retain current readable compact fonts and spacing rather than scaling the screenshot literally. The user's specific reference takes precedence over earlier generic prohibitions on these pictured design treatments. No unrelated animation, new icon library or invented controls.
7. Preserve authentic content, full long project labels, real statuses, totals and dates. No sample owner, photos, Critical(0), successful workflow state or payment value when absent. Use existing project media; if absent use a neutral layout without a misleading stock project thumbnail.

## Financial and workflow invariants
Keep integer-paise source values, GST basis, approved baseline and reserved margin semantics. Budget usage includes recorded costs and outstanding commitments without double-counting overheads. Chart must represent real proportions, missing data and overruns; accessible text remains authoritative. Pending/unverified payments are not confirmed income. PMC fee, vendor payable and non-PMC payable remain distinct. No changes to approval, recording, publishing, upload, receipt verification or RBAC contracts. Existing mutations retain query invalidation, dirty state and error handling.

## Architecture and compatibility
Extend existing finance components, theme tokens and liquid chart. Scope visual changes to Super Admin project budget/detail; preserve shared Finance/Procurement consumers unless explicitly using scoped presentation props. Procurement redesign is not included in this screenshot request. Recompose existing data/components before adding queries; no new financial aggregation in UI. If a pictured field lacks an authorized existing source, show a clear unavailable state or omit nonessential decoration; surface any material API need before broadening scope.

## Responsive and accessibility
Three-column overview and five metrics at sufficient desktop width; adapt to two-column then single-column readable flow on narrower screens. No page overflow. Tables may scroll inside their container. Tabs/disclosures/buttons support keyboard and visible focus; retain meaningful accessible names, currency labels, statuses and error announcements. Respect reduced motion and chart fallback; no heavy additional 3D stack.

## Acceptance criteria
- At matched desktop viewport, screenshot comparison confirms header/navigation, five metrics, chart-summary-insights row and supporting section order with Lisno dark green.
- All amounts reconcile exactly with unchanged backend projection; two unequal projects, zero spending, commitments, over-budget and unavailable states remain correct.
- Existing record cost, publication, documents, workflow and receipt actions work with unchanged permissions and refresh behavior.
- Desktop, laptop, tablet and mobile rendering handle long labels/large amounts and keyboard navigation without overlap/page overflow.
- Loading/empty/error/access-denied states remain clear; no misleading placeholder financial content.
- Focused finance/component regression tests, frontend typecheck/build, rendered browser interaction/visual comparison and diff checks pass. Backend checks needed only if an approved backend change becomes necessary.

## Constraints, risks and non-goals
No pricing, ledger, payment policy, live data, migration, deployment or dependency change intended. Preserve earlier payment work in dirty tree. Main risks: shared styles leaking to other roles, expensive chart rendering, double counted summary content, inaccessible reference styling and loss of action controls during recomposition. Use scoped styling and existing primitives to mitigate.

## Open decisions
No approval needed for routine layout choices within this reference. Decorative image availability and exact route/data wiring will be resolved in planning. Do not claim pixel-identical output at all widths; match the supplied desktop reference and adapt deliberately for smaller screens.

## Restoration request: current evidence and acceptance

The user reports the recently implemented reference UI has disappeared and requests the supplied composition again with Lisno dark green. This is a restoration of the existing approved visual direction, not a replacement finance calculation or new chart scope.

Current inspection finds `FinanceProjectPage.tsx` imports `FinanceProjectReference.css` and applies `finance-project-page--reference` only for `super_admin`. The stylesheet, overview modifications, workflow preview and reference tab tests are present in the worktree; several are untracked or modified. The existing task plan records an earlier completed implementation, but runtime disappearance has not been reproduced. Do not assume the code was deleted or revert existing changes.

Restoration scope: verify the actual Super Admin Finance project-detail route, authenticated role, CSS loading/cascade and overview tab rendering; recover the screenshot layout through the smallest evidenced fix. Preserve the current Finance home/all-projects work and other shared consumers. Match the five metrics, three-column allocation/summary/insights row, dark-green actions/tabs and paired lower sections using actual data. Preserve compact typography and all existing interactions. Do not hardcode screenshot values or rewrite financial sources.

Acceptance additionally requires rendered before/after evidence on the actual route or clearly identified synthetic equivalent; desktop screenshot comparison and mobile overflow/keyboard checks; current reference-tab and finance regression tests. Explicitly report any unavailable authenticated live comparison. Existing dirty changes must be captured before writers. No server restart that interrupts unrelated work, data mutation or deployment without appropriate scope.

Status of restoration addendum: pending approval. Earlier implementation approval remains historical; this addendum addresses the newly reported disappearance.
