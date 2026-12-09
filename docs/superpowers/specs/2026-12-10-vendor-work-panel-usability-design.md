# Vendor View Work panel usability and UI consistency

Date: 2026-12-10
Status: Approved by the user; implemented under the approved task plan

## Goal

Make the vendor View Work side panel easy to use for status updates, photo uploads, hold reasons and date-change requests. Match the compact styling already used by vendor My work and All Projects. Apply the same panel experience from both entry points.

## Current behavior and evidence

- `frontend/src/features/execution/ExecutionDetailPanel.tsx` is shared by vendor and staff consumers. Its vendor branch combines workflow summary, review context, progress form, photos, work/schedule details, approved order, date-change form and activity history.
- `VendorProgressForm.tsx` already offers Started working, In progress, On hold and Completed choices, conditional notes/reasons, authenticated photo uploads, retry/discard controls and status-specific submission. Upload and update are separate operations; uploading alone does not submit a report.
- `VendorWorkflowSummary.tsx` renders the stage, guidance, last report and a separate workflow-activity disclosure. This can place secondary information before the main update action.
- Date-change access is currently inside Work details & schedule, while the resulting action form is rendered separately below it.
- `VendorApprovedOrder.tsx` contains an additional disclosure and issued order details. Shared execution and vendor styles currently mix within the panel.
- `vendorWork.css` and `vendorProjects.css` establish the existing vendor visual reference. The side panel needs an explicit vendor-scoped presentation because it is portaled outside page wrappers.
- Existing detail queries, assignment/project checks, allowed actions, stale-version checks and dirty/busy close guards are functional constraints to preserve.
- Initial worktree status captured in `/tmp/lisno-panel-initial-status.txt`. Existing dirty and untracked work is outside this specification's authority to reset or replace.

## Confirmed scope

Vendor UI only. The user clarified that “requesting on queries” means existing hold reasons and date-change requests, not a new question-and-reply feature.

No new messaging workflow, notifications, backend endpoints, permissions, database changes, pricing changes or staff-screen redesign. Do not reintroduce the removed Project notices area. No dependencies, global typography changes or new icon library.

## Proposed experience

1. **Compact work context:** Show the Main Line title, project/room and current status, with a clear close control and secondary refresh action. Preserve relevant deadline and review warnings without repeating the same facts in multiple cards.
2. **Primary action first:** Place the current permitted action near the top. For reportable work, show an always-visible Update work section with compact status radio choices. For acknowledgement or scheduling, show the corresponding existing action form here instead. Never fabricate an available action.
3. **One coherent update flow:** Select status, provide the applicable note or hold reason, add required photos and submit using the existing status-specific action label. Keep optional fields clearly optional. Keep required evidence and completion verification semantics unchanged.
4. **Photos in context:** Put upload controls, upload state, retry/discard and existing photo previews within the update section when applicable. Clearly distinguish an uploaded photo from a submitted update. Preserve the current supported file types, validation, authorization and single-file upload behavior; multiple photos can still be added through successive uploads. Do not add bulk upload or deletion behavior.
5. **Accessible secondary requests:** Expose Request date change near the action area when permitted, rather than hiding its entry point inside work details. Open a clearly titled inline date-change form with Cancel. Preserve draft protection and the existing restriction against conflicting edits; canceling a request must not silently discard another update.
6. **Secondary information below actions:** Keep Last update concise. Group Work details & schedule, Approved purchase order and Activity history into consistently styled, clearly labeled disclosures. Avoid unnecessary nested containers while retaining all necessary issued facts and review reasons. Order information remains read-only and lazily rendered where currently supported.
7. **Read-only states:** For completed, review-pending, superseded or unauthorized actions, show the truthful stage and applicable details without a disabled imitation of an actionable form. Preserve any existing permitted follow-up action.

## Styling and responsive requirements

- Reuse the vendor screen's existing typography, semantic color roles, borders, selected controls, buttons, badges and table treatment. Use vendor-scoped styles, including for portaled content.
- Compact hierarchy: panel title approximately 18–20px, section headings 14–16px, body/controls 13–14px and secondary metadata 12px. Use the existing font family. Do not introduce oversized headings or generous empty gaps.
- Use a consistent spacing scale, typically 8–16px between related elements. Keep touch controls usable despite compact text.
- Match disclosure triggers, body padding, field labels, action alignment and table headings across panel sections. Reuse existing UI components rather than changing global component defaults.
- Narrow screens use one column; radios and actions wrap naturally. Tables scroll inside their own region, never expand the panel or page. Long work names, notes and order references wrap safely.
- Preserve native disclosure keyboard behavior, focus visibility, dialog focus management, accessible labels, announced save/upload outcomes and dirty/busy closing protection. No new animation is needed.

## Data, state and compatibility invariants

- Existing backend responses and allowed-action checks remain authoritative. No mutation payload, financial calculation, schedule rule, completion rule or inspection policy changes.
- Preserve stable assignment/project/vendor/order/revision lineage and both My work and All Projects access guards.
- Preserve stale-version conflict handling, drafts on failure, duplicate-submit prevention, photo-upload retries and query invalidations. A failed or mismatched refresh must not enable unsafe actions.
- Keep current completion photo requirements and PM verification distinct from a vendor marking work completed.
- Vendor styling and layout must not alter staff execution panels or other consumers of shared order/material components.
- No migration or rollout flag is required for a presentation-only change. Rollback is limited to the task-owned UI diff, preserving earlier uncommitted work.

## Expected affected areas

- Vendor branch of `frontend/src/features/execution/ExecutionDetailPanel.tsx` and focused panel tests.
- `frontend/src/features/vendor/VendorProgressForm.tsx` and `vendorProgressForm.css` for the update layout and associated tests.
- `VendorWorkflowSummary.tsx`, `VendorReviewContext.tsx`, `VendorWorkPhotos.tsx` and `VendorApprovedOrder.tsx` only where required for the approved hierarchy and consistent presentation.
- Vendor-scoped panel styles, preferably a dedicated stylesheet to avoid altering My work, Payments, All Projects or staff consumers.
- Existing shared `ContextPanel`, Button, Field and disclosure behavior should be reused; shared implementation changes are not expected.

These are scope boundaries, not a task plan. Exact ownership and dependency order will be recorded after specification approval.

## Risks and mitigations

- Moving conditional forms can remount them and lose drafts: retain stable component identity and test dirty transitions, refresh and close.
- Broad CSS selectors can affect staff: scope styles to the vendor panel and check a staff rendering explicitly.
- Moving request actions can bypass busy/dirty guards: retain the existing checks and test date-change entry/cancel alongside updates and uploads.
- Simplification can hide essential review reasons or stale warnings: keep these visible when actionable and verify representative workflow states.
- Portal layout and long tables can overflow mobile: verify real rendered panel widths and internal scrolling.

## Acceptance criteria and verification

1. Both vendor entry points show the same compact panel styling and primary-action hierarchy.
2. Allowed acknowledgement, scheduling, status updates, hold and date-change flows remain functional using existing APIs.
3. Photo upload, preview, failure/retry and required-evidence validation work without falsely reporting an update as saved.
4. Current status, last update, schedule, issued details, review reasons and history remain accessible without duplicated decorative panels.
5. Existing authorization, project scoping, stale data, dirty drafts and busy guards remain intact; staff presentation is unaffected.
6. Rendered interaction tests cover status-specific fields, date-change entry/cancel, upload states and safeguards. Reuse existing regression suites where they already verify contracts.
7. Browser QA covers desktop and narrow side panels at viewport widths 390, 768 and 1440px, keyboard operation, long content, loading/empty/error/read-only states and no page overflow.
8. Run focused frontend regression tests, frontend typecheck/build and task-scoped diff hygiene checks. Report any unrelated baseline failures separately. No live uploads or production mutations during QA.

## Open decisions

None. The query/request scope was clarified by the user as existing hold and date-change requests. The specification, task plan and Mode A execution were approved by the user. Verification evidence is recorded in the task plan.
