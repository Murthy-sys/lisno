# Vendor cumulative paid and balance coverage

Status: approved; Mode A implementation and integrated verification complete.

## Goal
Keep confirmed cumulative paid information visible in the top Vendor Payments summary even when some work orders need payment review. Also show the remaining awarded amount against those confirmed payments, clearly identifying when reconciliation is incomplete. Preserve the current compact design and separate work-order accounting.

## Current behavior and evidence
- The supplied screenshot shows Total awarded ₹2,12,652; one order has Paid ₹37,760 and Balance ₹1,51,040; another has Paid ₹0 and Balance ₹23,600. Two other orders have awarded amounts ₹75 and ₹177 but unknown paid/balance. Top Paid and Balance display dashes.
- `backend/src/services/vendor-payment-requests.service.ts::workspace` sets each aggregate to null if any order's corresponding metric is null. Thus two incomplete orders conceal the confirmed ₹37,760 at the cumulative level.
- `projectVendorPaymentOrder` intentionally preserves unknown paid when current routing/history cannot establish payment completeness. This safety behavior must remain; missing history does not prove zero paid.
- `VendorAwardPaymentSummary.tsx` directly displays these nullable aggregate values. The UI is reflecting the current all-or-nothing contract, rather than failing to add a receipt.
- Receipt total in Payment checks includes pending and acknowledged receipts and has different semantics. It must not be substituted for cumulative paid.

## Proposed behavior
### Top summary
- When every order has complete paid/balance evidence, retain the existing Total paid and Total balance values and percentage rings.
- When paid coverage is incomplete but at least one order has a verified paid value, show its cumulative confirmed subtotal in the paid tile instead of a dash. Label the tile **Paid (confirmed)** and include a compact **N work orders pending review** annotation. This is an explicitly incomplete subtotal, not a claim that missing orders have zero paid.
- When all awarded totals are known and the confirmed subtotal is available, show **Balance (provisional)** equal to the complete awarded total minus the confirmed paid subtotal. Helper text/accessibility description: **Based on confirmed payments; pending review.** This is a reconciliation figure, not a payment-request limit or a fully reconciled outstanding balance.
- For the screenshot, this yields **Paid (confirmed) ₹37,760** and **Balance (provisional) ₹1,74,892**, alongside the existing **Total awarded ₹2,12,652**. These are acceptance examples only, never hardcoded.
- If no order has a verified paid value, retain an explicit unavailable state. If the awarded total is incomplete, do not manufacture a provisional full balance.
- Suppress percentage rings while coverage is incomplete. Keep one concise overall review notice; avoid printing the same long explanation repeatedly.
- Cumulative figures cover all work orders across all vendor-visible projects and are unaffected by receipt search/filter/page or disclosure state.

### Work-order details
- Preserve existing order/Main Line totals, known paid values, unknown markers, next-payment eligibility, recipient routing and exact request targets.
- Do not allocate confirmed cumulative payments across unknown orders. Do not change ₹75/₹177 orders' unknown paid values to zero solely to populate the top tiles.
- Project-level summary behavior remains unchanged in this bounded fix.

## Data/API impacts
Use an additive backend-derived display summary; preserve existing nullable fully reconciled fields and all action authority.
- `knownPaidPaise: number | null`: sum of verified non-null order paid metrics. Null when no nonempty order set has verified paid coverage; known zero is allowed when supported by at least one verified order. For an empty workspace, preserve existing empty-state behavior.
- `paidKnownOrderCount: number` and `paidUnknownOrderCount: number`: explicit paid coverage, distinct from overall `incompleteOrderCount` (which can also indicate missing award totals).
- `balanceAfterKnownPaymentsPaise: number | null`: complete aggregate awarded total minus known paid subtotal, only when both operands are authoritative for their stated coverage. Treat negative results as a reconciliation exception, show the signed amount honestly if supported by the contract and explain it; never silently clamp to zero or enable a payment.
- Keep `summary.paidPaise` and `summary.balancePaise` as fully reconciled values. New fields are display-only and must not enter request/approval/settlement calculations or source digests.
- Sum exact order paid metrics from the existing authoritative projection once per work order, using integer-paise checked arithmetic. Do not reconstruct paid history from receipts, ignore reversals, double-count opening balances or use a paginated response.
- Update backend contract/OpenAPI and frontend API types consistently. Older responses without additive coverage fields must remain unavailable rather than guessing zero; deploy/restart is not part of this task.

## Invariants and non-goals
- No changes to historical records, PMC splits, Finance opening reconciliation, paid projection completeness, approvals, payment request gates, permissions, immutable award data or financial mutation formulas.
- No data repair/backfill, backend restart, live payment, dependency, commit or deployment.
- Preserve request identity/version/digest/idempotency, Client versus Finance routing, Procurement read access, retention/reservations and evidence protections.
- Existing payment-check totals, filters and acknowledgement flow remain unchanged.
- Keep current typography, spacing and reference styling; only summary values/labels and brief coverage metadata change.

## Risks and mitigation
- A partial paid subtotal can look complete: explicit confirmed/provisional labels and coverage annotation are mandatory.
- A provisional balance can be mistaken for a requestable amount: keep it top-level display only; exact work-order eligibility remains authoritative.
- Missing opening history may hide additional payments: do not claim zero, repair data or show a completion ring while unknown coverage remains.
- A paid amount may be known while an award total is unknown: count paid coverage independently and suppress full balance until the awarded total is complete.
- Preserve all unrelated dirty work; capture current target snapshots before implementation.

## Acceptance criteria
A1. The screenshot's mixed-completeness scenario shows confirmed paid ₹37,760 and provisional remaining ₹1,74,892, with explicit two-order review coverage.
A2. Fully complete data retains normal Total paid/Total balance and valid rings. Incomplete data never shows a misleading percentage or substitutes zero for unknown work-order paid values.
A3. Multiple unequal projects/orders, known zero, all-unknown paid, missing award total and negative reconciliation cases have defined honest outputs with no double counting.
A4. Existing per-order/Main Line request, Finance approval/settlement and receipt behavior remains unchanged; display fallback cannot enable any action.
A5. Backend summary/unit/replica regressions, frontend rendered tests, typechecks/builds and responsive visual/accessible checks pass; preserve the current density and demonstrate the mixed-coverage top tiles in a real-component synthetic browser harness.

## Open decisions
No blocking question. Recommended interpretation is to show confirmed information now with an explicitly provisional balance, rather than treating unknown payment history as zero. This intentionally replaces the previous all-or-nothing top-summary behavior; work-order accounting and controls remain unchanged.
