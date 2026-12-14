# Phase-wise purchase-order payments

Date: 2026-12-14
Status: Approved and implemented; focused verification passed (existing broader-suite failures documented in plan)

## Goal

Keep non-PMC payments simple: Procurement raises a purchase request for a scheduled phase; Super Admin views its PO and records payment of that phase's requested amount. Show completed payments and upcoming payments from the saved schedule.

## Flow

1. Each request belongs to one saved milestone, such as Advance 20%, Mobilisation 15% or Final 15%. Use its server-calculated requested amount; no amount editing or recalculation from another total.
2. Show the phase, percentage, requested amount and View purchase order button.
3. Super Admin enters only payment mode, transaction number and transaction proof, then selects Submit payment. Keep existing authorized Finance access to the same flow.
4. Record approval when needed and payment together, with automatic timestamp and actor audit. Already-approved requests only record payment. Vendor acknowledges receipt through the existing flow.
5. Show two compact read-only tables: completed payments with phase, amount, recorded date, mode, reference, proof and available acknowledgement status; upcoming payments with phase, saved percentage, remaining amount and planned date when recorded. Do not invent future dates or represent a scheduled amount as an approved payment request. Prior payments must not appear unpaid again.

## Remove from this panel

Decision dropdown, withholding input, manual date/time, reason field, historical-payment entry form, full order-detail sections and instructional paragraphs. Keep only concise validation or a specific blocker when payment genuinely cannot proceed. No extra certification or approval stages.

## Purchase-order PDF

Use the supplied Lisno PDF as a visual reference, with only available saved information: Lisno details, assigned vendor details, vendor bank account details, PO/project reference, current phase purpose, percentage and requested amount. Omit blank fields, sample values and unnecessary sections. PDF and payment must refer to the same request/order revision. Reuse existing PDF tooling and authenticated access; do not generate public bank-detail links or email the document.

## Existing behavior and implementation boundary

The current panel still has a decision selector and conditional withholding fields; its payment API requires date/reason inputs. The saved order schedule, payment history API and PDF tooling already exist. Extend these existing paths rather than introducing a new payment workflow.

User confirmed the full requested amount is paid when no deduction is recorded. Apply that default without asking for manual zero. Never erase an existing deduction, prior payment or reservation to make the button work. If an existing record conflicts with the requested amount, show one concise explanation instead of silently paying a different amount.

Trace the screenshot's lifecycle/setup blockers and remove false prerequisites for valid non-PMC phase requests. Do not auto-create unrelated inspection/completion setup or fabricate missing historical balances. Keep backend authorization, exact-money validation, duplicate-payment prevention, receipt protection and audit checks behind the simple UI.

## Scope and acceptance

- Non-PMC only; PMC/mixed flows remain unchanged.
- Phase requests use their saved schedule amount, and only the three payment inputs are editable.
- View purchase order opens the correct private PDF with available details only.
- Successful submission updates completed/upcoming tables and preserves vendor acknowledgement.
- Pending and already-approved requests work without duplicate approval/payment; failed attempts retain entered details and proof.
- Verify role/project isolation, exact amounts, history, PDF contents and desktop/mobile interactions with focused tests, typechecks/builds and synthetic browser checks.

No new dependencies unless technically necessary. No migration, live payment, deployment, commit or external communication. Preserve existing dirty work. No open product decisions.
