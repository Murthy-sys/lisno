# Client payment breakdown by PMC and Non-PMC

Status: approved; task plan approved; Mode A implementation and focused verification completed.

## Goal and scope
Make the existing Client Execution payment area clearly distinguish PMC and Non-PMC amounts and recipients. Preserve the existing layout, controls and payment workflows. This is a financial breakdown change, not a redesign or a new pricing rule.

## Current behavior and evidence
- `frontend/src/features/workflow/SignoffPaymentPanel.tsx` shows generic Total payable, Paid and verified and Outstanding labels, plus the Lisno receipt form/history.
- `backend/src/services/signoff-payments.service.ts` resolves that total from the approved commercial source/Finance baseline; it does not expose a PMC/Non-PMC breakdown.
- `backend/src/domain/estimate-pmc-payment-split.ts` already defines and validates versioned approved splits: vendorPayablePaise, lisnoPayablePaise, otherWorkPayablePaise, roundOffPaise and customerTotalPayablePaise. Existing version semantics differ, so subtracting PMC amounts blindly from totalPaise is unsafe.
- Direct PMC requests use issued order/vendor amounts in `backend/src/services/pmc-client-payments/source.ts`. These must remain distinguishable from estimation amounts when vendor awards differ.

## Required presentation
Within the existing payment area, show a compact breakdown:

| Section | Label | Financial source |
| --- | --- | --- |
| PMC | Payable to Lisno | Existing approved estimation PMC charge, using its saved tax/discount treatment |
| PMC | Payable directly to vendor | Existing approved estimation vendor portion |
| Non-PMC | Payable to Lisno | Existing approved Non-PMC client amount |

Show Total payable to Lisno as the sum of the PMC Lisno portion and Non-PMC Lisno portion, with the existing approved rounding/addendum treatment explicitly reconciled. Identify the existing receipt form and verified/outstanding figures as payments **to Lisno**. Keep direct vendor receipts and vendor acknowledgement in the existing Client-to-vendor payment section.

If PMC is absent, show Non-PMC amounts without an empty PMC financial block. Do not add cards, navigation, new payment actions or decorative UI. Retain existing styling and spacing conventions.

## Financial rules and invariants
- Reuse the saved, Client-approved estimation split and existing calculation helpers. No new minimum PMC charge, percentage or pricing formula.
- Use integer paise, stable estimate/review-round/line IDs and the same approved source as Client/Finance. Never recompute approved amounts using current Configuration or an unapproved draft.
- Preserve version 1 and version 2 interpretation, GST, approved discounts, round-off and applicable furniture visit addenda. Do not deduct the vendor portion twice where the existing total already excludes it.
- Show estimation vendor amounts as estimation amounts. Existing issued vendor payment requests retain their approved award amounts and schedules. If they differ, label the bases explicitly; never silently substitute one for the other or combine them into a misleading total.
- Lisno paid/outstanding uses existing verified Lisno receipts only. Direct vendor payments use existing vendor receipt/acknowledgement state only. Do not count a vendor receipt as money paid to Lisno.
- Existing Lisno receipts are not allocated between PMC charges and Non-PMC work: retain one combined Lisno paid/outstanding figure, rather than invent category allocations.
- Missing/incompatible split evidence must be shown as unavailable, not zero or a guessed split.
- Historical approvals, ledgers, receipts and issued records remain immutable. No migration/backfill or repricing.

## API and implementation boundaries
Extend the existing payment read response with the minimal backend-derived breakdown and availability/source information required by the UI. Keep existing public fields compatible. Trace any inconsistency between the existing Lisno collection total and approved split before implementation; do not mask a collection mismatch with frontend-only arithmetic. Receipt submission/review limits must reconcile with the authoritative Lisno payable source without rewriting historical receipts.

Affected areas: signoff payment read service/API types, existing Client payment presentation, approved split helpers where reuse is needed, and focused tests. Existing PMC vendor approval/request forms and Finance disbursement workflows remain intact. No new permissions, dependencies, notifications or external calls.

## Assumptions and decisions
- The user clarified that PMC has both a Lisno portion and a directly payable vendor portion; Non-PMC is payable to Lisno.
- There is no request for a new minimum fee or money payable to the Client.
- Existing approved estimation math remains authoritative for this breakdown. Issued payment requests remain authoritative for actual vendor instalments.
- No unresolved product choice; any contradictory stored historical financial evidence must remain explicit rather than silently repaired.

## Risks and verification
Primary risks: double subtraction, mixing estimation and award bases, cross-category receipt counting, stale approved sources, GST/rounding drift and changing historical financial amounts. Verify with two unequal projects and PMC-only, Non-PMC-only and mixed cases, both split versions, missing split, revised approvals, unequal award/estimate amounts, pending/verified receipts and round-off/addenda. Include rendered assertions for recipient labels and unchanged payment controls, responsive checks, API contract/typechecks, focused Finance reconciliation tests and builds.

## Acceptance criteria
1. PMC clearly shows approved estimation amounts payable to Lisno and directly to the vendor.
2. Non-PMC clearly shows the approved amount payable to Lisno.
3. Combined Lisno payable reconciles to its approved components and approved adjustments; vendor amounts are not double-counted.
4. Lisno receipts and vendor receipts remain separate; existing receipt controls, permissions and acknowledgement workflows work as before.
5. No new price formula, historical mutation, invented allocation or unrelated UI redesign.
6. Missing/stale evidence and estimate-versus-award differences cannot display a misleading financial total.

## Rollout
Read response/UI changes only except any narrowly required consistency correction to existing collection validation, supported by regression evidence. No production mutation, migration, restart, deployment or commit is authorized by this specification.
