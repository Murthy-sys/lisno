# Purchase request list and detail workspace

Date: 2026-12-14
Status: Implemented and verified on 2026-12-14 in approved Mode A

## Goal

Make the Admin purchase-request queue easy to scan when many requests arrive. Present requests as a compact Lisno-themed list, then open the selected request's details and existing approval/payment actions on click. Use the Procurement vendor directory as the visual reference.

## Current behavior and evidence

- `SuperAdminMilestonePaymentRequests.tsx` renders each request as one long button containing project, PO, vendor, milestone and status. Selected details expand inline below the list, producing a long page with vendor snapshot, Finance setup and payment forms.
- Selection currently resolves from the current list page. Pagination clears it; the list and detail state are coupled.
- `ProcurementVendorDirectory.tsx`, `VendorDirectoryTable.tsx` and `vendorDirectory.css` establish compact table rows, clear column hierarchy, muted text, cream surfaces, olive actions, filters, pagination, focus states and responsive handling.
- Milestone request APIs already support pagination and scoped detail by stable project/request IDs. The current list schema supports project/order IDs but no text or status filtering; client-only filtering of one page would give incomplete results.
- Existing payment workflows enforce Finance readiness, immutable request review, receipt ownership and atomic approval/payment. This is a list/detail presentation change, not a change to those rules.

## Scope and non-goals

Scope: the non-PMC Admin milestone purchase-request section inside Purchase orders, including its selected-request review and payment UI. This is the screen discussed in the immediately preceding task.

Preserve the surrounding project approval queue, other purchase-order workflows, Procurement preparation panel and PMC flow. Do not redesign the vendor directory itself. No financial formula, permission expansion, schema migration, bulk approval/payment, bank integration or live business mutation.

## Recommended UX

Use a paginated list/table with a right-side detail panel, preserving the list's place while reviewing a request. Reuse existing ContextPanel/Drawer behavior: 60vw desktop width, full-width narrow screens, scrollable body, visible heading and close control. This follows the existing purchase-preparation panel convention.

A separate full detail route would offer more space but take users away from the working list. Prefer the panel for this queue while keeping selected detail independently fetched by stable identity.

### List

- Heading: Purchase requests; concise explanation and Refresh action.
- Columns: Project / PO, Vendor, Milestone / schedule percentage, Requested amount, Planned payment date, Status, Open details.
- Use the actual request amount and existing backend-derived status; never show aggregate financial totals calculated from a single page. Do not expose bank details or receipt contents in the list.
- Compact aligned rows, tabular monetary values and clear wrapping for long project/vendor names. Reuse Lisno typography, cream surfaces, olive controls and restrained borders from the vendor directory. Do not copy decorative graphics, large metric cards or unrelated vendor controls. Avoid new shadows, gradients, icons, rounded cards or hover animations.
- Clicking a row or its explicit Open details control opens only that request. Keyboard users can activate the named control; avoid nested interactive elements or overriding native table semantics.
- Search across project name, vendor name and PO number; approval/payment status filter; reset control; pagination with page sizes 10/25/50 and accurate filtered count. Default to all statuses in the existing newest-first order, preserving created-time/ID tie breaking.
- Search/status filtering must apply on the backend before pagination/counting, across all accessible requests. Debounce text search and allow Enter to submit immediately. Reset offset when search/filter/page size changes. Do not label page-local filtering as a global search.
- Mobile presents compact labelled rows with the same essential data and accessible open action; no document-level horizontal overflow. Tables within the detail panel may scroll locally.

### Detail panel

- Header identifies project, vendor, PO and milestone. Show requested amount and current status prominently.
- Move the existing prepared snapshot, Finance setup, approval/payment controls, transaction history and vendor acknowledgement status into the panel. Keep actionable blockers adjacent to the relevant action.
- Load detail from the existing project/request endpoint, independently of current list membership. Preserve exact request/revision/version identity checks and source review. Never substitute another request from the same order.
- Preserve search, filters, page and scroll position when closing. Restore focus to the opened row/control, or the list heading if that row is no longer visible.
- Keep the selected request visible if an action changes its status so it no longer matches the filter. Refresh its detail and list counts; do not abruptly close an active form on polling or filtering.
- Guard close, Escape, backdrop and switching requests when decision/payment fields have unsaved changes or receipt uploads are in progress. Block duplicate payment actions and avoid destroying a form while a mutation is running. Use existing drawer confirmation patterns and explicit dirty/busy state from nested forms.
- A successful decision/payment updates list and detail from backend state. The panel continues to show persistent payment history and vendor acknowledgement state after reopening.
- Missing/deleted/inaccessible detail shows an explicit error with retry/close; stale data cannot authorize actions. Authorization loss must not leave sensitive detail usable from cache.

## Data and API impact

- Extend list validation/API query keys with bounded search, status and page-size parameters while preserving existing consumers' default behavior. Existing endpoints and role checks remain authoritative; no new public endpoint is expected.
- Define status filters using the existing canonical request status projection, including paid-awaiting-acknowledgement and acknowledged. Do not derive financial status differently in the UI or use stored approval status as a substitute for payment status.
- Use escaped literal matching or equivalent safe query semantics for search. Maintain eligibility and access filtering before counts/pagination; never return another project's unauthorized records.
- Reuse the existing scoped detail API and bank-safe list DTO. Keep actor identity and all filters in cache keys, with invalidation after existing mutations.
- No persisted business-data changes or backfill. Financial command contracts remain unchanged. Any shared component changes must be additive and retain behavior for other consumers.

## Assumptions and constraints

The user's vendor-screen reference means the Procurement vendor directory, rather than the external vendor portal. The requested list is the Admin purchase-request queue recently enhanced. Detail opens in a panel consistent with the existing 60% preparation-panel convention. These are evidence-backed defaults; no unresolved decision blocks specification approval.

Use existing components and styles without new dependencies. Keep feature styles scoped so vendor pages, existing preparation and unrelated Finance screens retain their layout.

## Risks and mitigations

- Global status filtering can be expensive because settlement status is derived: preserve canonical computation, use cheap candidate restrictions where valid, and avoid unbounded frontend fetching or page-level approximations. Assess existing query cost during planning.
- List refetch can remove a selected request: separate detail identity/query from list membership and keep selected detail until explicit close.
- Moving forms into a drawer can lose input or receipts: propagate dirty/busy state, preserve stable idempotency/transaction IDs and test close/switch/refresh paths.
- Polling/version changes can strand approval review: preserve the corrected same-row reselection behavior and require explicit fresh review when the actual revision changes.
- Long tables and field labels can overflow a 60% panel: use local table scrolling and responsive field stacking.

## Acceptance criteria

1. Many requests render as a compact, readable Lisno-themed list with the stated fields, accurate pagination and no inline expansion of full details.
2. Clicking/keyboard-activating a request opens the correct independently loaded detail in a 60% desktop/full-width mobile panel; closing restores list context and focus.
3. Search/status filters operate across accessible requests before pagination, with correct counts and stable ordering. Tests include matches beyond the first page and unequal projects/vendors.
4. Existing Finance setup, approve-only, atomic approve/payment, return/reject, receipt, history and vendor acknowledgement behavior remains functional within the panel. PMC behavior is unchanged.
5. Unsaved changes, uploading, busy mutations, polling, status changes that remove list membership, stale versions and lost permission are handled without duplicate commands, silent field loss or disclosure.
6. Rendered interaction/accessibility tests, server pagination/filter regressions, desktop/tablet/mobile synthetic browser QA, affected typechecks/builds and hygiene checks run. Report known baseline failures and any unrun checks. No real payments or approvals are used for verification.

## Approval boundary

Only this specification is created at this stage. After approval, create the separate task plan and obtain execution-mode selection under the repository workflow. No product implementation is included in this stage.
