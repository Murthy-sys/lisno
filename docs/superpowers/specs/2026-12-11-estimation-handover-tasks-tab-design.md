# Estimation Handover Tasks tab

Status: approved by the user on 2026-12-11. Implementation authorized after task-plan approval and Mode A selection.

## Goal
Give the Sales-to-Designer handoff its own **Handover Tasks** tab on the estimation workspace and present all existing authorized handoff tasks with the Vendor screen's compact visual treatment.

## Current behavior and evidence
- The screenshot matches `SalesHandoffTasks.tsx`, rendered directly above the lead pipeline by `LeadDashboard.tsx` on `/estimator-sales`.
- The dashboard currently has no content tabs. Handoff tasks, estimate revision approvals and lead content share the page.
- The handoff list uses spacious stacked rows with project/client names, three raw IDs and Open handoff. Its CSS uses 1rem gaps/padding, unlike the compact Vendor project table.
- Vendor project styles use approximately 13px row text, 12px table labels, 6px by 10px cell padding, 8px section gaps and single-line compact actions. These existing density rules are the reference.
- Handoff tasks come from the existing paginated `/sales-design-handoffs` endpoint, with actor/review-session-scoped queries, read-only state and denial handling. Opening a task uses ContextPanel and SalesDesignHandoff with dirty/busy guards and query invalidation.

## Proposed navigation and content
1. Add peer tabs beneath the existing dashboard heading: **Leads** (default, retaining the current lead workspace) and **Handover Tasks**.
2. Move the existing Sales-to-Design handoff list into Handover Tasks. Do not duplicate it above the lead list. All existing authorized handoff statuses remain reachable through existing server pagination, including completed and read-only tasks.
3. Keep estimate revision approvals in the existing Leads area; they are not handover tasks. Do not move unrelated estimation, design, payment or execution workflows into this tab.
4. Make the selected tab addressable using the existing router/search-parameter conventions, preserving unrelated query parameters. Refresh and browser Back/Forward should restore tab selection. Invalid/unauthorized tab values fall back safely to Leads.
5. Display Handover Tasks only for the existing eligible Sales audience and permission. Do not expand role access or infer edit permission from visibility.

## Visual and interaction requirements
- Use Vendor-style compact hierarchy and scoped existing theme tokens: small section heading, restrained table header, thin row separators, clear status treatment and compact single-line actions. No new shadows, gradients, icon library or decorative summary cards.
- Desktop columns: **Project**, **Client**, **Status**, **Action**. Show the project name once, keep client text secondary, and show Read only distinctly where applicable.
- Remove raw project/lead/estimate UUID strings from the main task rows. Continue using stable IDs for selection, query keys and mutations. Existing handoff detail retains relevant identity context; never substitute display names as join keys.
- Keep the existing pagination and truthful server total; do not treat the loaded page as the full task count. No new search or filtering contract is required.
- Use a compact responsive list/stack on narrow screens with visible labels and an unwrapped Open handoff action. Long names/statuses must wrap without page overflow.
- Keep the existing handoff side-panel workflow. Align its local content spacing and headings with the same compact presentation where needed, using scoped styles or a presentation variant so the shared Designer view is unaffected. Do not change checklist content or acknowledgement behavior.
- Support keyboard tab selection, visible focus, correct tab/tabpanel semantics, loading, empty, refresh-error, permission-denied and read-only states. Do not hide errors behind an inactive visual state.
- Switching tabs or navigating while a handoff has unsaved edits must invoke the existing leave/discard protection. Busy submissions remain protected; no silent unmount of an active handoff form. Return focus to the task action when the panel closes.
- Preserve lead search/stage state and pending quick-review/initiation behavior when using the new navigation; avoid unrelated dashboard redesign.

## Data/API and permission impacts
Frontend presentation and navigation only. Reuse existing task endpoint, pagination, authorization, status values, stable composite identity and mutation invalidation. No backend contract, database schema, role permission, acknowledgement gate or audit changes. Avoid fetching task data when unauthorized; fetch/refresh when the tab is used according to existing freshness rules.

## Scope and non-goals
Likely areas: LeadDashboard, SalesHandoffTasks, scoped handoff/dashboard styles and focused dashboard/task tests. Inspect existing shared tab/navigation patterns before adding a local implementation. No dependencies expected. No vendor-screen changes, estimation pricing changes, migration, live task action, commit or deployment. Preserve all unrelated working-tree changes, especially the completed low-quantity work.

## Acceptance criteria
A1. Eligible Sales users can select Handover Tasks; the original lead view remains the default and handoffs no longer appear above it.
A2. All existing authorized handoff tasks remain accessible by pagination with correct statuses, read-only markers and exact task identity.
A3. Task list and handoff panel content follow the Vendor compact density, without raw UUID clutter or wrapping action buttons; mobile and long-content layouts remain usable.
A4. Open, edit, acknowledge, refresh and close behavior preserves current API inputs, permissions, invalidation and read-only enforcement.
A5. Dirty/busy handoff forms cannot be silently discarded by tab changes; route history, focus and keyboard navigation behave correctly.
A6. Loading, empty, error, denied and stale-refresh cases are explicit; unauthorized users do not see/fetch the handoff tab data.
A7. Lead search/stage controls, revision approvals, initiation and quick review retain their current behavior.

## Verification and risks
Use rendered dashboard/tab tests and SalesHandoffTasks/SalesDesignHandoff regression tests. Exercise duplicate project names with distinct IDs, pagination, denial/stale data, role boundaries, dirty/busy navigation and acknowledgement invalidation. Run frontend typecheck/build and diff hygiene. Inspect real components with synthetic fixtures at desktop/tablet/mobile widths, including long names, keyboard focus and open side panel. No live handoff submissions.

Primary risks are accidental form disposal on tab switch, role/query leakage and styling regressions in shared Designer handoff content. Route-aware guards, unchanged scoped queries and local presentation styling address these. Existing baseline test failures must be distinguished from new regressions rather than silently weakened.

## Assumptions and open decisions
“Estimation screen” refers to the `/estimator-sales` dashboard shown in the screenshot. “All handover tasks” means all tasks currently provided by its authorized handoff endpoint, not a new cross-role task aggregation feature. Existing Vendor density is the reference; the estimation workspace retains its established theme. No material open decision remains for specification review.
