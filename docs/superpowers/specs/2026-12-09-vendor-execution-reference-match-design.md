# Vendor execution screen: match supplied screen 1

Date: 2026-12-09
Status: Approved; implemented locally after task-plan approval and Mode A selection, including the user’s compact typography refinement. Not deployed.

## Goal and visual source of truth

Reproduce the user's first attached screenshot in the current vendor execution screen shown in their second screenshot. Screen 1 is the visual authority, not a loose inspiration. Match its composition, hierarchy, spacing, colors, borders, radii, icon placement, typography, badges, table columns and button treatments. Do not substitute the previous minimal list design or introduce a different arrangement.

The latest explicit reference takes precedence over earlier generic styling preferences where they conflict. Use locally scoped styles and small inline SVG icons to reproduce the reference without installing an icon library. Existing fonts should be checked against the reference before adding any asset; a raster reference alone does not establish an exact font family.

## Current behavior and evidence

- `frontend/src/features/vendor/VendorWorkPage.tsx` supplies a My work heading, `VendorExecutionWorkspace`, then secondary Payments and Project notices.
- `frontend/src/features/execution/ExecutionWorkspace.tsx` provides Refresh, collapsed Work summary, separate project-status controls, search/status/attention filters and pagination. Staff and vendor paths share this component.
- `frontend/src/features/vendor/VendorAssignmentList.tsx` renders four columns: Work, Status, Due and action. It preserves independent priority deadlines, reporting deadlines and server-authorized actions.
- `frontend/src/features/execution/executionApi.ts` and `backend/src/contracts/vendor-execution.ts` have no sort query field and no In Progress/Acknowledged/Scheduled summary fields.
- `backend/src/services/vendor-execution.service.ts` projects authorized assignments, filters them and paginates. The underlying rows currently order by issued target date and ID, not the proposed UI's effective due-date sorting.
- `backend/src/services/vendor-execution-projection.ts` provides existing aggregate counts and authoritative status/deadline values. Neither `reported` nor `verified` is a substitute for the requested card counts.
- Existing vendor photo/update work is dirty and must be retained. No reset, overwrite, staging, cleanup of existing work or deployment is authorized.

## Required desktop composition

1. Header: package icon tile, **Execution & Work Summary**, subtitle **Track works, execution status and pending actions**, and right-aligned teal Refresh button with refresh icon. Avoid duplicate page headings.
2. One bordered outer section with the reference's light-blue disclosure header, chevron/package icon, **Work Execution List (N)** and right-aligned **N Works** badge. Expanded initially. Keep counts/header visible when collapsed.
3. Four summary cards in this order: **Total Works**, **In Progress**, **Acknowledged**, **Scheduled**. Match neutral, blue, green and amber treatments and icon placement. Do not replace these with the old eight-count disclosure.
4. A single aligned filter row: search with magnifier and placeholder **Search by work / main line / room...**, **Execution Status**, **Needs Attention**, **Sort by**. Match the reference's control heights, borders and widths. Keep an accessible search label even though it is visually hidden.
5. Six table columns: **#**, **Work (Main Line)**, **Location / Scope**, **Execution Status**, **Due Date**, **Action**. Use the reference's header tint, row separators, generous row height and text hierarchy. Row numbers continue across pages.
6. Work cell: bold Main Line name, project/room secondary line and Project ID. Room/location has its own location-icon cell, as in the reference. Order metadata remains available in detail, with accessible action names retaining identity when assignments otherwise look alike.
7. Status pills match reference colors/icons. Preserve exact backend state semantics. The reference's **Site Settled** display label may represent only the existing `site_verified` state, with **Project Manager verification recorded** beneath it; it must not imply Client acceptance, payment settlement or project closure. Other workflow states keep truthful labels and appropriate visual variants.
8. Due Date uses the calendar icon and actual confirmed finish date. If only proposed dates exist, show the proposed finish with **(Scheduled, not confirmed)**. Otherwise show **Not Confirmed**. Independent priority-overdue, missing-update and hold-review warnings remain legible in this cell when applicable; never replace a confirmed date with an unrelated deadline.
9. Required actions such as **Acknowledge Work** and **Update Work** use filled teal buttons. **View Work** uses the outlined secondary treatment. Actions open the existing detail flow and remain backend-authorized; acknowledgement is not silently executed from the list.
10. Footer: **Showing X – Y of N**, with pagination controls only where navigation is possible. No redundant disabled Previous/Next pair for a single page.
11. Remove the separate project-chip strip from above the filters. Keep project identity in rows and retain access to existing project-status actions in assignment detail. Payments and Project notices remain below the redesigned area with existing deep links intact.

## Data and interaction contract

Recommended explicit summary definitions for approval:

- Total Works: all assignments in the authenticated vendor's current list scope, excluding superseded assignments as today.
- In Progress: assignments whose current backend status is `in_progress`.
- Acknowledged: assignments with a recorded `acknowledgedAt`.
- Scheduled: assignments with a confirmed `schedule`; proposed dates alone do not count.

Acknowledged and Scheduled are recorded milestones and can overlap In Progress. These are not mutually exclusive buckets. Reference sample values (4/2/1/1), names, project IDs and dates must never be hardcoded. Summary cards describe the full authorized scope before search/status/attention filters; the list header/badge/footer describe filtered results. No count is computed from only a 25-row page. If summary data is unavailable, render an explicit unavailable/loading state, not zero or invented substitutes.

Add an optional vendor summary response object without changing existing count meanings. Keep old consumers compatible with additive fields. Calculate values on the backend from the same authorized projected assignment set used for the list.

Provide functional sorting across the entire filtered result before pagination: **Due Date (Earliest)** (default on this vendor UI), **Due Date (Latest)** and **Work Name (A–Z)**. Effective displayed due date is confirmed finish, otherwise proposed finish, otherwise unknown. Unknown dates sort last in either date direction. Stable assignment ID breaks ties. Priority/reporting deadlines remain separate visible signals. Existing callers omitting sort retain their established ordering; staff screens and native consumers do not silently adopt a new default.

Search/status/attention/sort changes reset offset. Query keys include sort; Refresh updates list and summary together. Preserve existing permitted status/attention choices, stale-data warning, denied-access clearing, pagination, assignment notification links and project-notice deep links. Do not fetch every page into the browser to manufacture counts or sorting.

## Scope and impacts

Frontend areas: VendorWorkPage, VendorAssignmentList, vendorWork.css, vendor branch of ExecutionWorkspace, executionApi types/query serialization and focused tests. Preserve VendorProgressForm, VendorWorkPhotos, the status/photo detail flow and staff rendering except minimal integration needed to avoid duplicated headings/actions.

Backend areas: execution contract, runtime query validation in `backend/src/domain/vendor-execution.ts`, vendor list projection/service, existing `/vendor/work/execution` route/OpenAPI inventory as needed, and focused query/service tests. Route authorization and command endpoints do not change. Inspect any memory implementation or native mirrored contract before additive contract work; keep them compatible without redesigning native screens.

No database model, index, data migration, pricing, Finance, Estimation, PMC, PM workflow, inspection-reminder or completion-approval change. No new dependency is expected. No real vendor update, external notification, production mutation, commit, push or deployment is included.

## Responsive and accessible behavior

Desktop must follow the provided reference at equivalent viewport and content density. On tablet/mobile preserve the same section/card/filter/table hierarchy, with intentional wrapping and a labeled horizontally scrollable table if needed; do not hide status, deadlines or actions to fit. Maintain semantic table headers, accessible disclosure controls, keyboard focus, text contrast and minimum practical touch targets. Do not add animation or decorative effects beyond those necessary to match the reference.

## Risks, compatibility and rollback

- Summary aggregation can leak unauthorized totals if computed before vendor scoping. Use exactly the authorized source set and asymmetric vendor fixtures.
- Sorting only the current page gives incorrect results. Test unequal dates/names across more than one page, null/proposed dates and stable ties.
- Shared styles/components can alter staff screens. Scope new presentation to vendor and retain staff regressions.
- Matching sample labels must not manufacture workflow facts or hide overdue priority deadlines. Preserve backend ownership of states, flags and allowed actions.
- Prior uncommitted photo/update work must be treated as the baseline; inspect current per-target diffs before any writer begins.
- Rollback is a scoped UI/read-contract revert to that baseline, without reverting prior work. Additive response data remains safe for older consumers. No persistence rollback or migration is needed.

## Acceptance criteria

1. A same-viewport visual comparison reproduces screen 1's header, expanded section, four cards, four filters, six columns, status styling, teal/outlined actions and footer. No alternative design is substituted.
2. Summary values and sorting are server-derived across all authorized assignments, including more than one page; no screenshot values are hardcoded.
3. Acknowledgement, scheduling, photo/status updates, PM verification and existing permission/notification flows retain their behavior.
4. Priority and reporting warnings remain correct for asymmetric cases, including overdue priority with a future scheduled finish.
5. Loading, empty, failed refresh, denied access, long names and mobile/tablet/desktop interaction states are verified; keyboard actions and disclosure focus work.
6. No staff/native workflow regression or unrelated dirty-file loss. Focused frontend/backend tests, typechecks/builds appropriate to changed workspaces, rendered accessibility checks, browser visual comparison and git hygiene are recorded honestly.

## Assumptions and approval boundary

This specification proposes the count definitions, sort options and Site Settled display mapping above explicitly because the static screenshot cannot define their business semantics. Spec approval accepts those definitions; requested changes must be captured here before the separate task plan. No implementation or task-plan file is created at this gate. The repository AGENTS.md requires spec approval, then task-plan approval and execution-mode selection for this new redesign.

## Approved execution refinement

The user requested compact fonts and spacing during implementation. Preserve the reference composition, colors, controls and workflow, with a 24px page title, 18px section title, 12–14px table/control text and 26px summary values. Do not enlarge fonts/cards on wide screens; tighten vertical gaps and row padding without reducing practical control targets. This is a presentation refinement within the authorized implementation, not a new workflow or contract decision.
