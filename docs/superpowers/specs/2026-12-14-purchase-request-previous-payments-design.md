# Minimal non-PMC purchase-request payment panel

Date: 2026-12-14
Status: Approved; implemented and verified (see task plan)

## Goal

Simplify the Super Admin and Finance purchase-request details panel to exactly the four content areas requested by the user:

1. Requested amount.
2. Previous payments as a read-only table, only when records exist.
3. Current milestone and its percentage from the approved payment schedule.
4. Payment fields and a Submit payment button.

Retain the existing Lisno theme, 60% desktop side panel, full-width mobile layout, and a compact header identifying the selected project/order/vendor. Do not add explanatory sections or repeat amounts.

## Current behavior and evidence

`PurchaseRequestReviewPanel.tsx` currently composes a summary, MilestoneRequestFacts, full PurchaseRequestSnapshot, refresh controls, notices, decision forms, payment confirmation and history. The snapshot adds vendor/client/bank details, BOQ, full schedule, terms and preparation records, making the payment panel unnecessarily long.

`PurchaseRequestFinancialFields.tsx` renders editable previous-payment amounts, historical evidence upload and confirmation. These are opening-balance reconciliation inputs, not a history list. The request panel only loads history after the selected request has paidPaise > 0, hiding earlier order payments when the current request is unpaid.

`backend/src/services/procurement-payments/history.ts` already provides authorized, paginated order-scoped payments, reversals and reconciliations. Backend projection and prepare-payment distinguish confirmed opening balances from genuinely unknown history.

## Required UI

- Requested amount: one prominent, read-only value from the backend request.
- Previous payments: query on request open, including unpaid requests. When records exist, show a compact table with date, milestone, amount, mode, transaction reference, receipt and applicable status. Scope by stable project/order/vendor identity. Mark reversals and opening records accurately; do not invent dates, references or acknowledgement. Paginate when needed. When no records exist, omit the entire section, including the empty-state paragraph.
- Current payment: show the selected milestone name and saved schedule percentage, such as Advance · 20%. Do not render the full payment schedule or recalculate the percentage from an unrelated total.
- Payment fields: read-only amount to record, payment mode, transaction number, payment date/time, receipt upload and required reason. Include only genuinely required financial inputs when missing, such as withholding. Avoid redundant amount displays when the amount to record equals the requested amount; explain a real net difference concisely.
- Primary action label: Submit payment. For a pending request it invokes the existing atomic approve-and-record operation; for an approved request it invokes record-only. Preserve existing role checks and actual action audit semantics. Existing approve-only/return/reject capabilities may remain a compact action selector within this form, with their relevant action labels and inputs; do not add separate sections for them.
- Remove the previous-payment entry form, its upload/checkbox, and its local form-validation requirement. Remove full snapshot, BOQ, commercial terms, preparation record, whole-schedule display, repeated facts, routine instructional paragraphs and always-visible refresh controls from this payment panel. Preserve those records and their existing other consumers.
- Show only actionable validation/error messages when applicable. Refresh/review controls appear only for stale/error states. After success, show a concise payment-recorded/awaiting-vendor-acknowledgement status and refresh the same table; do not duplicate a second payment-history or receipt summary.

## Financial and access constraints

Display only persisted history. Do not infer zero previous payments merely because the history table is empty. Confirmed balances allow payment without historical input. If opening history is genuinely unknown, show a concise actionable blocker and retain the existing controlled Finance reconciliation path outside this form. No automatic reconciliation or backfill is authorized.

Keep server-side snapshot/bank freshness checks even though the full snapshot is hidden. If explicit legacy bank review is required, expose only the payment-destination details and necessary confirmation within payment-related fields; never claim unseen details were reviewed. Preserve backend-authoritative amounts, integer paise, evidence protection, scope checks, CAS/idempotency, accounting limits and vendor acknowledgement.

## Scope and non-goals

Non-PMC purchase-request review for Super Admin and authorized Finance only. PMC/mixed flows, procurement request preparation, stored order documents, approval permissions, payment calculations and accounting policy are unchanged. No new dependencies, migration, live payments, deployment, commits or external messages. Preserve existing dirty work.

## Acceptance criteria

1. Normal payment panel contains only the requested four content areas and compact identifying header, with no full snapshot or unnecessary explanatory content.
2. Previous payments are read-only and tabular; an unpaid request shows earlier order payments, and the section is absent when none exist. No historical amount inputs/upload/checkbox remain.
3. Current milestone percentage and amounts match the approved saved schedule/backend response; real net differences are explicit.
4. Submit payment works for pending and already-approved requests with confirmed history, using the correct existing operation. Required current-payment fields and receipts remain validated.
5. Unknown balances, changed bank details, stale requests and insufficient access remain clearly handled without hidden form prerequisites or fabricated values.
6. History refresh, pagination, receipt access, mobile layout, keyboard navigation, focus and error/loading states work. No cross-order/project data leakage or duplicate payment display.
7. PMC behavior and financial safeguards remain intact.

## Verification and risks

Focus rendered tests on absent unwanted sections, all four desired areas, unpaid requests with prior history, no-history omission, exact percentage/amount, both actor audiences and both submission modes. Include stale/bank/unknown-history states and scope isolation. Run frontend typecheck/build and focused regressions; backend tests if contract or readiness handling changes. Verify desktop/mobile using synthetic browser data, then diff hygiene.

Main risks are retaining hidden opening-form validation after removing fields, implying bank review without presenting required destination details, and weakening financial checks to enable a button. Extend existing components/APIs with a compact presentation mode rather than duplicate payment logic.

## Open decisions

None. This revision replaces the earlier list-only scope with the user's explicit minimal-panel requirement. The existing repository specification, task-plan and execution-choice gates apply before implementation.
