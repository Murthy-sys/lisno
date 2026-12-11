# Base-only low-quantity impact in estimation

Status: approved by the user. Task plan approved and Mode A selected; correction implementation authorized.

## Goal and confirmed requirement

Calculate eligible low-quantity impact on the configured base amount only, independently of the existing profit calculation. Apply GST after adding the impact to the selling subtotal.

For quantity 1, base ₹200, impact 10%, maximum profit 15% and GST 18%:

| Stage | Amount |
| --- | ---: |
| Base | ₹200.00 |
| Impact on base | ₹20.00 |
| Profit on base | ₹30.00 |
| Before GST | ₹250.00 |
| GST | ₹45.00 |
| Total | **₹295.00** |

The user explicitly confirmed this example and formula. This specification supersedes the impact-on-selling-amount rule in the earlier low-quantity specification; unrelated requirements remain intact.

## Current behavior and evidence

- `backend/src/domain/estimate-profit.ts` currently computes the existing base-plus-profit selling amount, then calculates impact from that selling amount. This compounds the two percentages. For the confirmed example, it gives ₹298.54 including GST instead of ₹295.00.
- `shared/estimation/estimateProfit.ts` re-exports the same helper to the frontend. Standard sub-vendor and applicable in-house previews, authoritative saves, component/aggregate pricing and current custom-cost calculations depend on this helper.
- Component and custom-cost evidence includes `ESTIMATE_LOW_QUANTITY_FORMULA` in fingerprints. A changed formula must invalidate current pricing evidence without rewriting historical approvals.
- PMC has a separate calculation path. Its low-quantity impact already uses vendor base cost, rather than base plus profit. Its existing Lisno fee, vendor split and discount rules must not be silently replaced by the non-PMC formula.
- The previous read-only local diagnosis confirmed two different saved configurations for POP false ceiling: Default base ₹200/max margin 15%/limit 12, versus Signature base ₹75/max margin 35%/limit 150. Both have 10% impact. This correction does not copy Default values into Signature or change any saved Configuration.
- The displayed Standard rate currently includes GST and excludes low-quantity impact. The line total includes both. This task changes the impact arithmetic, not the display convention or dashboard styling.

## Required behavior

1. Eligibility remains entered quantity **less than or equal to** the exact selected scope's configured low-quantity limit, using the current UOM precision.
2. Preserve the current base-plus-profit computation and its paise rounding. Replace only the impact basis with the original base rate multiplied by the actual quantity.
3. For each applicable scope, calculate impact directly using integer arithmetic: round-half-up `(baseRatePaise × scaledQuantity × impactBps) / (quantityScaleDivisor × 10000)`. Do not use the profit-inclusive selling amount or a GST-inclusive value as the basis. Add the separately rounded impact to the existing rounded selling amount.
4. Sum scope amounts and apply the existing GST calculation once, after impact. Existing discount policies and ordering remain unchanged.
5. Apply the corrected common helper consistently across Signature, Premium and Functional for configured non-PMC sub-vendor and in-house pricing, including independently eligible labor/material scopes, component pricing, aggregate pricing and current custom pricing where these already use the helper.
6. For PMC, verify that low-quantity impact remains based on the vendor base exactly once. Preserve its established vendor/Lisno split, fee basis, discounts and GST routing. No PMC fee-policy redesign is included.
7. Standard rates without impact remain unchanged. At quantities above the limit, zero impact, or zero base, preserve established behavior. Invalid/missing policies and unsafe amounts remain explicitly unavailable; do not invent defaults beyond existing supported policy normalization.
8. Frontend impact explanation, preview, saved draft and backend validation must reconcile in paise. Update the formula fingerprint marker for affected current pricing evidence and reject or require review of stale evidence through existing freshness checks.
9. Preserve published/issued artifacts, approved estimates, accepted custom-cost evidence, customer approvals, work orders and payment history. Editable estimates use current saved Configuration through the existing draft-first stable-ID resolution; no automatic database rewrite is allowed.

## Scope, non-goals and constraints

Likely affected areas are the common estimate profit helper, its shared export consumers, component/custom pricing fingerprints and focused backend/frontend expectations. Confirm impacted consumers before implementation. Reuse existing contracts and freshness machinery; no new dependencies or schema migration is expected.

Do not change Configuration rates/margins/limits, tier selection or Default inheritance, admin calculator policies, procurement/vendor awards, payment workflows, permissions, unrelated estimation formulas, or Handover Tasks UI. Preserve the substantial existing dirty worktree, including the earlier low-quantity implementation; record fresh target diffs before any writer edits.

## Data/API, permissions and failure handling

Existing request/response shapes and integer-paise fields remain authoritative. Breakdown values change only where eligible impact previously included profit. Fingerprints must distinguish the new calculation from old current evidence. Historical parsers must continue accepting stored immutable records without recalculating them. Existing authorization, version checks, audit actors and query invalidation remain in place.

Malformed quantities/policies, arithmetic overflow and stale pricing continue through established explicit error/review states. No external communications, live mutations, seeds, backfills, commits or deployment are authorized by this specification.

## Acceptance criteria

- A1: ₹200 base, quantity 1, 15% profit, 10% eligible impact yields ₹230 existing selling amount, ₹20 impact, ₹250 before GST and ₹295 including GST.
- A2: The current Signature example, ₹75 base/35% profit/10% eligible impact, yields ₹101.25 selling amount, ₹7.50 impact, ₹108.75 before GST and ₹128.33 including GST. Its standard rate remains ₹119.48 including GST before impact; saved Configuration is unchanged.
- A3: All three tiers respect independent configured limits and impacts; below/equal/above thresholds and fractional quantities are covered without floating-point money drift.
- A4: Non-PMC sub-vendor, in-house labor/material, component, aggregate and applicable current custom-cost paths agree with backend validation. Two unequal lines/projects demonstrate correct totals and no cross-line policy borrowing.
- A5: PMC impact remains base-only and applied once, with existing fee/split/discount behavior preserved.
- A6: Current evidence reflects the new formula identity; stale evidence cannot save/publish as current, while approved and issued historical amounts remain unchanged.
- A7: Rendered estimation impact text and totals agree with saved/API amounts; loading/error and current policy review behavior remain usable.

## Verification and risks

Run focused helper/mode/tier/component/aggregate/custom-cost/PMC tests, rendered configured-estimate tests and relevant save/publication regressions. Include replica-set tests when exercising existing transactional save/approval paths. Run both frontend/backend typechecks and builds plus diff hygiene; broaden testing according to the final affected paths. Inspect real rendered estimate rows with synthetic values for the ₹295 example and threshold changes. Record pre-existing failures separately without weakening tests.

The principal risks are one-paise rounding differences, stale custom/component evidence, inconsistent frontend/backend totals and accidental changes to immutable history or PMC fee semantics. A shared helper, explicit rounding, updated fingerprint identity and historical regression tests address them. No live migration is needed; rollback is limited to this task's code edits against a captured baseline.

## Assumptions and open decisions

The confirmed correction changes the low-quantity impact basis and preserves the previously established profit and PMC fee policies. ₹295 is a fixture using the stated ₹200/15% inputs, not permission to overwrite the independently saved Signature settings. No unresolved product decision is required for this bounded correction.
