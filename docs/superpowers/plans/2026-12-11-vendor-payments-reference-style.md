# Vendor payments reference styling task plan

Status: specification and task plan approved; Mode A selected. Tasks 1–6 complete. Integrated review, browser verification and final frontend checks passed.

Source of truth: [approved specification](../specs/2026-12-11-vendor-payments-reference-style-design.md), including the user's clarification that top figures are cumulative across all projects and payment tracking remains work-order-wise.

## Fixed scope and invariants
Restyle Awarded payments and Payment checks to match the supplied reference using the existing compact vendor typography and spacing. Add four cumulative summary tiles, reference-style project headers/count badges, aligned work-order rows and consistent payment-check surfaces/table treatment. Keep Project → Work order → Main Line and all current request/receipt interactions.

- Global totals come from the awarded workspace summary; receipt totals come from the separate receipt summary. Never calculate either from a filtered receipt page.
- Project summaries include only their own unique orders. Unknown constituent amounts make that metric unknown; no partial sum presented as a total.
- Each work order retains separate amounts, milestones, reservations, receipts and exact issued-line request targets. No project-level payment action or cross-order balance transfer.
- Rings require complete, nonnegative, reconciling values and positive awarded total. No hardcoded sample amounts/dates/percentages.
- Preserve permissions, data-source validation, current revision/digest, idempotency, stale-draft checks, query invalidation and evidence access.
- No backend/API/persistence changes, dependencies, live repairs, server restarts, commits or deployment in this plan.

## Ownership and dependencies
Primary owns integration, baseline preservation, shared icon decisions, documents and final reconciliation. Only one parent stage is in progress at a time.

After Mode A is selected, two bounded frontend slices can run in parallel after the shared styling conventions are settled:
1. Awarded payments owner: `VendorAwardPayments.tsx`, `VendorAwardPaymentHierarchy.tsx`, `vendorPaymentRequests.css`, `VendorAwardPayments.test.tsx`, and any new awarded-summary component/helper and its tests. This owner may extend `vendorPaymentRequestFixtures.ts` compatibly, preserving its exports/default semantics for other consumers.
2. Payment checks owner: `VendorPaymentChecks.tsx`, `vendorPaymentChecks.css`, `VendorPaymentChecks.test.tsx`. No edits to awarded files or shared fixtures.

Existing API types and shared vendor styles remain read-only unless a narrowly justified change is assigned by primary. Any additions to `VendorExecutionIcon.tsx` belong to primary; prefer existing icons to avoid overlapping edits. Scope shared CSS selectors so Finance inbox/dialog styles and sibling vendor sections remain unaffected.

Mode B performs these same tasks inline. Do not start implementation or spawn agents before the execution-choice gate.

## 1. Capture baseline and settle presentation boundaries
Owner: primary. Depends on execution-mode selection. Acceptance: A1, A3–A6.

- Capture current dirty paths and complete per-target snapshots, including untracked files, in a task-specific temporary directory. Do not reuse the previous task's baseline as current truth.
- Inspect effective vendor font sizes, line heights, row padding, section gaps and control heights, including CSS overrides. Record representative computed values/screenshots using real components and synthetic data.
- Confirm existing icon names, query owners, grouping helpers and table/disclosure semantics before introducing components.
- Settle scoped tokens for off-white surfaces, neutral/green borders, expanded headers, green success and amber balance/pending. Preserve current font/spacing values and 32px desktop/44px touch controls.
- Choose native details or accessible row buttons for the work-order presentation; no interactive controls nested inside a summary and no invalid table markup.
- Prepare deterministic fixtures for at least two unequal projects, multiple orders in one project, repeated Main Line names and known/unknown financial states.

Deliverable: captured baseline and implementation boundaries recorded here before writers start. No financial contract changes.

## 2. Restyle awarded summary and hierarchy
Owner: awarded payments slice. Depends on task 1. Runs alongside task 3 in Mode A. Acceptance: A1–A5.

- Replace the plain summary with four compact tiles above the Awarded payments heading: Total awarded, Total paid, Total balance, Work orders.
- Render each backend summary metric independently; retain known values when another is unknown. Show an accessible dash for unknown values and one review-count notice.
- Count unique work orders across all projects. Keep global figures unchanged by expansion, selected work item or receipt-table search/filter/page changes.
- Add small paid/balance rings only for complete, valid, reconciling amounts. Use complementary rounded percentages and accessible numeric text; omit misleading rings for zero, missing, negative, unsafe or inconsistent values.
- Style project headers with leading chevron, title, work-order badge and aligned project-only totals. Show a secondary order number for single-order projects; preserve distinct rows for multiple orders.
- Present each work order in a compact aligned row with clear column headings and View details/disclosure control. Its amounts remain visible independently, and opening reveals the existing Main Line/request flow.
- Preserve Main Line grouping by stable identity within each order, exact work-item selection, next-payment amount/recipient, read-only fallback, completed status and optional details/history.
- Do not add receipt dates/status fields to order rows without a corresponding authoritative receipt source. Keep receipt history in Payment checks.
- Preserve dialog mutation behavior and cache identity; limit code movement to focused presentation components/helpers.

Focused regressions: complete/partial summaries, valid/invalid rings, distinct order count, project totals with unknown constituents, unequal work orders and identical names, expansion-independent totals, exact selected request payload, read-only fallback and stale-dialog behavior.

## 3. Restyle Payment checks
Owner: payment checks slice. Depends on task 1. Runs alongside task 2 in Mode A. Acceptance: A1, A4–A5.

- Apply the reference-inspired unified surface, compact heading/icon, three receipt-summary tiles, green table header and semantic status treatments.
- Align existing search/filter/refresh controls using the current density and responsive wrapping.
- Retain current columns, receipt metadata, evidence previews/downloads, acknowledgement/details dialogs, pagination and empty/error states.
- Keep View Details unwrapped, with enough action-column width. Preserve accessible horizontal scrolling inside the receipt table only.
- Preserve receipt-summary semantics across search/filter changes. Do not let receipt changes overwrite the awarded total/paid summary or move data between orders.
- Use scoped selectors; do not alter shared button styles, Finance screens, other vendor sections or global typography.

Focused regressions: filters/search/pagination, permission denial, receipt acknowledgement, stale/error states, exact receipt identity, details/evidence access, accessible action labels and unchanged summary values under filters.

## 4. Integrate and review
Owner: primary; independent `integrity_reviewer` in Mode A after writers finish. Depends on tasks 2–3. Acceptance: A1–A5.

- Compare both sections side by side against the reference at the same viewport, adjusting only styling within the approved compact density.
- Trace global, project, order and Main Line amounts to their intended sources; verify unique-order counting, no duplicate addition and conservative unknown propagation.
- Verify request scope, receipt identity, cumulative-versus-receipt distinction, stale-draft protection and both recipient routes.
- Check shared CSS leakage, valid disclosure/table semantics, focus order and one-line View Details.
- Inspect all changes against the fresh baseline; resolve confirmed findings before final verification. No unrelated edits or silent scope expansion.

## 5. Verify the integrated result
Owner: primary; `verification_runner` in Mode A after review fixes. Depends on task 4. Acceptance: A1–A6.

Run focused frontend regressions, then typecheck/build:
```sh
cd frontend
npm test -- src/features/vendor/VendorAwardPayments.test.tsx src/features/vendor/VendorPaymentChecks.test.tsx src/features/vendor/VendorPaymentRequestInbox.test.tsx src/features/vendor/VendorWorkPage.test.tsx
npm run typecheck
npm run build
```
Include any new helper tests. Broaden only if changed consumers or failures justify it. No lint script exists. No backend suite is needed for a frontend-only styling change with preserved contracts.

Browser verification using real components and synthetic responses at 1366, 768 and 390px plus coarse-touch mode:
- Four compact tiles, reference-style headers/badges/table, long project/order/Main Line labels and currency values.
- Two unequal projects, several orders in one project, repeated Main Line names; cumulative figures unchanged by disclosure/receipt filters.
- Complete, incomplete, zero and inconsistent totals; ring absence where required; no fabricated amounts/dates.
- Expanded work-order/Main Line actions, explicit work-item selection, both recipients, dialog closing/focus restoration, stale refresh and retained drafts.
- Payment-check acknowledgement/details/evidence/filter/search/pagination flows using synthetic endpoints only.
- Keyboard controls, visible focus, accessible unknown values, 44px touch targets and no page-level overflow; table scrolling remains usable.
- Compare computed typography and spacing to baseline and inspect sibling vendor sections for style leakage.
- Inspect screenshots as images and check browser console/network errors, distinguishing deliberate test failures.

Run repository hygiene:
```sh
git diff --check
git status --short
```
Reconcile baseline snapshots and preserve every unrelated dirty file. Keep screenshots/logs/build outputs temporary or ignored.

## 6. Handoff
Owner: primary. Depends on task 5.

Record affected files, final design decisions, exact verification results, baseline preservation and temporary evidence paths. Report unrun checks, existing build warnings and any limitations honestly. State that there were no dependencies, backend/data changes, server restarts, live payments, commits or deployment. Do not mark the redesign complete until integrated visual and interaction verification is finished.

## Execution baseline and fixed styling boundaries
Baseline captured at `/tmp/lisno-payments-style-baseline` (dirty files plus clean shared style/icon targets). Existing target changes are the approved prior payment implementation and must be preserved. Awarded payments keeps body 13px, metadata 12px, project titles 14px, heading 16px, summary values 18px (16px at existing mobile breakpoint), 10px section gap and 32px desktop controls. Payment checks keeps heading 14px, body 13px, table/metadata 12px, summary values 18px, row padding 6px 10px, toolbar gap 8px and 44px mobile controls. Existing local SVG icons are sufficient; shared icon file stays unchanged. Use scoped off-white surfaces and green/amber treatments. Awarded owner may use native project/Main Line details and an accessible order-table row button; Payment checks owner retains current table semantics. Separate backend-provided cumulative totals and receipt summary sources remain unchanged.

Baseline browser captured with both real components and synthetic API. Award heading 16px/22.4px, body 13px/18.2px, padding/gap10px. Payment checks heading14px/18.9px, cells12px/16.8px with6px10px padding, metrics18px/21.6px. Screenshot `/tmp/lisno-payments-style-qa/baseline.png`. Writers released after capture.

## Implementation evidence
Awarded slice: cumulative summary component, integer-safe presentation helpers, project aggregate headers and accessible work-order table disclosures implemented. Request dialog unchanged. Focused writer checks:20 component tests +11 helper tests passed. Payment checks slice: heading icon, compact separated receipt tiles, green table/status surface and action sizing implemented;19 tests passed, including cumulative/receipt independence under filter/search. No backend/API/shared icon edits or dependencies. Final verification will run on the integrated result after review and browser findings.

## Integrated review and browser results
Independent integrity review found no confirmed behavioral defects: global backend totals, conservative project sums, order/item request targets, percentage reconciliation, request/receipt mutations and scope isolation checked against baseline. Browser QA found and the awarded writer fixed two CSS-only issues: View Details icon stacking and an extra project expansion marker. Primary inspected the final desktop/mobile screenshots after fixes.

Browser results:30 interaction/state assertions,5 exact representative baseline style comparisons and2 mobile/touch-height checks passed at1366/768/390px. Verified cumulative/project/order separation, exact selected issued-item request payload, receipt filter independence, unknown/invalid/zero rings, keyboard, focus restoration, stale drafts and loading/error/denied states. No page overflow or JavaScript errors; network failures deliberately injected. Baseline typography values listed above match final computed values. Mobile/touch controls measured44px.

Evidence: `/tmp/lisno-payments-style-qa/refreshed-1366.png`, `refreshed-390.png`, `baseline-styles.json` and scripts/results alongside. Isolated browser/server stopped. Real components with synthetic APIs only; live authenticated data not exercised. Receipt acknowledgement/evidence download behavior covered by rendered regression suites rather than final browser flow.

## Final handoff
Implemented the approved reference styling with existing compact density. Four top metrics are cumulative across all projects. Project summaries remain organizational; each work order retains separate tracking and exact Main Line requests. Payment checks retains its own receipt summary and existing flows.

Affected existing product paths: `VendorAwardPayments.tsx`, `VendorAwardPaymentHierarchy.tsx`, `vendorPaymentRequests.css`, `VendorAwardPayments.test.tsx`, `VendorPaymentChecks.tsx`, `vendorPaymentChecks.css`, `VendorPaymentChecks.test.tsx` under `frontend/src/features/vendor/`. Added `VendorAwardPaymentSummary.tsx`, `vendorAwardPaymentPresentation.ts`, `vendorAwardPaymentPresentation.test.ts`.

Final commands/results:
- `cd frontend && npm test -- src/features/vendor/VendorAwardPayments.test.tsx src/features/vendor/vendorAwardPaymentPresentation.test.ts src/features/vendor/VendorPaymentChecks.test.tsx src/features/vendor/VendorPaymentRequestInbox.test.tsx src/features/vendor/VendorWorkPage.test.tsx`:81 tests passed across5 files.
- `cd frontend && npm run typecheck`:passed after final CSS fixes.
- `cd frontend && npm run build`:passed after final CSS fixes; existing >500kB chunk warning remains.
- `git diff --check`:passed; `git status --short`:recorded.
- Baseline reconciliation:108 snapshots checked;100 files unchanged before final document status updates. Only7 owned existing product paths and this plan changed at that point; final spec status update is also owned. API/backend/shared icons/dependencies/lockfiles unchanged.

Logs and status: `/tmp/lisno-payments-style-final-*`. Generated frontend build/cache outputs remain ignored. No full repository/backend suite or lint run (no lint script); scope is frontend-only. No dependencies, data changes, historical repairs, backend restarts, live payments, migrations, commits, deployment or external communications. The earlier stale-backend diagnostic remains outside this styling task.
