# Use the Designer’s approved Custom cost in Procurement bidding

## Current behavior

Procurement already identifies Custom lines from the approved estimate. Its bidding calculation still uses the shared Configuration base rate, or an existing project base-rate override. In the local POP false ceiling example, the approved estimate references a Designer-approved Sub-vendor base of ₹2,000 per unit, while Procurement shows a base of ₹75. The ₹2,700 client-approved line amount is a separate selling amount.

## Requested behavior

- For a Custom line, use the Designer’s approved cost as the base of the existing calculation in **Bids & Vendor Appointments**. Resolve the costing decision referenced by the exact approved estimate line using stable estimate, line, room and Main Line IDs and the recorded source fingerprint. Use the frozen approval reference and immutable decision for the current approved source.
- For an approved unit-cost decision, use the Designer’s per-unit base and the client-approved quantity. For an In-house component-cost decision, use the approved labor and material bases for the matching component IDs. Apply the existing rules for the selected mode and keep the result consistent across the basket, mode preview and save, and BOQ readiness. If the approval is missing, invalid or incompatible with the selected mode, show which mode needs Designer cost evidence and block that calculation.
- Label the Custom base as Designer-approved in the bidding scope and make it read-only. Existing project overrides apply only to eligible Standard items. Enforce this on the server as well so a prior or submitted override cannot replace the Designer’s approved cost for Custom work.

## Boundaries and acceptance

Procurement’s cost benchmark uses the Designer’s approved base and the existing calculation rules. Client-approved prices and vendor-submitted bids retain their own values and roles. Keep existing estimate lineage, permissions, calculation units, activation, approval, and dispatch checks. Preserve issued history and use existing freshness checks when preparing new vendor work. Designer costing evidence and private inputs stay within the authorized staff calculation and are not added to vendor-facing payloads. No migration or data rewrite is required.

Verify a Custom Sub-vendor line whose approved Designer base differs from both shared Configuration and a project override, an In-house line with distinct component costs, mixed Custom and Standard basket totals, missing or mismatched approvals and incompatible modes. Test a fractional approved quantity, the read-only base on the bidding screen, and preservation of approved estimate and issued-order values. The pricing assumption for approval is that “Designer provided price” means the Designer’s approved **base cost**, rather than the estimate’s client selling price.
