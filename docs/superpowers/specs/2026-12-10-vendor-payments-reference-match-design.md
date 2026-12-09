# Vendor Payments reference styling

Status: Approved on 10 December 2026. Task plan approved and Mode A selected; implemented and locally verified. Not deployed.

## Goal and visual direction

Restyle the current Payments section (image 2) to follow image 1. Retain the user's compact font and spacing instruction from the execution-screen redesign. Image 1 governs the composition and visual treatment; its large screenshot typography is not copied literally.

Use a pale teal Payments disclosure header with a payment icon, a Payment Checks introduction beside three summary tiles, a search/filter/refresh toolbar, a six-column payment table and a compact pagination footer. Reuse the existing typeface, restrained teal actions, inline SVG icon approach and reference-screen tokens. No new icon dependency, decorative animation or large empty spaces.

## Current behavior and evidence

- `frontend/src/features/vendor/VendorWorkPage.tsx` wraps `VendorPaymentChecks` in a plain Payments disclosure, gated by `vendor.payments.read`.
- `VendorPaymentChecks.tsx` renders five columns, combining status and action. It has server-side status filtering and pagination but no search, aggregate tiles or read-only View Details action for acknowledged rows.
- `vendorPaymentChecksApi.ts` and `backend/src/contracts/vendor-payment-checks.ts` expose items, total, limit and offset only. Payment rows provide project/order labels, payment metadata and protected receipt evidence, but no project thumbnail.
- `backend/src/services/vendor-payment-checks.service.ts` assembles authorized PMC and Lisno rows within a transaction, filters and orders before pagination. This is the appropriate place for search and complete-list summary values; summing the visible page would be misleading.
- Receipt viewing, acknowledgements, actor-specific query keys, stale-data guards, idempotency and source-specific permissions already exist and must be preserved.

## Scope and requirements

1. Style only the vendor Payments section and its supporting read contract. Preserve the completed execution-list redesign and all existing dirty/untracked work.
2. Compact typography: 18px section headings, 12–14px body/control/table labels, summary values no larger than 24px. Use practical controls, tight row padding and consistent small gaps; do not enlarge text at wide breakpoints.
3. Add summary tiles labelled Total Amount, Acknowledged and Pending. Proposed definition for approval: aggregate the complete authorized list before search/status filtering; Total Amount includes rows with current status pending or acknowledged, excluding reversed/unavailable records; counts use those same exact current statuses. Amounts remain integer paise until existing display formatting. These are receipt summaries, not outstanding balances or Finance ledger totals. Explain the amount scope in accessible supporting text. Never hardcode screenshot amounts/counts or derive totals from one page.
4. Add server-side, case-insensitive literal search by project name, order/PO number and payment reference. Combine with the existing status filter before pagination, resetting offset on changes. Preserve existing status-filter semantics and stable recorded-date ordering.
5. Separate columns: Project / Order, Paid By, Payment Details, Amount, Status, Action. Show milestone badges, payer/source labels, actual payment date/method/reference, protected transaction evidence and status/acknowledgement date. Preserve blockers and reversed/unavailable states.
6. Use an outlined View Details action for read-only review of a payment's existing metadata, milestones and authenticated evidence. Eligible pending rows retain the explicit confirmation flow; viewing details never acknowledges a receipt. Keep source-specific permission and stale/refresh protections intact.
7. The supplied reference includes a project photograph, but the current payment contract has no authorized project image. Use a restrained project/order icon in that position, not a stock photo, receipt thumbnail or invented project asset. Introducing a new project-image pipeline is outside scope.
8. Footer shows the filtered payment count, current page/total pages and Previous/Next controls. Handle singular/plural and zero results correctly. Maintain selected-dialog safeguards while changing filters/pages.
9. Loading, unavailable summary, errors, access-denied, empty and refresh states remain explicit. Missing optional summary in an older server response displays Unavailable, never zero. Clear cached protected content on identity/access mismatch as currently enforced.
10. Responsive layout: stack introduction/summary and wrap toolbar where needed; retain all table columns via an accessible horizontal region on narrow screens. No whole-page overflow. Native disclosure, keyboard focus, labelled search/filter and dialog focus behavior remain operable.

## API, data and compatibility

Extend the existing GET `/vendor/payment-checks` query with optional bounded search and its response with an optional summary object (`totalAmountPaise`, `acknowledged`, `pending`). Update runtime query validation, frontend types/query keys and OpenAPI inventory together. Preserve existing callers when search is omitted. Summary is computed only after existing vendor ownership/source checks within the same read transaction. Do not add a new endpoint or change acknowledgement/evidence APIs.

No persistence schema, index, data migration, Finance calculation, PMC workflow, payment issuance or approval change. Native consumers, if any, must tolerate additive fields; inspect actual consumers before implementation. Deploying an older backend with new search controls is not a supported rollout order: additive backend read support should precede the frontend in any separately authorized deployment.

## Expected affected areas

- Frontend: `VendorPaymentChecks.tsx`, `vendorPaymentChecks.css`, `vendorPaymentChecksApi.ts`, `VendorPaymentChecks.test.tsx`, Payments wrapper in `VendorWorkPage.tsx` and its test. Reuse/extend vendor SVG icons only where needed; keep CSS scoped to Payments.
- Backend: vendor-payment-checks contract, domain query validation, list service, relevant OpenAPI definitions and focused unit/replica-set tests. Route authorization operations and mutation services remain unchanged.
- Documentation: this specification, followed by a separate task plan only after approval.

## Invariants, risks and rollback

- Never mix vendors, double-count reversed/replaced payments or present a page subtotal as a complete total. Cover asymmetric vendors and unequal amounts across more than one page.
- Status histories may retain acknowledgedAt after reversal; summary counts must use current status rather than the historical timestamp. Preserve existing filter behavior separately.
- Search must be literal, bounded and applied only to authorized rows. Do not fetch all pages into the browser to simulate summaries/search.
- Preserve receipt authentication, blob URL cleanup, CAS/version inputs, idempotency, mutation fencing, explicit confirmation and invalidation of both PMC/payment queries after acknowledgement.
- Read-only details can become stale; disable protected actions/evidence on failed refresh or lost access. Do not reuse a confirmation dialog in a way that enables acknowledgement for read-only rows.
- No database rollback needed. Revert only this change's incremental application edits if necessary, retaining the pre-existing dirty baseline. No commits, deployment, production mutations or external messages are authorized.

## Acceptance and verification

- Image 2 follows image 1's hierarchy, teal disclosure, summary composition, toolbar, badges, separate action column and footer using compact type and spacing.
- Genuine server summaries reconcile across unequal PMC/Lisno receipts, multiple pages, reversed/unavailable rows and vendor identities. Search finds matches beyond page one and resets pagination.
- View Details, pending acknowledgement, receipt preview/download, refresh, status filtering and pagination work with their existing access/staleness protections.
- Rendered tests cover loading/empty/error/denied states, missing additive fields, keyboard interactions, read-only details and mutation safeguards.
- Run relevant frontend tests/typecheck/build, backend focused tests/typecheck/build and isolated replica-set coverage for the changed read transaction. Inspect actual rendered screenshots at 390, 768, 1440 and a wide desktop viewport. Run `git diff --check` and compare the preserved worktree baseline.

## Assumptions and open decisions

Image 1 is the desired reference, image 2 the current implementation. Compact sizing remains required. The aggregate definition and neutral project icon above are explicit proposed decisions included in this specification approval; no screenshot data or image availability is assumed. No other business decisions are currently identified.
