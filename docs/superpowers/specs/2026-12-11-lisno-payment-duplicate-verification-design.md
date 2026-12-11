# Scheduled payments and independent receipt verification

Status: revised specification approved; previous proposal superseded.

## Goal
Allow multiple legitimate payments under the work-order milestone structure. Keep client-to-vendor, Lisno-to-vendor and client-to-Lisno payments independent, with the correct recipient acknowledging or verifying each receipt. Diagnose the reported PMC fee verification failure without bypassing duplicate-credit safeguards.

## Evidence
`signoff-payments.service.ts` checks other verified Lisno receipts for matching normalized reference or file hash, across projects. It does not query PMC vendor receipts. Therefore vendor advance payment alone is not sufficient to explain the reported DUPLICATE_PAYMENT_CREDIT; exact conflicting evidence remains unverified.
`pmc-client-payments.service.ts` already supports multiple receipts and calculates availableToSubmitPaise as request amount less confirmed and pending receipts. It enforces remaining milestone limits. Procurement payment transactions also enforce authorized milestone balances. Extend these existing paths rather than creating a parallel ledger.

## Required payment routes
| Payment | Reviewer | Basis |
| --- | --- | --- |
| Client to vendor for PMC work | Receiving vendor acknowledges each receipt | Approved awarded work-order milestones |
| Lisno to vendor for non-PMC work | Receiving vendor acknowledges each payment | Authorized awarded work-order milestones |
| Client to Lisno, including PMC fee | Finance/Super Admin verifies each receipt | Approved client payable scope and fee allocation |

Procurement retains its established view/record permissions; this change grants no new payment approval authority.

## Requirements
1. Permit multiple distinct installment payments for the same work order and milestone within authorized remaining amounts. An earlier advance or acknowledged payment must not close later valid obligations.
2. Each receipt retains stable project, order, revision, milestone, payer and recipient lineage where applicable. Vendor acknowledgement applies only to payments received by that vendor, not Lisno's PMC fee.
3. Track confirmed paid, pending verification/acknowledgement and remaining balance separately. Reserve pending amounts against further submissions to prevent overpayment; never count an unverified receipt as confirmed credit.
4. Refresh order, project and relevant Finance/vendor/client summaries after each submission or review without duplicate aggregation.
5. Diagnose the supplied Lisno fee receipt read-only. Identify whether reference, proof file or both match another verified Lisno receipt. Do not infer a match with vendor advance without evidence.
6. Preserve idempotent retries, concurrent-write fencing and true duplicate-transaction prevention. Multiple payments means multiple legitimate transactions, not crediting one bank transfer twice. Never block merely because the same project, vendor or milestone already has payments.
7. Resolve confirmed workflow defects within these existing routes. Provide safe actionable verification errors without revealing another client's records. Do not broaden global duplicate policy based solely on the reported failure.
8. UI must offer subsequent eligible payments and per-receipt review until the applicable authorized amount is exhausted. Keep the current compact styling and show required payment information only.

## Scope and non-goals
Backend payment services, summaries and associated client/Finance/vendor submission and receipt review paths as needed by the above requirements. No estimation formula changes, new payment routing, new role privileges, automatic approval/rejection, approved-history rewrite, live correction, seed, migration or deployment. One bank transaction split across multiple receipts/orders is not introduced here; it would require explicit allocation accounting.

## Data/API, compatibility and failures
Reuse existing immutable receipts, integer-paise balances, allocation identities and authorization services. Keep existing API codes compatible where possible. Prefer focused fixes over schema changes. If source/revision history is incomplete, show unavailable with a specific safe recovery message rather than fabricated balances. Failed/replayed submissions must not create duplicate receipts, audit entries or orphan uploads. Do not make global submission rejection broader without confirming it is compatible with the route's transaction identity.

## Risks and assumptions
Repeated demo references/proof can be genuine duplicate matches. Actual matching receipt data has not been inspected. Read-only local diagnosis is included when access is available; live data repair is excluded. Separate vendor payment and PMC fee are independent financial obligations. Earlier client-summary changes must be preserved.

## Acceptance criteria
- Two unequal work orders and two unequal projects reconcile independently.
- Multiple partial payments within one milestone, and later milestone payments after advance, remain possible within authorized limits.
- Each vendor receipt can be acknowledged independently; each Lisno receipt can be verified independently by authorized Finance/Super Admin.
- Paying/acknowledging PMC vendor advance does not block a distinct Lisno fee receipt.
- Pending, confirmed, rejected and reversed records follow their existing accounting semantics without double credit or overpayment.
- Genuine duplicate reference/proof handling and idempotent replay remain safe; concurrency cannot exceed payable amounts.
- Client/Finance/vendor views refresh correctly, preserve scope permissions and show next eligible action.
- Supplied receipt conflict is identified read-only or explicitly reported unverified; no records modified.

## Verification
Focused payment service and isolated replica-set tests for all affected routes; rendered submission/review checks for changed UI, relevant typechecks/builds and git diff checks. No live payments. Record exact tests and unrun checks in the implementation plan after specification approval.

## Open decisions
No approval to bypass duplicate verification or repair live records. Any confirmed need for shared-proof/transaction allocation or historical repair requires a separate evidence-backed decision.
