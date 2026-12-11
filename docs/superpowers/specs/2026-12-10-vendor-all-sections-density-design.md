# Consistent compact density across vendor sections

## Goal
Extend the approved compact execution design to all sections of the authenticated vendor workspace. The user explicitly requests the same change across the vendor screen, not just the execution list. Preserve the completed execution/project density work.

## Current behavior and evidence
- Vendor navigation exposes My work (`/vendor`) and All Projects (`/vendor/projects`), with project detail at `/vendor/projects/:projectId` (router and navigation tests).
- Execution, vendor project list/detail and their list states were compacted in the preceding pass. Actual execution measurements improved from 4 to 7 visible records at 1366×768; those improvements are the new baseline.
- `VendorWorkPage.tsx` also renders the permission-controlled Payments disclosure. `vendorPaymentChecks.css` retains 18px disclosure/section text, 24px summary totals, 76px metric minimums, 14px vertical cells and 40px filters.
- `ExecutionDetailPanel.tsx` composes vendor workflow actions, schedule fields, `VendorProgressForm`, `VendorWorkflowSummary`, `VendorReviewContext`, `VendorWorkPhotos`, and `VendorApprovedOrder`.
- `vendorWorkPanel.css` retains 40px controls/buttons and 14px form padding; `vendorProgressForm.css` retains 16px gaps, 18px section padding and 48px choice rows. Detail/report/review/history styles also live in vendorWork.css and shared execution styles.
- Current dirty files include all prior compact-workspace and execution-density changes and their documents. Preserve them, capture per-target diffs, and use the current worktree rather than HEAD as this pass's visual baseline.

## Scope and section inventory
1. My work: execution overview/list and its loading/error/empty/filter/pagination states, checked for consistency without undoing the completed design.
2. Payments: disclosure/header, summary strip, search/filter controls, payment rows, files/metadata, status, pagination, receipt/acknowledgement confirmation and validation states.
3. All Projects and project detail: existing compact lists, filters, summaries and related empty/error/loading states; correct only remaining inconsistencies.
4. Work-detail drawer: title/header, work identity and facts, workflow summary, current report, guidance, detail/schedule disclosures, approval/review context and activity/history.
5. Vendor actions/forms: acknowledge, propose/revise schedule, progress/completion report, hold/reason and allowed workflow actions, confirmation/footer controls and validation messages.
6. Evidence: photo/upload area, thumbnail presentation, viewer controls, failure/retry messaging and screen-only approved-order preview.

Include portals/dialogs reached by these vendor workflows. Shared components must be scoped to vendor-specific containers so other roles retain their current behavior and sizing. Account/navigation chrome already uses the shared compact design; check it for regressions, without redesigning common messaging/notification features. Public invitation/onboarding links, issued/exported documents and printed order content are excluded.

## Requirements and UX contract
Use the successful execution screen as the visual reference, not another new style system.

| Element | Desktop target |
| --- | --- |
| Page/drawer title |18px, weight 600, approximately 1.3 line-height|
| Section/disclosure heading |14px, weight 600|
| Paragraphs, form values, list/table content |12–13px, approximately 1.35–1.45 line-height|
| Field labels, metadata, table headers |12px minimum for ordinary information|
| Summary amounts/counts |18px, wrapping as required|
| Standard fine-pointer actions/inputs |30–32px minimum height; intrinsic growth for long labels|
| Section gap / panel padding |8–12px|
| List/table cell padding |6–8px vertically, 10–12px horizontally|

- Reuse compact summary strips instead of oversized cards and decorative icon containers. Never round, truncate or alter financial amounts to force a fit; use unequal amounts and long currency strings in validation.
- Remove redundant nested padding, oversized header gaps and inherited full-page minimum heights from embedded loading/error/empty states. Place errors and retry actions next to the relevant content.
- Let descriptions, reasons, validation, dates and identities wrap. Do not hide required workflow information or clamp explanations just to achieve a density target.
- Make action widths fit labels unless a full-width mobile action is beneficial. Preserve button labels, loading/disabled states, keyboard focus and focus restoration.
- Maintain 44px targets and 16px form input text on mobile/coarse-pointer devices. Reduce surrounding whitespace, not touch access. Preserve readable thumbnails and image previews rather than shrinking evidence until it cannot be assessed.
- Keep loading/unavailable metric labels and values from overlapping on narrow screens. Test counts and monetary values independently.
- Consolidate local rules where practical; avoid global font scaling, CSS zoom, root font changes, or more competing blanket overrides. Preserve existing typography families, colors and status semantics, changing text color only when reduced size requires contrast correction.
- All new density changes are screen-only. Preserve existing issued-order print rules and artifact generation.

## Recommended implementation approach
Audit actual vendor routes and composed panels, then reconcile the remaining vendor stylesheet overrides with the established execution hierarchy. Primary target styles are vendorPaymentChecks.css, vendorWorkPanel.css, vendorProgressForm.css and bounded vendorWork.css consumers. Shared execution/dialog styles should change only through vendor-specific scope; add a vendor marker only if a portal genuinely lacks one. Keep existing React components and API contracts unless a small semantic layout adjustment is necessary.

## Invariants, non-goals and impacts
Presentation only: no changes to payment acknowledgement semantics, amounts/units, uploaded files, schedules/deadlines, allowed actions, status derivation, permissions, audit history, data persistence or API contracts. Do not send messages, acknowledge real payments, upload real files, seed data or mutate production. No dependencies, deployment or migration required. Rollback must revert only this pass's changes and preserve earlier approved work.

## Acceptance and verification
- AC1: Complete the inventory above using actual vendor components/routes with synthetic API/auth fixtures. Capture before/after populated Payments and the actual work-detail drawer, plus the key form, confirmation and evidence states. Generic reconstructed markup is insufficient.
- AC2: At1366×768 and 1440×900, a populated Payments fixture shows at least 25% more complete records, and a work-detail fixture reveals at least one additional complete section/field group without scrolling. Use the same records, drawer width, expansion state and viewport; record dimensions and counts. Existing execution/project density must not regress.
- AC3: Computed typography and spacing follow the contract in every inventoried section. Verify long labels, large unequal currency amounts, dates, reasons and validation; no text/action clipping or overlapping summary states.
- AC4: At 390px and 768px coarse-pointer widths, controls remain 44px with 16px input text, no page-level overflow appears, and tables can scroll intentionally. Test loading/error/empty/unavailable states on narrow widths. Exercise native 200% browser zoom if tooling supports it; label any equivalent reflow substitute accurately.
- AC5: Exercise payment filter/pagination and confirmation validation/cancel; permitted schedule/progress/hold form states and local mocked submissions; work-detail opening/closing and focus restoration; evidence viewer/upload error or retry states with synthetic files. Preserve keyboard and accessible names. No live writes.
- AC6: Run focused existing vendor payment, work, progress, review, photo, approved-order, project and execution-detail tests, then frontend typecheck/build and diff hygiene. Compare unexpected failures to the current baseline. Check screen scoping and print computed-style parity; identify any unverified full print pagination rather than claiming it passed.

## Risks and constraints
Payment UI is financially sensitive even though this change is visual: no amount transformations or acknowledgement shortcuts. Work detail shares components with internal roles; unscoped rules can leak. Existing layering and competing logical/physical control dimensions can defeat compact sizes. Photo/evidence controls need usable previews. Dirty targets must be understood before assigning writers; baseline snapshots must include previous changes.

## Assumptions and open decisions
Interpret all vendor sections as the vendor routes and their nested workflows listed above, not all screens that happen to mention a vendor elsewhere in the application. No blocking product choice remains. Create the separate task plan only after specification approval; follow the execution-mode gate before implementation.
