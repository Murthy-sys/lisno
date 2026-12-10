# Vendor View Work panel usability implementation plan

Date: 2026-12-10
Status: Completed; approved Mode A implementation and verification passed

## Authority and scope

The user approved the [specification](../specs/2026-12-10-vendor-work-panel-usability-design.md). The task plan and Mode A execution were subsequently approved.

Vendor presentation only, from My work and All Projects. Queries mean existing hold and date-change requests. Preserve backend contracts, staff UI, permissions, assignment identity, evidence requirements and all earlier dirty/untracked work. No dependency, lockfile, database, configuration or native changes. No deployment, commits or live uploads.

Execution mode is chosen only after this plan is approved. Maintain one parent task in progress. In Mode A, use the non-overlapping ownership below; in Mode B, perform the same steps inline.

## 1. Establish baseline and integration boundaries

Owner: primary agent. Dependencies: implementation authorization and execution-mode choice.

- Refresh the initial dirty-path inventory recorded at `/tmp/lisno-panel-initial-status.txt`; capture existing diffs and copies of every target before editing. Understand prior changes before assigning a dirty file.
- Read the panel, vendor subcomponents, ContextPanel behavior, existing styles and focused tests. Record current action gates and DOM/state ownership for dirty drafts, uploads, schedule editing and legacy review.
- Agree on vendor-only CSS hooks and component interfaces before parallel writers start. Keep API payloads, query keys and existing invalidations unchanged.
- Confirm the current reference tokens and styles used by My work and All Projects. The portaled panel must define or inherit them explicitly within its vendor scope.

Acceptance: baseline is recoverable without resetting unrelated work; all writers know exact ownership and invariants. Traces specification criteria 1 and 5.

## 2. Arrange the vendor panel around the primary action

Owner: primary agent, exclusively.

Files:
- `frontend/src/features/execution/ExecutionDetailPanel.tsx`
- `frontend/src/features/execution/ExecutionDetailPanel.vendor-project.test.tsx`
- `frontend/src/features/execution/ExecutionWorkspace.test.tsx`

Dependencies: step 1 and agreed child-component interfaces.

- Keep context/status and refresh compact; render the existing permitted action before secondary details.
- Position Request date change beside the relevant action area and place its existing form there when opened. Preserve busy/dirty restrictions, cancellation and version handling.
- Keep report form identity stable across refresh and disclosure changes. Do not move a mounted dirty form into a changing conditional subtree without preserving its state.
- Order secondary last-update, details/schedule, approved order and history consistently. Keep required review reasons and stale/error warnings visible.
- Preserve staff and manager-monitoring branches, legacy review behavior, project-scoped queries, access denial and close/focus guards.
- Import the dedicated vendor panel stylesheet once through the panel or its vendor presentation boundary.

Verification: rendered tests for both entry-point scopes, primary actions, date-change entry/cancel, dirty update protection, refresh failure, assignment mismatch and a staff rendering. Traces criteria 1, 2, 4, 5 and 6.

## 3. Refine vendor update and supporting content

Owner: frontend implementation slice, exclusively in Mode A; primary inline in Mode B.

Files:
- `frontend/src/features/vendor/VendorProgressForm.tsx`
- `frontend/src/features/vendor/VendorProgressForm.test.tsx`
- `frontend/src/features/vendor/VendorWorkflowSummary.tsx`
- `frontend/src/features/vendor/VendorWorkflowSummary.test.tsx`
- `frontend/src/features/vendor/VendorReviewContext.tsx`
- `frontend/src/features/vendor/VendorReviewContext.test.tsx`
- `frontend/src/features/vendor/VendorWorkPhotos.tsx`
- `frontend/src/features/vendor/VendorWorkPhotos.test.tsx`
- `frontend/src/features/vendor/VendorApprovedOrder.tsx`

Dependencies: step 1. May run alongside step 2 after interfaces are agreed. Modify supporting files only where necessary; do not churn all listed files.

- Present compact status radio choices, conditional fields, photos and one status-specific submit action as a coherent update form.
- Preserve immediate single-file upload, authenticated previews, failure/retry/discard and evidence validation. Explicitly distinguish photo upload success from report submission success.
- Keep last report and review context concise without dropping saved reasons or important states. If separating stage summary and last report requires an optional presentation prop, agree it with the primary before implementation and preserve defaults for other consumers.
- Add structural classes for consistent disclosure and issued-detail styling, retaining read-only order facts and print behavior.
- Preserve accessible names, existing action permission checks and backend-derived values.

Verification: status-specific fields and action labels, hold reason, completion evidence, pending upload, retry/discard, stale conflicts and review identity checks. Traces criteria 2–6.

## 4. Apply consistent compact vendor panel styling

Owner: styling slice, exclusively in Mode A; primary inline in Mode B.

Files:
- New `frontend/src/features/vendor/vendorWorkPanel.css`
- `frontend/src/features/vendor/vendorProgressForm.css` only if necessary, with all changes scoped to the vendor panel.

Read-only references: `vendorWork.css`, `vendorProjects.css`, `vendorPaymentChecks.css`, shared execution and ContextPanel styles.

Dependencies: step 1 and agreed structural hooks. May run alongside steps 2 and 3; final adjustments require integrated markup.

- Scope every rule to the vendor side panel. Reuse reference colors, existing font family, control treatment and table/disclosure presentation without editing shared defaults.
- Use title 18–20px, section headings 14–16px, body 13–14px and metadata 12px; compact 8–16px spacing where appropriate.
- Make radio rows, forms and actions adapt to narrow panels. Wrap long text, constrain grid children and keep table scrolling internal.
- Preserve visible keyboard focus, meaningful selected states, readable errors and usable touch controls. Avoid new shadows, gradients, animations or icon dependencies.

Verification: integrated browser inspection at 390, 768 and 1440px; no portal overflow or staff style leakage. Traces criteria 1, 4, 5 and 7.

## 5. Integrate and review

Owner: primary; independent integrity reviewer in Mode A after writers finish.

Dependencies: steps 2–4 complete.

- Reconcile markup, prop contracts and styles, inspect only the task-added diff against the captured baseline, and resolve duplicated sections or inconsistent action placement.
- Review dirty/busy handling, stale-version behavior, upload/update separation, project identity and unchanged staff behavior.
- Confirm no mutation semantics, API types or financial/workflow values changed. Verify no unintended global CSS selectors or other-screen changes.
- Fix confirmed findings before final verification. Do not run final checks against concurrently changing files.

Acceptance: all specification criteria have an implementation or explicit verification case; no unresolved functional review finding.

## 6. Verify integrated result and hand off

Owner: verification runner in Mode A; primary inline in Mode B. Primary owns any corrective edits and final reconciliation.

Dependencies: step 5 complete.

Focused regression command from `frontend/`:

```sh
npm test -- src/features/execution/ExecutionDetailPanel.vendor-project.test.tsx src/features/execution/ExecutionWorkspace.test.tsx src/features/vendor/VendorProgressForm.test.tsx src/features/vendor/VendorWorkflowSummary.test.tsx src/features/vendor/VendorReviewContext.test.tsx src/features/vendor/VendorWorkPhotos.test.tsx src/features/vendor/VendorWorkPage.test.tsx src/features/vendor/VendorProjectDetailPage.test.tsx
npm run typecheck
npm run build
```

Browser verification uses synthetic or mocked data, never live customer updates:
- My work and All Projects View Work entry points.
- Acknowledgement/schedule, in-progress, hold, completion, review-pending and read-only states.
- Photo selection/upload progress/failure/retry, status submission and date-change cancellation.
- Dirty close protection, refresh/stale error handling and access denial.
- Keyboard focus/close/disclosures and long labels, notes and tables at 390, 768 and 1440px.
- Staff panel spot-check and no new console errors or unintended requests.

Repository checks: `git diff --check`, `git status --short`, and baseline comparison to identify out-of-scope changes. Distinguish pre-existing failures from this task. No lint claim: this repository has no lint script.

Remove only task-created disposable QA artifacts; preserve all pre-existing outputs. Report temporary artifact paths, checks and outcomes, remaining limitations and that deployment was not performed. Rollback, if necessary, removes only task-added changes using the baseline, never a whole-file reset.

## Sequence and parallel boundaries

Step 1 → steps 2/3/4 with agreed interfaces → step 5 → step 6.

The primary alone owns the shared ExecutionDetailPanel and integration tests. One writer owns vendor component TSX/tests; a separate writer owns the two CSS paths. Neither writer edits the other's files or the shared panel. In Mode A these are the only concurrent implementation slices; review and final verification follow sequentially. All agents must preserve others' edits and report any needed ownership expansion before making it.

## Remaining decisions

No unresolved business decisions. All approval gates are complete; implementation remained within vendor presentation scope.

## Implementation and verification record

- Implemented the vendor-only action-first layout in `ExecutionDetailPanel.tsx`: status action and date-change form precede last report and details; staff form placement remains unchanged. Draft/busy safeguards and API payloads are preserved.
- Split vendor workflow stage/report presentation; refined update/photo feedback; made Approved purchase order a separate lazy disclosure. Added the scoped `vendorWorkPanel.css`; shared component defaults were not edited.
- Added/updated panel, progress, workflow-summary, approved-order and VendorWorkPage regressions. Review identified cached order-number exposure after an access-denied refresh; fixed and covered by a successful-load then 403-refresh test. Reviewer confirmed resolution with no remaining findings.
- Final focused command in step 6 plus `src/features/vendor/VendorApprovedOrder.test.tsx`: **97 tests passed across 9 files**. `npm run typecheck`: passed. `npm run build`: passed, including final stylesheet import ordering. Existing large-bundle warning remains (main bundle approximately 4,335 kB).
- `git diff --check`: passed. Prior target contents are retained under `/tmp/lisno-panel-baseline`; initial worktree inventories are under `/tmp/lisno-panel-initial-status.txt` and `/tmp/lisno-panel-before-implementation.txt`.
- Browser inspection at 390, 768 and 1440px confirmed compact typography and no page/panel overflow. Checked date-change cancel without commands, dirty hold/update protection, discard/keep-editing, keyboard disclosure, refresh failure retaining notes while blocking save, and review-pending read-only state. Synthetic data only.
- Logs: `/tmp/lisno-panel-final-{tests,typecheck,build,diff-check,status}.log`. Build generated ignored `frontend/dist/` output.
- Backend/native/full repository suites were not run because this change is confined to vendor frontend presentation. No dependencies, migrations, database writes, commits, pushes or deployment were performed.

- Final browser report: `/tmp/lisno-panel-visual-qa.txt`. Staff presentation and both vendor panel scopes checked; simulated photo preview and update submission passed. Temporary harness/screenshots were removed and QA browser/server stopped. Full route navigation and real backend/storage integration were not exercised in this task.
