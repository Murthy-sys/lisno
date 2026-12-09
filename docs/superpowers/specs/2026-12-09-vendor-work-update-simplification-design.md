# Simplify vendor work updates and photos

Date: 2026-12-09
Status: Approved. Implementation authorized after task-plan approval and Mode A selection.

## Goal

Give vendors a focused screen for finding assigned work, updating its status and attaching/viewing work photos. Remove repetitive explanations and secondary information from the primary flow while preserving required actions, evidence rules and completion verification.

## Current behavior and evidence

- `/vendor` renders `frontend/src/features/vendor/VendorWorkPage.tsx`. A descriptive page header, payment checks and project notices precede the assigned-work workspace.
- `features/execution/ExecutionWorkspace.tsx` serves both vendor and staff views. The vendor table exposes multiple metadata lines per row, reporting/scheduling details and repeated workflow explanations.
- `features/execution/ExecutionDetailPanel.tsx` renders item/project identity, priority facts, refresh controls, `VendorWorkflowSummary`, review context, the update form and further details/history. Some information is useful but competes with updating work.
- `features/vendor/VendorProgressForm.tsx` already supports Started working, In progress, On hold and Completed. It has automatic image upload, retry, failed-upload discard, a hold reason, optional progress/completion notes and version/idempotency checks. These should be reused, not replaced with a second workflow.
- `ExecutionEvidence` currently presents photos as numbered “View photo” buttons and loads one authenticated image at a time. The update form adds separate photo headings and explanations around that viewer.
- `VendorWorkflowSummary.tsx` repeats stage guidance, “Go to next action,” the latest report and workflow activity. The direct update form can make that navigation prompt unnecessary for reportable work.

## Scope and assumptions

The target is the authenticated **web vendor Assigned work screen (`/vendor`) and its work-detail panel**. This is a focused vendor presentation and interaction change. Shared components may be extended through explicit vendor-only variants; staff/PM/Procurement screens retain their current behavior.

Native vendor redesign, bidding, onboarding, payment logic, new backend workflows and changes to inspection reminders are out of scope. All existing dirty/untracked work, especially the completed inspection and PM Site changes, must be preserved.

No business rule change is inferred from “proper update flow with images.” Preserve the existing backend requirements for photos, allowed statuses, schedule prerequisites and PM verification. Do not introduce a fresh-photo-per-update requirement or remove an existing evidence requirement.

## Proposed screen and interaction

### 1. Assigned work first

Use one short page heading, **My work**. Present the work list before secondary sections. Keep search/filter controls only where they help locate assignments and preserve the existing pagination.

Each work row should make these facts easy to identify:

- Main Line item and room, with project identity sufficient to distinguish similar jobs.
- Current work status.
- The actionable deadline, when one exists; make an overdue obligation visible.
- A clear action: **Update work** when reporting is allowed, otherwise **View work** or the applicable existing next action.

Move order revision, detailed source/configuration information, extra workflow ownership labels and non-actionable scheduling facts into work details. Keep critical warnings visible when they prevent action. Avoid showing vendor identity repeatedly to the logged-in vendor.

Payment checks and project notices remain reachable in concise secondary disclosures below the work list. Do not delete acknowledgements or pending notices; retain existing deep-link opening behavior. Important actionable payment/notices indicators should remain visible when the existing response supplies them, without inventing counts or state.

### 2. One focused work update

Open the existing work-detail panel with Main Line, room, project, current status and relevant due date. Show the primary update control near the top instead of a second workflow tutorial or “Go to next action” button.

Use the existing four simple status choices:

| Choice | Required visible input | Primary button |
| --- | --- | --- |
| Started working | Existing start prerequisites only | Start work |
| In progress | Photos according to existing rules; optional note | Save update |
| On hold | Hold reason | Save hold |
| Completed | Photos according to existing rules; optional note | Submit completion |

Show the short completion consequence only for that action: **Sent to PM for verification.** After successful submission, display **Awaiting PM verification** rather than implying that the work is approved. Retain PM/client return reasons prominently when the vendor must correct something.

If reporting is unavailable because an existing schedule/acknowledgement/review step is required, surface that existing action with one concise reason. Do not hide required setup or strand legacy assignments by forcing every state into the report form.

### 3. Photos within the update flow

Keep a single **Photos** area beside/below the selected update inputs. Provide an obvious **Add photos** action with the existing supported JPEG/PNG/WebP formats. A vendor can add photos sequentially using the existing upload endpoint; multiple simultaneous uploads are not required by this scope.

Replace the numbered text-only photo controls in the vendor flow with compact thumbnail previews and an accessible larger-image viewer. Use authenticated existing media reads; do not introduce public URLs. Load previews conservatively as their section becomes visible and release object URLs when the assignment changes, access is lost or the component unmounts.

Show upload progress/loading, retry or discard for a failed selection, and a concise attached state. Never show an image as saved before the server confirms it. Disable status submission while an upload is pending. Keep selected status, notes and hold reason if uploading/saving fails. Preserve the existing current-round image selection and evidence identity in the submitted command.

“Discard” removes only a failed/unsaved selection. Do not add deletion of persisted historical evidence without a separately approved requirement.

### 4. Secondary information on demand

Keep one compact latest-update summary. Put older activity, detailed schedule/order information and issued scope in clearly labelled disclosures. Keep existing access to issued order documents and workflow history.

Remove redundant instructions, duplicate headings/status explanations and raw internal terms from the normal vendor flow. Do not suppress real permission errors, upload failures, stale-version warnings, required consent/terms, or reasons blocking an action. Healthy connection/debug-like reporting need not occupy a prominent control; offline/reconnecting/stale states remain visible when they affect saving.

## Engineering and UX constraints

- Reuse current React/TanStack Query APIs, status presentation helpers, evidence storage and design tokens. No new dependency is expected.
- Keep the existing save/upload idempotency, server version checks, source identity, authorization, query invalidation and unsaved-draft navigation guards.
- Do not calculate or manufacture workflow progress, deadlines, verification or payment state in the browser.
- Vendor-specific styling must not alter PM monitoring or staff evidence views. Prefer a vendor presentation option over duplicating shared business logic.
- Use the established restrained colors, typography and borders. No decorative gradients, new icon library, shadows, animation, card grids or unrelated visual effects.
- Support narrow mobile web layouts, long item/project names, keyboard navigation, labelled status radios, meaningful photo alternative text, focus restoration and announced upload/save state. Retain loading, empty, denied, unavailable and retry states.

## Relevant affected areas

Expected frontend areas: `VendorWorkPage.tsx`, `VendorProgressForm.tsx`, `VendorWorkflowSummary.tsx`, `VendorReviewContext.tsx` where duplicate presentation occurs, `vendorWork.css`, `vendorProgressForm.css`, and vendor-specific branches of `ExecutionWorkspace.tsx`, `ExecutionDetailPanel.tsx`, `execution.css`. Extend existing tests in the vendor/execution features; preserve `VendorApprovedOrder`, payment and coordination contracts. Exact task ownership and implementation sequence belong in the separate task plan after approval.

## Risks and compatibility

Shared execution components can regress staff views if changes are not explicitly vendor-scoped. Moving secondary sections can conceal required actions or break notification links; test those paths. Image previews can increase requests/memory; reuse authenticated reads, bound eager loading and clean object URLs. Automatic refresh during upload can stale a draft; preserve existing version review behavior rather than auto-accepting changed work.

No database migration, configuration change or backend contract change is planned. Rollback is a frontend presentation rollback without changing saved reports/images or verification history. No deployment, production mutation, commits or cleanup of existing work is authorized by spec approval.

## Acceptance criteria and verification

1. A vendor can find a Main Line and open its update action without navigating unrelated payment/notices content.
2. Each status shows only its relevant inputs; all existing schedule and role gates remain effective.
3. Photo upload, thumbnail viewing, larger preview, failure/retry and status saving work on the correct assignment/current round. Saving cannot race an unfinished upload.
4. Hold reason and existing photo requirements remain enforced. Completion still goes to PM verification and preserves client acceptance behavior.
5. Notes/status survive network errors and stale-version responses. Duplicate clicks/retries do not duplicate reports or uploaded evidence.
6. Required notices, payments, issued orders, return reasons and history remain accessible; relevant existing deep links still open their destination.
7. Repeated guidance and redundant vendor-only metadata are removed from the normal flow. Staff/PM execution views remain unchanged.
8. Rendered tests cover all four status choices, unavailable/awaiting-verification states, uploads, errors and permissions. Browser checks at 390/768/1440 px cover the real vendor flow with synthetic data, keyboard access and image presentation.
9. Frontend typecheck/build and focused vendor/execution regressions pass; any broader existing failures are reported separately. Repository preservation and `git diff --check` are verified.

## Open decisions

No blocking business decision is required for this presentation scope. Approval confirms `/vendor` web is the intended screen and that existing photo/verification requirements remain unchanged. If a different vendor screen is intended, identify it before the task plan is prepared.
