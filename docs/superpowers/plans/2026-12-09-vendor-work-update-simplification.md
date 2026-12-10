# Vendor work screen simplification: implementation plan

Date: 2026-12-09
Status: Implemented and locally verified. Specification and task plan approved; Mode A selected. Not deployed.

Source of truth: [Approved specification](../specs/2026-12-09-vendor-work-update-simplification-design.md).

## Outcome and boundaries

Make `/vendor` a focused workflow: select assigned work, choose status, attach/view photos, save. Keep secondary information accessible without crowding the update form. Preserve existing evidence requirements, schedule prerequisites, PM verification, client acceptance, payments, permissions and saved history.

This is a web frontend change. No backend/API contract, database/index migration, configuration, native redesign, dependency, lockfile or deployment change is planned. Shared execution components must retain staff behavior.

## 1. Baseline and presentation contract

**Owner:** primary agent. **Dependency:** task-plan approval and execution choice.

- Capture dirty/untracked paths, relevant existing diffs and copies/hashes of untracked targets before assigning writers. Preserve previous PM, pricing and inspection changes.
- Trace `/vendor` list/detail states, existing `VendorProgressForm` upload/save behavior, authenticated media reads and payment/notices deep links. Confirm which components are actually mounted; do not redesign unused legacy components accidentally.
- Record current behavior for reportable work, schedule/acknowledgement required, hold, awaiting verification, returned work, accepted work and legacy review.
- Set the vendor-only presentation boundary: one work heading; compact list; one update form/photo area; secondary disclosures. Define component props before parallel writers start.
- Use existing styles/tokens. No new visual effects, icon library or generic card redesign.

**Evidence/files:** `VendorWorkPage.tsx`, `ExecutionWorkspace.tsx`, `ExecutionDetailPanel.tsx`, `VendorProgressForm.tsx`, `VendorWorkflowSummary.tsx`, `VendorReviewContext.tsx`, `vendorWorkflowPresentation.ts`, `vendorWorkApi.ts`, `executionApi.ts`, `VendorPaymentChecks.tsx`, `PMCounterpartPanel.tsx`.

**Acceptance:** specification criteria 1, 2, 6, 7; ownership and shared-file boundaries settled before writes.

## 2. Simplify the assigned-work entry screen

**Owner:** list/page slice. **Dependency:** phase 1.

**Files expected to change:**

- `frontend/src/features/vendor/VendorWorkPage.tsx`
- `frontend/src/features/vendor/vendorWork.css`
- `frontend/src/features/execution/ExecutionWorkspace.tsx`
- `frontend/src/features/vendor/VendorWorkPage.test.tsx`
- List-specific cases in `frontend/src/features/execution/ExecutionWorkspace.test.tsx`, integrated by the primary agent if another slice needs this test file

Put **My work** and assigned work first. Move payment checks/project notices into concise secondary sections while preserving their existing actionable content and deep-link opening. Reuse available attention data; do not introduce guessed counts.

Keep Main Line, room/project, status, actionable deadline and the relevant next action in vendor rows. Use **Update work** for reportable assignments and **View work** or the existing required action elsewhere. Remove repeated instructions, healthy connection chatter and secondary metadata from the vendor list; retain stale/offline/error signals. Keep filtering, pagination and distinct job identity.

Staff table branches must remain unchanged. Do not edit payment behavior or shared coordination logic unless a minimal presentation prop is necessary; primary owns any such integration.

**Verification:** list rendering, long names, empty/error/loading states, correct assignment opening, payment/notices access and unchanged staff rendering. Criteria 1, 6, 7.

## 3. Focus the detail and status-update flow

**Owner:** primary integration slice. **Dependency:** phase 1; integrate alongside phase 2 only with separate files.

**Files expected to change:**

- `frontend/src/features/execution/ExecutionDetailPanel.tsx`
- `frontend/src/features/vendor/VendorWorkflowSummary.tsx`
- `frontend/src/features/vendor/VendorReviewContext.tsx` only where duplicated presentation can be removed safely
- `frontend/src/features/execution/execution.css` for explicitly vendor-scoped layout
- `VendorWorkflowSummary.test.tsx`, `VendorReviewContext.test.tsx`
- Detail regression cases in `ExecutionWorkspace.test.tsx`, owned by primary

Present item/room/project, status, deadline and the applicable primary action once. Remove redundant “Go to next action” navigation when the update form is already visible. Keep the latest update concise and put detailed scope/order/schedule and older history in disclosures.

Preserve all non-reporting states: acknowledge/schedule actions, legacy review, pending PM verification, client review and returned-work instructions. Do not hide blockers or show an editable form when the server denies reporting. Completion copy must distinguish vendor submission from PM verification.

Integrate the photo component from phase 4 so reportable vendor work has one photo area rather than duplicate evidence viewers. Non-reportable vendor work must still be able to view saved photos. Staff/PM evidence views retain their existing presentation.

**Verification:** state matrix, return reasons, read-only completed/review states, dirty-close protection, issued documents/history, staff regression. Criteria 2, 4, 6, 7.

## 4. Photo-led update form

**Owner:** update/photo slice. **Dependency:** phase 1 presentation contract; phase 3 integrates its component.

**Files expected to change:**

- `frontend/src/features/vendor/VendorProgressForm.tsx`
- `frontend/src/features/vendor/vendorProgressForm.css`
- New `frontend/src/features/vendor/VendorWorkPhotos.tsx` and focused test if extracting a vendor-only gallery is cleaner than extending the shared evidence component
- New `frontend/src/features/vendor/VendorProgressForm.test.tsx` for focused upload/save behavior
- Existing `vendorWorkApi.ts`/`executionApi.ts` are reused; no duplicate API client or backend endpoint

Keep four status choices and show only the relevant fields. Preserve mandatory hold reason and current photo rules, with optional progress/completion notes. Use concise action labels and one short PM verification message for completion.

Use existing sequential automatic image uploads. Provide visible thumbnails and an accessible larger-image viewer through authenticated reads. Bound eager fetching and release object URLs on disposal, scope change and access loss. Retain image identity/current-round semantics; never substitute another assignment's photos.

Show pending/success/failure states without repeated explanatory paragraphs. Disable submission during upload; preserve notes/status after upload/save failures. Reuse idempotency and stale-version review behavior. Retry/discard applies to failed selections, not deletion of persisted evidence.

**Verification:** authenticated preview, viewer focus/keyboard close, object-URL cleanup, upload failure/retry, permission loss, unfinished-upload save prevention, stale version, double-click/retry deduplication, status-specific requirements and correct image IDs. Criteria 2–5 and 8.

## 5. Integration and integrity review

**Owner:** primary agent. **Dependency:** phases 2–4 finished.

- Reconcile shared test/style/component changes and inspect the incremental diff against the initial dirty baseline.
- Confirm only vendor branches changed in shared execution screens. Inspect query invalidation, stale-data behavior and form remounts so successful photo uploads do not discard unsaved notes.
- Verify payment acknowledgements, project notices, issued-order documents, return reasons and existing deep links remain accessible.
- Review thumbnail request count, image cleanup, session changes and privacy. Keep required errors and instructions despite shorter copy.
- In Mode A, run a read-only `integrity_reviewer` after integration, fix findings, then run `verification_runner`. In Mode B, perform equivalent review and verification inline.

**Acceptance:** all specification criteria, particularly 3–7. A newly discovered material business/API change requires updating the specification rather than silently expanding scope.

## 6. Final tests and browser QA

**Owner:** verification slice after writers finish. No production writes.

Focused commands from `frontend/` (include new photo/form tests only if created):

```text
npm test -- src/features/vendor/VendorWorkPage.test.tsx src/features/vendor/VendorWorkflowSummary.test.tsx src/features/vendor/VendorReviewContext.test.tsx src/features/vendor/vendorWorkflowPresentation.test.ts src/features/vendor/VendorPaymentChecks.test.tsx src/features/execution/ExecutionWorkspace.test.tsx
npm test -- src/features/vendor/VendorProgressForm.test.tsx src/features/vendor/VendorWorkPhotos.test.tsx
npm run typecheck
npm run build
```

Run existing assignment/live-provider regressions if their consumed behavior changes. Backend suites are not required for an unchanged backend contract; use focused backend evidence if investigation reveals a genuine contract defect, and report scope before editing it. Do not claim lint: the repository has no lint script.

Use the Playwright skill for browser checks with synthetic data and the actual vendor components, preferably the routed page. Check 390/768/1440 px, long names, scrolling, status selection, photos, keyboard focus, upload/error states, pending verification and secondary disclosures. Verify no horizontal overflow, console errors or unauthorized requests. Do not send real vendor updates or upload customer files.

Finish with `git diff --check`, `git status --short` and baseline preservation checks. Remove only task-created temporary browser fixtures/artifacts; report ignored build/log outputs. Report exact passed checks, failures, unrun checks and browser limitations. Never claim fully verified completion if required checks remain unresolved.

## Parallel execution boundaries

After the user selects Mode A, phase 1 may use bounded read-only audits. Then the list/page slice (phase 2) and update/photo slice (phase 4) may run in parallel. Primary owns detail integration, `execution.css`, shared contracts and `ExecutionWorkspace.test.tsx`; workers must not edit these shared files. Component interfaces are agreed before integration. Each worker preserves prior changes and communicates required ownership changes rather than overwriting another writer.

In Mode B, perform all work inline in the same dependency order. No implementation agents before mode selection. Keep one parent phase in progress; review and final verification run after all product writers finish.

## Rollback, risks and open decisions

Rollback is presentation-only; saved images/reports and historical decisions remain unchanged. No migration, configuration rollout or data rewrite is needed. Do not commit, push, deploy or mutate production without separate explicit authorization.

Main risks: accidental staff-screen changes through shared components, hidden mandatory actions, stale form state after auto-upload, extra image requests/object-URL leaks and loss of deep-link behavior. The tests and browser checks above cover these directly.

No unresolved business decisions remain. Both approvals and Mode A execution choice are recorded.

## Implementation evidence (2026-12-09)

Phases 1–6 finished. Mode A used separate list/page and form/photo writers, followed by integrated integrity review. Both review findings were fixed and re-reviewed: independent priority deadlines remain visible, and a server media-access denial clears every loaded thumbnail/preview and revokes object URLs.

### Changed files

- Entry/list: `frontend/src/features/vendor/VendorWorkPage.tsx`, `VendorAssignmentList.tsx`, `vendorWork.css`, and `frontend/src/features/execution/ExecutionWorkspace.tsx`.
- Update/detail: `frontend/src/features/vendor/VendorProgressForm.tsx`, `VendorWorkPhotos.tsx` (new), `VendorWorkflowSummary.tsx`, `vendorProgressForm.css`, and `frontend/src/features/execution/ExecutionDetailPanel.tsx`.
- Verification: vendor page/list/summary tests, new form/gallery tests, shared `ExecutionWorkspace.test.tsx` and `ExecutionLiveProvider.test.tsx`. The two shared tests had obsolete expectations for designer-only project progress in a PM view; assertions and missing endpoint fixtures were aligned with existing production behavior. The original Workspace test failure was reproduced from HEAD before correction.

No backend, native, database, index, configuration, dependencies or lockfiles changed. No commit, push, deployment or production mutation occurred. Initial dirty status contained only this task's untracked specification and plan; all prior application work was already in the baseline and remains preserved.

### Acceptance evidence

- Work-first entry, secondary Payments/notices, actual count disclosure, project identity and notification links: page/list regression tests.
- Status-specific requirements, hold reason, current image IDs, pending-upload save blocking, retries, retained draft/CAS/idempotency: form and page tests.
- Authenticated, bounded/lazy thumbnails, enlarged preview, keyboard focus, object-URL cleanup on scope/session/access change and server 401/403: gallery tests.
- Completion remains pending PM verification; staff actions, existing review states, details/history and dirty-close behavior: shared execution/page/review tests.
- Browser QA used actual vendor components and AuthProvider with synthetic in-memory API responses. List/detail screenshots were inspected at 390, 768 and 1440 px; no horizontal overflow after the existing drawer transition settled. Checked photo preview Escape/focus return, failed upload/retry retaining the note, required hold reason, and completion transitioning to a read-only pending-PM view with saved photos. The synthetic page intentionally had no live event connection. A harness-only favicon 404 was observed; no application runtime exception was observed.

Browser fixtures, six screenshots and task-created Playwright logs were removed after review; the task's Vite server and browser were closed. Baseline and verification logs remain under `/tmp/lisno-vendor-*`; production build outputs, if generated, remain ignored under `frontend/dist`. Live backend upload/storage, real vendor sessions, full repository suites and native builds are outside this frontend-only verification. No lint command exists.

### Final commands and results

From `frontend/`:

```text
npm test -- src/features/vendor/VendorWorkPage.test.tsx src/features/vendor/VendorWorkflowSummary.test.tsx src/features/vendor/VendorReviewContext.test.tsx src/features/vendor/vendorWorkflowPresentation.test.ts src/features/vendor/VendorPaymentChecks.test.tsx src/features/vendor/VendorAssignmentList.test.tsx src/features/vendor/VendorProgressForm.test.tsx src/features/vendor/VendorWorkPhotos.test.tsx src/features/execution/ExecutionWorkspace.test.tsx src/features/execution/ExecutionLiveProvider.test.tsx
npm test -- src/features/execution/ExecutionLiveProvider.test.tsx
npm run typecheck
npm run build
```

All 125 targeted tests covered passing: initial batch 124 passed/1 obsolete fixture failed, then the corrected LiveProvider file passed 2/2. Final typecheck and build exited 0. Build retains a large-chunk warning (main bundle 4.31 MB); bundle splitting was not part of this task. `git diff --check` exited 0 and final status contains only scoped frontend/test/doc changes. No unresolved implementation or integrity blocker remains.
