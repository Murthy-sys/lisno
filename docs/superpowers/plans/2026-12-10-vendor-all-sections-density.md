# Compact density across all vendor sections: task plan

Specification: [Approved vendor sections design](../specs/2026-12-10-vendor-all-sections-density-design.md).

Status: specification and task plan approved; Mode A selected. Implementation and integrity review finished; integrated automated verification passed. Browser density and workflow checks passed with the limitations recorded below.

Execution record:
- Immutable current-source snapshot: `/tmp/lisno-vendor-all-density/before/src` (includes earlier density changes).
- Baseline focused command from task 5: 13 files, 141 tests passed.
- `vendor_payments` owns payment CSS and payment-only dialog markers; `vendor_details` owns work-panel/progress/evidence styles and bounded vendor components if required; `all_vendor_qa` owns temporary actual-component fixtures/evidence. Primary owns integration and dirty shared files.

## Scope, preservation and ownership
Extend the established execution hierarchy through Payments, work-detail drawers, schedule/progress/hold forms, review/history, evidence controls and screen-only order previews. Verify existing execution/project screens retain their compact layout. Preserve data, amounts, permissions, allowed actions, uploads and print content.

Initial dirty product paths: AppShell.tsx, common-shell.css, admin-project-grid.css, knowledge-configuration-ui.css, knowledge-overview-table.css, vendorProjects.css, vendorWork.css, index.css and new workspace-density.css. Earlier specifications/plans are also untracked. Treat their current contents as baseline, inspect per-target diffs, and never revert earlier work. Primary retains ownership of dirty shared/vendorWork.css targets unless explicitly transferred after review.

Only one parent task is in progress at a time. Mode B keeps all implementation and review inline. In Mode A use the non-overlapping ownership below; never have two writers edit the same stylesheet. Primary owns the shared density contract, portal scoping, integration, documents and acceptance reconciliation.

## Dependency-ordered tasks

### 1. Inventory and capture the current vendor baseline
Owner: primary; dedicated temporary QA owner permitted in Mode A. No product edits.

- Trace vendor routes and all nested sections in the specification to actual components and final CSS selectors. Record render locations, portal boundaries, role sharing and print consumers.
- Inspect `VendorPaymentChecks`, `ExecutionDetailPanel`, `VendorProgressForm`, `VendorWorkflowSummary`, `VendorReviewContext`, `VendorWorkPhotos` and `VendorApprovedOrder`, including their confirmations and error states.
- Capture status and target diffs, then snapshot current source before writers start. Reuse the previous actual-component QA setup while replacing its baseline with this pass's current worktree.
- Extend synthetic fixtures to populated Payments, large unequal payment amounts, acknowledged/pending states, long identities, schedule/progress/hold forms, history/review, photos and order preview. Mock auth/API boundaries and storage responses; never use customer files or real writes.
- Render actual components, not generic reconstructed markup. Capture Payments and work-detail baselines at 1366×768 and 1440×900, plus 390px/768px responsive states. Record visible complete payment rows, drawer width, expanded sections, viewport landmarks, typography and control sizes.
- Run the relevant focused baseline tests and record existing failures separately.

Acceptance: AC1 baseline inventory and reproducible evidence for AC2–AC6. If a state is unavailable, resolve the fixture or report the precise missing coverage before claiming that section verified.

### 2. Compact Payments and its portal dialogs
Depends on task 1 and the shared contract below.

Owner: Payments writer. Owned paths: `frontend/src/features/vendor/vendorPaymentChecks.css`, `VendorPaymentChecks.tsx` only if needed for a vendor-specific dialog marker, and `VendorPaymentChecks.test.tsx` only for meaningful behavior/accessibility changes.

- Apply 14px section headings, 12–13px content, 12px labels/metadata and 18px summary amounts. Replace oversized metric treatments with compact summaries that grow for long currency values or unavailable states.
- Tighten disclosure/header, toolbar, cells, file metadata, status, pagination and confirmation spacing. Use intrinsic label-sized actions and 30–32px fine-pointer controls.
- Inspect payment detail, acknowledgement and receipt-preview Dialog portals. Scope any density changes to explicit vendor hooks; do not change global dialogs or financial presentation logic.
- Preserve full amounts, payer/project/order relationships, confirmation checkbox requirements, disabled/busy states, validation, receipt access and cancel behavior. No rounding/truncation of monetary values.
- Preserve 44px touch targets, 16px mobile/coarse inputs and print exclusions. Handle long labels and loading/error/empty/unavailable states without overlap or full-page blank gaps.

Acceptance: AC2 payment row improvement of at least 25% at both desktop widths; AC3–AC6 for Payments, confirmations and receipt presentation.

### 3. Compact work-detail panels, forms and evidence sections
Depends on task 1 and the settled shared contract; can run alongside task 2 in Mode A.

Owner: work-detail writer. Owned paths: `frontend/src/features/vendor/vendorWorkPanel.css`, `vendorProgressForm.css`; only if needed `VendorProgressForm.tsx`, `VendorWorkPhotos.tsx`, `VendorWorkflowSummary.tsx`, `VendorReviewContext.tsx`, `VendorApprovedOrder.tsx` and corresponding focused tests. Primary owns any required change to `ExecutionDetailPanel.tsx` or dirty `vendorWork.css`; writers request those changes rather than editing shared paths.

- Set vendor drawer titles to 18px, section/disclosure titles to 14px, body content to 12–13px and labels/metadata to 12px. Tighten header/facts/guidance/history and form spacing to the approved 8–12px rhythm.
- Reduce fine-pointer input/button/choice-row dimensions while preserving intrinsic growth and 44px touch targets. Reconcile physical/logical min-size rules so desktop and mobile computed values match the contract.
- Keep acknowledge, schedule, progress, hold/reason, completion and review actions unchanged. Preserve dirty-state protection, validation messages, button names, busy state and focus handling.
- Remove redundant nested padding around uploads, thumbnails and screen order preview. Keep evidence large enough to inspect; retain image aspect ratios, viewer access, upload failures/retries and accessible controls.
- Scope all overrides to vendor-owned wrappers, including body-portaled panels, so internal-role execution panels remain unchanged. Preserve print media and issued order values.

Acceptance: AC2 reveals at least one additional complete section/field group in the same actual work-detail fixture at both desktop sizes; AC3–AC6 for all inventoried detail/form/evidence states.

### Shared contract and safe parallel work
Use the approved execution scale: page/drawer title 18px; section title 14px; body/table/form values 12–13px; ordinary metadata/labels at least 12px; summary values 18px; desktop controls 30–32px; touch controls 44px and inputs 16px; spacing 8–12px; cells 6–8px vertically. No global scaling, new fonts, dependencies or business logic.

After task 1, Payments and work-detail writers may run concurrently on their disjoint paths. The QA owner may prepare temporary harness fixtures concurrently, but final measurements wait for integrated sources. Any common stylesheet or portal contract adjustment is coordinated through the primary agent, then communicated to both writers. Mode B performs these slices sequentially.

### 4. Reconcile all vendor sections and review
Depends on tasks 2–3 finishing.

Owner: primary; in Mode A use `integrity_reviewer` after writers finish, then integrate confirmed fixes.

- Walk the entire approved section inventory and close remaining inconsistent typography/spacing gaps. Check execution overview, project list/detail and account/navigation for regressions; do not broaden into unrelated common messaging features.
- Inspect real desktop/mobile screenshots and computed values. Compare identical populated Payments and drawer fixtures, including expansion state and width. Record measured improvements; do not hide content to force targets.
- Check long names, unequal currency values, deadlines, error messages, notes and loading/unavailable summary text. Validate contrast after font reduction and ensure no text/action clipping.
- Exercise Payments search/filter/pagination, acknowledgement validation/cancel, receipt viewing; permitted schedule/progress/hold states and mocked submissions; drawer close/focus restoration; photo viewer and synthetic upload error/retry states. Ensure no real API mutations occur.
- Check 390px and 768px coarse-pointer layouts, keyboard access and 200% native browser zoom where available. Record a reflow-equivalent substitute accurately if native zoom is unavailable.
- Compare print computed styles for approved-order content and inspect any changed vendor selector for leakage into non-vendor panels.

Acceptance: reconcile AC1–AC6 per section. Fix confirmed issues and repeat affected checks before final verification.

### 5. Final verification and handoff
Depends on review and all fixes. Owner: primary in Mode B; `verification_runner` in Mode A after review/writers finish.

- Run `cd frontend && npm test -- src/features/vendor/VendorPaymentChecks.test.tsx src/features/vendor/VendorWorkPage.test.tsx src/features/vendor/VendorProgressForm.test.tsx src/features/vendor/VendorWorkflowSummary.test.tsx src/features/vendor/VendorReviewContext.test.tsx src/features/vendor/VendorWorkPhotos.test.tsx src/features/vendor/VendorApprovedOrder.test.tsx src/features/vendor/VendorProjectsPage.test.tsx src/features/vendor/VendorProjectDetailPage.test.tsx src/features/vendor/VendorAssignmentList.test.tsx src/features/vendor/VendorExecutionSummary.test.tsx src/features/execution/ExecutionDetailPanel.vendor-project.test.tsx src/features/execution/ExecutionWorkspace.test.tsx`.
- Add focused regression tests only for changed semantic markup, workflow interaction or accessibility invariants. Use actual browser evidence for CSS density rather than assertions mirroring declarations.
- Run `cd frontend && npm run typecheck` and `cd frontend && npm run build`. Expand checks for shared behavior changes or unexplained failures; compare failures against this pass's baseline rather than assuming old suite failures explain them.
- Run `git diff --check` and `git status --short`. No lint script exists. Preserve unrelated dirty files; stop temporary QA services and keep generated artifacts outside tracked source.
- Report all covered sections, changed files, exact checks/results, before/after density evidence, artifacts and unrun checks. Do not call unrendered or partially checked sections complete.
- No dependency additions, migration, live payment acknowledgement, external communication, commit or deployment is authorized.

## Approval boundary
After task-plan approval, ask the required execution-mode question. Begin product changes only after A or B is selected for this pass.

## Integrated implementation and automated evidence

- Current-pass product changes: `vendorPaymentChecks.css`, three vendor-only Dialog class markers in `VendorPaymentChecks.tsx`, and vendor-scoped screen rules in `vendorWorkPanel.css`. No workflow/API/amount logic or dependencies changed. Earlier execution/project/shared density edits preserved.
- Integrity review found no blocking behavior or scoping issue. Corrected the payment-dialog title selector specificity; browser confirms 18px.
- Exact task 5 focused command passed: 13 files / 141 tests, matching the current-source baseline. `npm run typecheck` and `npm run build` passed. Build retains the chunk-size warning above 500 kB. `git diff --check` passed. No lint script exists.
- Payments actual-component fixture: complete rows 5 → 7 at 1366×768 (+40%) and 6 → 9 at 1440×900 (+50%); row height 109 → 79.89px. Same records and viewport.
- Drawer same-width/expansion fixture: full Last update group bottom 936.41 → 743.47px at 1366×768 and 928.31 → 749.03px at 1440×900, newly fitting completely at both sizes. At 1366, Request date change action group also newly fits (785.91 → 622.28px).
- Primary visually inspected desktop and 390px Payments/work screenshots. Mobile Payments retains intentional horizontal table scrolling; no page-level overflow. Touch inputs are 16px and controls at least 44px.
- Temporary baseline, actual-component harness, browser JSON and screenshots: `/tmp/lisno-vendor-all-density/`. Build output: ignored `frontend/dist/`. No temporary artifacts added to tracked source.
- Full frontend suite not rerun for these scoped presentation changes; no backend/OCR/data changes. No migration, production mutation, commit, push or deployment performed.

### Final browser coverage and limits
- Actual Payments: acknowledgement checkbox gating, cancel without write, mocked submission/refetch, search/filter/pagination, receipt preview and focus restoration passed. Loading, error, empty and unavailable Payments states exercised.
- Actual drawer: hold submission, schedule proposal, Client changes-requested review, expanded order/history, photo viewer and synthetic upload failure/retry/discard passed. Schedule/review rendered at 1366/390/768px. Tab remains inside the drawer; Escape restores the trigger. Actual drawer loading/error states covered.
- Payments and approved-order computed print styles match baseline. No browser page errors. The evidence image is intentionally a decoded 1×1 synthetic PNG, not a customer document.
- Existing execution/project/navigation density was preserved through unchanged source and focused tests; this pass did not repeat all earlier route screenshots. Newly visible drawer sections are full action/context groups, not additional input fields.
- Unrun: native 200% browser zoom, formal contrast audit and full printed pagination. Narrow-screen reflow was checked, not represented as native zoom. Work empty/unavailable fixture query labels did not create distinct states and are not claimed as coverage. These are verification limits, not proven regressions.
- Temporary browser/server runs closed after checks. No live writes or external actions.

### Follow-up correction: project action wrapping
User screenshot exposed View Details wrapping in the narrow project Action column. Within the approved compact-layout scope, changed only its screen CSS to `width: max-content` and `white-space: nowrap`, preserving 32px desktop/44px mobile height. Actual VendorProjectsPage browser checks at 1691/1366/390px confirm one text line, 96.28px button width and no page overflow. Focused VendorProjectsPage tests: 8 passed. Screenshots: `/tmp/lisno-execution-density/button-fix-*.png`. No full rebuild rerun for this two-property CSS correction.
