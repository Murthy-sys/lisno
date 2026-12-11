# Estimation low-quantity impact across modes and tiers

Status: approved; Mode A implementation and scoped verification complete. Ten preexisting regression failures reproduced on unchanged HEAD are documented in the task plan.

## Goal
Apply the Super Admin-configured low-quantity Impact (%) when an estimation line's entered quantity is less than or equal to its configured Low Quantity Limit. Cover PMC and non-PMC pricing across Signature, Premium and Functional tiers. Preserve current estimation formulas and calculate GST after including the applicable impact in the taxable subtotal.

## Current behavior and evidence
- `backend/src/domain/ai-estimator-knowledge-mode-calculation.ts` already supports configured low-quantity limits and impact basis points, with inclusive comparisons in mode-price calculations.
- `backend/src/domain/estimate-pmc-payable.ts` already carries `lowQuantityLimit` and `impactBps` into PMC estimation, including the existing vendor-payable/Lisno-fee split. Adding a second impact here would double-charge.
- `backend/src/domain/estimate-mode-pricing.ts::readEstimateProfitPricing` currently drops limit/impact settings for non-PMC scopes, returning only base rate and profit basis points.
- `backend/src/domain/estimate-profit.ts::calculateEstimateSellingAmountPaise` currently calculates base rate × quantity × (1 + configured profit), with checked integer-paise rounding; no threshold adjustment is included.
- `backend/src/services/estimate-component-pricing.service.ts` also passes only base rate and starting markup into the estimation profit formula for component labor/material.
- Frontend `configuredEstimate.ts` has separate PMC, regular, component and governed aggregate pricing paths; all applicable paths must reconcile with authoritative backend results.
- Configuration simulator formulas and estimation formulas are not interchangeable: estimation's existing additive profit formula must not be replaced with simulator gross-margin division.

## Requirements and calculation semantics
1. Resolve the selected Main Line by stable ID using its latest saved draft revision when present, otherwise active revision. Select the exact Signature/Premium/Functional tier and the applicable PMC/sub-vendor/in-house scope. Never borrow settings from another tier, line or old revision.
2. Compare the entered estimation line quantity to its configured limit using exact UOM-scaled decimals. Apply impact when quantity <= limit, including equality. Do not replace the entered quantity with the minimum limit and do not add a flat minimum-quantity charge.
3. For non-PMC, retain the existing calculation and rounding stages. Compute each scope's current pre-tax selling amount, then add its configured impact percentage when eligible, using checked integer paise and the established basis-point rounding convention. Sum independently rounded scopes/components. Zero quantity remains zero; zero configured impact adds nothing; above-limit pricing remains unchanged.
4. PMC already adjusts the configured base before deriving its existing vendor/Lisno split. Preserve that formula and its rounding; ensure impact applies exactly once and follows the selected tier. Preserve existing discounts, margin limits and fee allocation.
5. For split labor/material or selected components, use each relevant configured scope's own limit and impact, applied to that estimate line's quantity. Do not use a project's combined quantity or apply a parent surcharge again to already adjusted component totals.
6. Recalculate on quantity, tier, pricing mode or relevant saved configuration changes in editable estimates. Propagate authoritative results through preview, save, reopen, validation, client tier selection and newly generated quotation totals/artifacts.
7. GST uses the adjusted taxable subtotal after impact and the existing discount/tax rules. Preserve existing PMC tax scope: this change does not move direct vendor payments into Lisno's taxable fee or create a new tax rule.
8. Preserve existing customization/manual/designer-approved pricing authority. Where these paths already carry a configured low-quantity policy, retain it without double application. Do not silently surcharge immutable approved custom prices or unrelated free-text manual items with no Main Line policy.
9. Configuration missing/invalid/incompatible with the selected UOM must be shown as requiring pricing review, not silently treated as zero impact. Explicit zero remains valid. Reuse established Configuration normalization for legacy omitted impact (currently defaulted to 10% in existing calculators), rather than introducing a new arbitrary fallback; make invalid or absent required settings distinguishable.
10. Keep UI compact. Where a line price changes due to low quantity, provide a concise indication of the applied impact in the existing pricing detail. Do not expose internal margins or add a separate duplicate charge to totals.

## Example and boundary behavior
For a non-PMC line whose current formula produces ₹1,000 before GST, with limit 10 and impact 15%:
- Quantity at or below 10: adjusted taxable amount ₹1,150; at 18% GST the total is ₹1,357.
- Quantity above 10: no low-quantity impact; existing formula applies.
This example illustrates the adjustment only; actual GST rate and existing formulas remain sourced from the estimate. PMC retains its separate existing fee/vendor calculations.

## Scope, contracts and historical compatibility
Likely changes include estimation pricing metadata/contracts and source resolvers, non-PMC calculation helpers, component/aggregate preview services, frontend estimation arithmetic/presentation, save validation and regression tests. Trace all consumers before settling implementation details in the task plan. Backend remains authoritative; frontend cannot submit a forged or stale impact amount.

Approved estimate/customer amounts, issued work orders, published quotations and historical approval artifacts remain immutable. New/editable estimates use current Configuration, with normal stale-version review. If pricing evidence/formula versions need extending, distinguish old stored evidence from newly computed pricing without silently repricing historical records. No database backfill or live migration is authorized.

## Invariants and non-goals
- Preserve existing base rates, additive profit formulas, PMC split, discount floors, GST rules, component selection, attribution and exact-once rounding except for the requested impact addition.
- Integer paise internally, exact decimal quantities, safe overflow handling and backend source/version validation.
- No Configuration editor redesign, changed procurement award prices, payment changes, tax-policy changes or new dependencies unless demonstrably necessary.
- No live data mutation, seed, migration execution, commits, deployment or customer communication.
- Preserve unrelated dirty work, including the recent vendor-payment and timing changes.

## Risks and handling
- Double impact in PMC/component/custom paths: trace existing adjustments and test exact-once behavior.
- Wrong tier/scope or stale configuration: use stable IDs, exact tier and revision/version validation; never cross-tier fallback.
- UI/backend/PDF disagreement: reconcile line, subtotal, GST and final totals from authoritative saved evidence.
- Historical repricing: preserve immutable approval/publication snapshots and validate compatibility explicitly.
- Fractional quantity and rounding errors: use scaled decimal comparison, paise arithmetic and below/equal/above boundary tests.

## Acceptance criteria
A1. PMC, sub-vendor and applicable in-house paths across all three tiers apply only the selected configured impact at quantity <= limit; above-limit behavior is unchanged.
A2. Non-PMC existing profit formulas remain unchanged apart from the impact adjustment; PMC impact is never applied twice.
A3. Quantity/tier/mode edits and saved configuration refresh produce consistent preview, persisted/reopened estimate, selection and quotation totals.
A4. GST is computed on the adjusted taxable amount and existing PMC tax/payment split is preserved.
A5. Zero impact, zero quantity, fractional equality, invalid settings/UOM and unsafe numeric results behave explicitly and safely.
A6. Split/component/aggregate totals reconcile without duplicate charges, using unequal configured limits and impacts to detect wrong-source selection.
A7. Approved/published historical values remain unchanged; stale or forged current pricing is rejected rather than accepted silently.
A8. Rendered estimation checks verify concise applied-impact information, quantity/tier changes and accessible review states without unrelated styling changes.

## Verification approach
Build a matrix covering below/equal/above thresholds, all three tiers, PMC/sub-vendor/in-house, fractional UOM precision, zero impact and unequal scope settings. Include backend calculator/source/save tests, transactional integration where affected, frontend rendered quantity/tier tests, and quotation/GST reconciliation across two unequal projects. Run affected workspace typechecks/builds and diff hygiene. Review finance lineage independently in Mode A. No tests or implementation have been run for this specification stage.

## Assumptions and open decisions
“Mode” in the request refers to Signature/Premium/Functional tier selection as well as PMC/non-PMC delivery pricing; both dimensions are covered. The entered estimation line quantity is the comparison basis, not aggregated project quantity. Existing GST allocation and PMC vendor/Lisno split remain unchanged because the user explicitly requested preservation of current formulas. These assumptions define the proposed scope; no separate product choice is required before specification review.

## Implementation-stage evidence correction
The initial audit correctly found PMC policy metadata but missed `configured_base` suppressing impact inside calculateKnowledgeMarginPrice. Thus current PMC estimation also needs its configured impact enabled. Use the existing `vendor_cost` calculation branch in calculateEstimatePmcPayable, which retains the same additive fee formula and rounding while applying the configured impact exactly once. This corrects the evidence, not the approved requirement to cover PMC/non-PMC. Simulator/global formulas remain unchanged. Any affected editable custom approval must require explicit review via changed formula identity; recorded historical approvals remain untouched.
