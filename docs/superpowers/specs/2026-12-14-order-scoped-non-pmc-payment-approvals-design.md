# Order-scoped non-PMC payment approval

Date: 2026-12-14
Status: Approved on 2026-12-14; Mode A implemented locally; integrated verification complete with recorded baseline failures
Risk: High; payment routing, approval authority and historical payment compatibility.

## Goal

Non-PMC vendor orders must use the existing Procurement request → Super Admin approval → Finance/Super Admin payment → vendor acknowledgement workflow, without vendor-level Client approval. A separate PMC order in the same project must retain its existing Client approval/payment flow.

## Evidence

- Read-only inspection of the reported local project confirms `PO-20261207-92646F9E` (POP false ceiling, shown in the screenshot) references an approved estimate line with `pricingMode: pmc`; its issued routing is `client_to_vendor`.
- The newer `PO-20261214-E34457C7` (False Ceiling Painting in Royal Emulsion) references an approved `sub_vendor` line. Both orders belong to the same project.
- `frontend/src/features/pmc-payments/PmcPaymentsPanel.tsx` renders the screenshot's Client approval and payer labels. Those labels are correct for the saved PMC order and must not be cosmetically changed to Finance.
- `backend/src/services/procurement-milestone-payment-requests/eligibility.ts` rejects an entire project when any issued order or approved estimate line is PMC. This prevents the non-PMC order from using the new Procurement request flow.
- Eligibility is reused in request list/detail/commands, payment projection/settlement and legacy vendor-request handling. All these consumers must use the same order-specific decision.

## Requirements

1. Determine request eligibility for the specific issued order using its immutable approved source lineage and existing payment routing resolver. A fully non-PMC order is eligible even when another order or estimate line in the project is PMC.
2. Preserve the previously approved authority model: Procurement prepares/submits requests; Super Admin approves them; Finance or authorized Super Admin records payment; the vendor acknowledges receipt. This is the Finance-side flow requested here, not a new role-permission expansion.
3. Never require Client approval or label the Client as payer for these non-PMC vendor requests. Preserve customer estimate/design approval and work-release conditions, which are separate controls.
4. Fully PMC orders retain existing Client approval and payment behavior. A single issued order containing both PMC and non-PMC lines remains on its existing mixed-order handling; this change must not reassign its Client-paid lines or split already issued financial obligations.
5. Missing or inconsistent order classification fails closed with an explicit reason. Do not infer routing from vendor names, project names, current Configuration edits or another order.
6. Apply the order-specific decision consistently to opportunities, list/detail projections, create/update/submit/approve/pay commands, request-required flags and vendor-request bypass prevention. Project-level lists aggregate eligible orders rather than excluding the entire project. Cache eligibility by project and order identity, not project alone.
7. Preserve existing Finance-approved unpaid legacy requests' ability to settle, as previously requested. Reconcile activation/grandfathering against eligible order scope so enabling one non-PMC order neither blocks PMC payments nor opens an alternative payment path for new non-PMC requests. Use existing server-owned activation and immutable records; do not retroactively erase or reinterpret paid history.
8. Show order identity, vendor, payment route and blockers clearly in Procurement and approval/payment views where relevant. Allow preparing the eligible non-PMC milestone request alongside unchanged PMC requests in the same project.

## Scope and non-goals

Scope: eligibility granularity and all consumers, activation/legacy compatibility necessary for correct scoped enforcement, relevant UI guidance and regression coverage.

Non-goals: converting the screenshot's saved PMC order to non-PMC; changing PMC requests or receipts; altering paid amounts, percentage allocations, GST, budget controls, reviewer selection or role permissions; issuing orders or making real payments; live migrations, deployment or external communication.

## Data and compatibility

Use stable project/order/revision/milestone identities and approved estimate lineage. Prefer existing contracts and routing resolution. If an eligibility/activation shape needs extension, preserve existing records and introduce explicit backward-compatible reading rather than reclassification by default. No live backfill is authorized. Preserve CAS, idempotency, transaction boundaries, actor audit identity, source digests, integer-paise accounting, reservations and payment ceilings.

Existing issued orders and approval/payment/acknowledgement history remain immutable. The reported non-PMC order becomes eligible through corrected reads and authorized normal requests, without rewriting the PMC order. Rollback of application code must not reinterpret saved requests; any compatibility requirement discovered during planning must be documented before implementation.

## Risks

- Project-wide caches or activation flags may leak the wrong route between orders: trace all eligibility and grandfathering consumers and test asymmetric mixed projects.
- Frontend-only changes could expose unusable actions: test direct backend commands through settlement and acknowledgement.
- A broad route switch could invalidate settled PMC history: preserve existing PMC records and prove they remain readable and payable on their original route.
- Financial reservations might be counted across the wrong scope: retain order/milestone keys and exercise unequal amounts on two projects and multiple orders.

## Acceptance criteria

1. In a project with one PMC and one fully non-PMC order, only the latter exposes Procurement milestone preparation and uses Super Admin/Finance approval/payment without Client approval.
2. The PMC order retains its Client request, payment and vendor acknowledgement behavior; existing acknowledged amounts remain unchanged.
3. Pure non-PMC and pure PMC project behavior is preserved. Mixed-line orders retain the established route, and unknown classification is explicitly blocked.
4. Request lists, detail, mutations, payment settlement and vendor-request restrictions agree on the same order eligibility. No unauthorized actor or Client can approve/pay through the wrong route.
5. Existing approved unpaid legacy requests remain payable; newly created non-PMC requests cannot bypass Procurement approval through legacy endpoints. Concurrent/replayed activation and payment commands preserve deduplication and cash ceilings.
6. Replica-set integration tests cover unequal projects/orders, route isolation, legacy settlement, request creation/approval/payment and unchanged PMC receipts. Rendered tests cover route-specific actions, labels, empty/error/loading states and query refresh. Run affected typechecks/builds and `git diff --check`; report baseline failures and unrun checks.

## Assumptions and open decisions

“Finance approval” refers to the already approved Super Admin acting as Finance approval authority, followed by Finance/Super Admin payment recording. Selection of an order, rather than the entire project's mix of work, determines whether the new non-PMC flow applies. No unresolved decision is needed for this specification.

## Approval boundary

The user approved this specification and its separate task plan, then selected Mode A. Local implementation and verification are authorized. Live business mutations, migrations, deployment and external communication remain outside scope.
