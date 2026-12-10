# Vendor All Projects and scoped project details

Status: Approved. Task plan approved and Mode A selected; implemented and locally verified, with existing registry failures documented in the task plan. Not deployed.

## Goal

Add an **All Projects** item to the vendor sidebar listing the projects in which that vendor has assigned work. Each project has **View Details**, opening only information related to the signed-in vendor. Remove the attached **Project notices / Project coordination / Vendor control** section from the vendor work screen. Retain compact fonts, spacing and the recently implemented work/payment styling.

## Current behavior and evidence

- `frontend/src/app/routeRegistry.ts` registers `/vendor` as My work, gated by `procurement.vendor_work.read`; no dedicated vendor project list/detail route exists.
- `frontend/src/components/layout/navigation.ts` derives sidebar entries from the route registry and authorization snapshot.
- `frontend/src/features/vendor/VendorWorkPage.tsx` renders the work workspace, Payments and `PMVendorCoordination`.
- `frontend/src/features/project-manager/PMCounterpartPanel.tsx` implements `PMVendorCoordination` as Project notices. It fetches a page of up to 50 assignments and deduplicates projects within that page, then nests Project coordination and vendor-control content. A project can repeat across pages, so this is not a reliable complete project directory.
- `backend/src/services/vendor-execution.service.ts` lists vendor-owned execution work and validates assignment/order lineage. `vendor-execution-access.ts` rechecks the active user/vendor binding. Its shared staff project-access function explicitly rejects vendors; opening that function broadly would be inappropriate.
- Vendor assignment detail already has its own authorization and existing update/acknowledgement workflows. Preserve these rather than copying their business logic.

## Scope and proposed behavior

### Navigation and project list

1. Add vendor-only **All Projects** at `/vendor/projects`, alongside the existing **My work** navigation entry. Register both list and `/vendor/projects/:projectId` details in the canonical frontend route registry and router. Keep other roles' navigation unchanged.
2. Project membership is derived from the same currently accessible issued assignments/order revisions used by My work, joined by stable project ID and signed-in vendor ID. A bid invitation or selection-only procurement record does not establish working-project access.
3. Show one row per project, with project name/number, counts of this vendor's accessible Main Line work, its execution state breakdown, and View Details. Label counts as **Your work**; do not imply that this vendor's completion means the whole project is complete.
4. **All Projects** includes completed vendor work that remains accessible under existing work rules, so completion does not remove project access unexpectedly. Provide search by project name/number and an optional Active work filter based on existing execution completion semantics. Default All Projects is unfiltered. Exclude cancelled/superseded assignments under the same rules as My work.
5. Deduplicate, search and paginate projects on the backend before returning a page. Do not derive the directory from one page of assignments or download every assignment page into the browser.

### Vendor-only project detail

6. Display project name/number and only this vendor's Main Line assignments: item, room/location, issued order reference, current execution status, existing schedule/due dates, reported progress and vendor-relevant verification state. Preserve genuine missing/unconfirmed schedule states.
7. Reuse existing vendor work actions/detail components for acknowledgement, updates with photos, completion and work history. Every assignment, attachment and order reference must belong to both the selected project and authenticated vendor. Avoid recreating the work update form or altering its workflow.
8. Exclude other vendors' identities, assignments, prices, receipts and evidence; project-wide financial totals, approved customer estimate/selling prices, internal margins/base-cost configuration, staff-only notes and administrative controls. Use explicit backend response projections, not frontend hiding of a broad project object.
9. Project details are an execution view. Existing vendor payment checks remain in My work; do not duplicate or broaden Finance/PMC/payment functionality in this request. A project's View Details is distinct from the payment table's View Details, which remains unchanged.
10. Loading, empty, denied, missing, stale/refetch and error states must be explicit. Project refresh and existing work mutations invalidate/update the affected project list/detail and execution queries. Query keys include authenticated actor/vendor/session and project identity; never reuse cached details across identities.

### Remove attached section

11. Remove the `PMVendorCoordination` import/render from VendorWorkPage and its unused vendor-only wrapper if no other caller exists. Do not remove shared PM counterpart components or change Procurement/Designer/PM screens.
12. Do not relocate the attached Vendor control/milestone/coordination panel into the new project detail. The replacement contains only the scoped execution information described above.
13. Existing assignment notification links must continue opening the corresponding authorized work. For legacy `/vendor?pm=<projectId>` links, route to the vendor project detail only when that project is accessible; otherwise show the normal unavailable state. The obsolete notices panel must not reopen through a legacy query parameter. Confirm the actual link format/producers before implementation, without expanding notification permissions or recipients.

## API and authorization design

Add dedicated vendor read endpoints (proposed `GET /vendor/projects` and `GET /vendor/projects/:projectId`) to the existing vendor execution route/service boundary. Reuse `procurement.vendor_work.read`, active vendor checks and issued-order lineage; register new operations explicitly in the canonical backend authorization registry and OpenAPI inventory. Reject vendorId supplied as an authority override. Query validation remains strict and bounded.

Keep staff `requireExecutionProject` unchanged. Add a vendor-specific project membership check derived from owned, accessible issued work. A guessed project ID, project belonging only to another vendor, or mismatched assignment must yield a non-disclosing unavailable/not-found response. Authorize before joining/projecting metadata. Check detail membership on every read, and preserve current transaction semantics.

Extend the existing vendor execution service with bounded project grouping and per-project owned assignment reads, reusing projection/lineage helpers where appropriate. Return allowlisted vendor project summaries and execution work, not generic project/PM/Finance DTOs. Do not expose staff policy, unissued priority deadlines or project-wide counts through a shared project response.

No new write endpoint, model, index, data migration or configuration change is planned. Existing web/native execution contracts remain compatible; new project routes are additive. No native navigation redesign is included.

## Relevant affected areas

- Frontend route/navigation: `frontend/src/app/routeRegistry.ts`, `frontend/src/app/router.tsx`, navigation/route tests.
- New vendor project list/detail components and scoped styles under `frontend/src/features/vendor/`, using existing UI primitives and compact vendor styling.
- Existing vendor work/execution API and query invalidation integrations; reuse work details without broad staff components.
- `VendorWorkPage.tsx` and tests; `PMCounterpartPanel.tsx` only for the obsolete vendor wrapper if unused elsewhere.
- Backend vendor execution routes, service, contracts/domain validation; canonical route-operation registry and OpenAPI; focused authorization and replica-set regression tests.

Exact ownership and dependency-ordered tasks belong in the separate plan after this specification is approved.

## Constraints, risks and compatibility

- Preserve all existing dirty/untracked work, including vendor work/photos, execution reference design, Payments redesign and previous PM Site changes. Capture a fresh baseline before implementation.
- A large number of assignments must not create duplicate/missing projects across pages. Group using stable project IDs with deterministic ordering, and compute only vendor-scoped counts before pagination.
- Shared project metadata and project-status components may contain broader information; do not reuse them without verifying their response allowlists. Avoid silently extending vendor access to staff endpoints.
- Current and historical order/assignment semantics must remain consistent with My work, including supersession, cancellation, revoked vendor access and completion. Do not infer access from names or cached UI state.
- Reuse authoritative execution status definitions; PM verification and vendor-reported completion remain distinct. No invented aggregate percentage or new project completion rule.
- Removal of the notices panel must not affect other roles or existing work action/deep-link behavior.
- Rollback restores only this task's incremental UI/read API changes. No database rollback is needed. Commits, pushes, deployment, production mutations and customer communications are not authorized.

## Acceptance criteria and verification

1. Authorized vendors see All Projects in the sidebar; unrelated roles do not gain vendor navigation. Direct URLs enforce the same permission boundary.
2. One project appears once despite multiple assignments or multiple underlying assignment pages; all eligible projects are reachable through project pagination/search.
3. Two vendors sharing one project each see only their own Main Lines, counts, actions and evidence. A third vendor cannot discover the project through guessed IDs. Use asymmetric vendors/projects and unequal work counts in tests.
4. Details display only allowlisted vendor execution information and existing authorized work actions. No cross-vendor, internal-commercial or project-wide financial information appears in responses or UI.
5. Existing acknowledgement, photo updates, completion/verification distinction, payment checks and notifications remain functional. Mutations refresh both project and work summaries.
6. The attached Project notices/Project coordination section is absent from the vendor work screen and does not return via legacy links. Other roles' counterpart panels remain intact.
7. Compact typography, keyboard navigation, visible focus, mobile/tablet layout and loading/error/empty/denied states are verified with rendered tests and browser screenshots.
8. Run focused frontend/backend tests, relevant typechecks/builds and replica-set coverage for transactional reads. Check OpenAPI/operation registration, repository diff hygiene and preservation of prior work. Report unrun checks and existing failures honestly.

## Assumptions and open decisions

The request is interpreted as adding **All Projects** alongside My work, and removing the pictured notices section only. Project View Details is a new project-level action, not a change to payment View Details. “His working projects” means vendor-owned accessible issued work, with completed work retained under the existing access rules and an optional Active work filter. These scope definitions are explicit for specification approval. No additional business decision is required before planning.
