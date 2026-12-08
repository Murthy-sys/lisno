# PMC client payment form for issued orders

Status: Implemented in Mode A; integrated focused verification passed. See task plan for evidence and limits.
Date: 2026-12-07

## Goal
Let the client enter payment details directly under each issued PMC Main Line/order and submit the receipt to its assigned vendor for acknowledgement, including when Procurement has not created a separate payment request.

## Evidence and cause
- ClientPaymentPanels.tsx renders receipt editors only for existing payment requests. An issued order with zero requests displays “No payment requests for this order yet.”
- pmc-client-payments.service.ts request() permits only Procurement. submit() requires an existing request and its approved/current state.
- pmc-payment-notifications.service.ts already sends a submitted-receipt notification to the active vendor identity linked to the request vendor ID.
- vendor-payment-checks.service.ts already exposes these receipts for vendor acknowledgement.
- The prior panel implementation therefore did not cover the reported issued-order/no-request case. This is a focused correction, with no unrelated UI changes.

## Required behavior
1. Within each issued PMC order show a payment form containing approved milestone selection, amount paid, payment date, payment mode, transaction reference and receipt upload. Display the assigned vendor and remaining payable amount from the server.
2. The client can submit without first asking Procurement to create a request. Submission against a client-approved issued award is the client's explicit payment confirmation; no additional internal approval is introduced.
3. Use existing request/receipt records and vendor acknowledgement flow. Resolve an existing compatible request when possible; otherwise create the minimum milestone payment context and receipt atomically on submission. Never create payment records during a GET or merely opening the form.
4. Existing explicitly rejected requests must not be silently approved or bypassed. Preserve existing explicit decision requirements for incompatible/pending historical requests and explain the blocker clearly.
5. Receipt submission creates the assigned vendor's pending payment-check action and in-app notification. Vendor acknowledgement marks it confirmed; submission alone is not confirmation of receipt.
6. Keep vendor identity derived from the issued order. Do not allow the client to select or supply a different payee. Different orders remain independent even for the same vendor. Shared orders appear once.
7. Continue supporting existing Procurement-created requests and receipts. Do not duplicate obligations, payment forms, paid totals or notification delivery on retries.

## API, permissions and financial invariants
- Add a narrowly scoped client order/milestone receipt submission endpoint and expose server-resolved eligible milestone balances for the form. Synchronize route authorization registry, runtime validation, API types and OpenAPI.
- Only the linked project client can submit; only the issued order's linked vendor can acknowledge/view private receipt evidence. Keep existing identity ambiguity handling explicit.
- Reuse approved issued-order amounts, integer paise, milestone caps, pending-receipt reservations, GST and existing allocation rules. No pricing or fee calculation changes.
- Validate source digest and revision at submission; stale, cancelled or incompatible orders fail explicitly. Preserve induction/design/award requirements applicable to the issued source.
- Atomic context/receipt creation, concurrency control, idempotency, audit, duplicate transaction/file checks and compensating upload cleanup are required.
- Vendor payment checks and notification must reference the exact request, receipt, project, order and vendor. No email sending or live financial actions during implementation/testing.

## Scope and non-goals
Changes limited to this client payment entry gap, supporting backend contract and focused regressions. Preserve Non-PMC Lisno collection, existing payment calculations, vendor acknowledgement rules and unrelated screens. No migration, backfill, restart, deployment, new dependency or live payment submission.

## Acceptance and verification
- An issued client-approved PMC order with no requests presents the form; successful submit produces exactly one receipt and matching vendor pending action/notification.
- Two unequal orders with different vendors route to the correct vendor; same-vendor orders retain separate forms/history.
- Existing requests are reused safely with no duplicate payable or approval bypass; partial payments and pending acknowledgement are included in remaining-balance validation.
- Retry/concurrent submit does not double-create context, receipt or notification; stale revision, overpayment, foreign client/vendor and duplicate transaction are rejected.
- Failed submit preserves form inputs; upload failures leave no orphaned persisted receipt/context.
- Verify replica-set financial/identity tests, frontend form and refresh interactions, typechecks/builds and desktop/mobile rendered checks.

## Risks, compatibility and rollback
Main risks are duplicate milestone reservation, wrong recipient, accidental approval bypass and concurrent overpayment. Reuse current ledger/request semantics and scope all joins by stable IDs. Historical data is retained unchanged; code-only rollback must not delete submitted receipts. Full large-project performance work is outside scope.

## Assumptions and open decisions
The payment schedule already approved by the client is authoritative for the new direct-entry case. The form records a payment made outside Lisno; it does not initiate a bank transfer. No further product choice is needed for specification approval.
