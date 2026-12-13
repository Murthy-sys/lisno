# Include paid non-PMC vendor installments in recorded project expenses

## Goal and evidence

When Lisno pays a vendor for non-PMC project work, show the actual disbursement in recorded expenses, including an advance before work begins. A scheduled amount is a commitment until paid.

In backend/src/services/procurement-payments/transactions.ts, payment transactions and corrections are separate from finance ledger posts. backend/tests/procurement-payments.replica-set.test.ts checks that ledger and bucket records remain unchanged. In backend/src/services/project-finance.service.ts, readProjectFinanceExpenseActivity groups only posted ledger entries by incurredAt. Project totals use bucket counters and ledger classifications. backend/src/repositories/super-admin-dashboard.ts uses that activity for the Super Admin trend and comparison. The separate procurement.service.ts path already posts some procurement expenses. Adding all payment amounts to existing spending would risk counting a payment twice.

## Scope and approach

Use one backend calculation for project expense detail, finance lists and totals, portfolio and Super Admin Overview, period comparison, chart tables and exports. Prefer a read-only projection joining existing records over creating additional ledger posts. This includes eligible historical transactions without mutating approved history or requiring a backfill. Posting new entries instead would require an audited migration, reversal semantics and historical reconciliation. Keep original ledger and payment history views traceable to their own records.

## Counting rules

1. Count only completed, evidenced, unreversed Lisno-financed non-PMC payment transactions. Use immutable order revision and payment allocation provenance to validate the project, vendor, order, payment and eligible milestone scope. Exclude PMC client-to-vendor amounts, proposed dates, requests, approvals, scheduled balances and unsupported opening balances. Never infer routing from names or current draft pricing.
2. Include each actual advance, partial payment, subsequent installment and final settlement once. Use actual amount paid in integer paise, never scheduled amount or full order value. Split allocations must reconcile to their transaction. Count eligible portions once on mixed orders. Avoid duplicating a payment across lines, milestones, requests or retries.
3. Preserve existing posted expenses. Match overlapping ledger coverage using verified stable source links. One shared milestone, matching date or amount alone cannot prove duplicate identity. If coverage or routing cannot be resolved, show affected totals as needing reconciliation with a safe explanation. Keep independently reliable amounts available. Do not silently add ambiguous payments or report missing values as zero.
4. Use paidAt for newly included cash in the existing half-open UTC reporting windows. Retain incurredAt for independent ledger activity. A confirmed reversal removes the original payment contribution from its original period. A replacement counts once on its own paid date. A pending correction alone changes nothing. Reconcile any linked ledger correction before changing totals.
5. Classify the incremental spend as direct procurement cost. Recompute recorded cost, remaining budget, overrun, current profit and margin from the same reconciled source. Reduce matching outstanding commitments only once on the applicable basis. Preserve approved pre-GST revenue, target budget, existing tax treatment, historic approvals, overhead, employee and other expenses. Keep payment status and procurement commitments distinct from paid expenses.

## API, access and UX

Reuse existing authorized finance and dashboard reads and data-quality states. Provide a source breakdown in project finance so the reader can trace paid amounts and ledger coverage. Label the chart and exact values consistently. Preserve visibility rules, project isolation and actor identity. No payment proofs, account details or vendor-private records in aggregate responses. Invalidate affected finance, payment and dashboard queries after successful payment, reversal or replacement. Preserve retries and idempotency. No new posting privileges, payment schedule changes, customer billing changes or unrelated dashboard redesign.

## Risks and assumptions

Recorded expenses here are an operational spending measure. Use net valid payment history as of the read. Legacy records may lack a provable cross-reference. Verify storage links and affected consumers before implementation. Use bounded batch reads and consistent snapshots. Report reconciliation reasons without sensitive details. No live writes, seed, migration or deployment. Rollback restores previous read logic and labels. No open product decisions under these assumptions.

## Acceptance and verification

- On a ₹1,00,000 non-PMC order, scheduling or authorizing ₹20,000 adds zero. Paying ₹20,000 then ₹30,000 adds ₹50,000 across the two payment dates. With ₹5,000 independent overhead, recorded expenses are ₹55,000. A retry or a proven duplicate ledger representation adds zero.
- Reverse the ₹30,000 and replace it with ₹25,000. Recorded expenses become ₹50,000 including overhead. Check separate periods, UTC boundaries, partial allocations and original evidence preservation.
- Reconcile two unequal projects against detail, list, portfolio, chart, comparison, table and export. Include PMC-only, mixed, legacy ambiguous, zero, over-budget and unavailable cases. Test role restrictions, concurrent reads, cache refresh and no leakage.
- Run focused finance, procurement payment and dashboard regression tests including replica-set coverage, frontend interaction tests, relevant typechecks and builds, and repository hygiene checks. Verify existing ledger and bucket writes remain unchanged.
