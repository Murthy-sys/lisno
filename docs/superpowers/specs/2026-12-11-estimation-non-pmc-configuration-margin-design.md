# Match non-PMC estimation to Configuration gross margin

Status: approved. Task plan approved and Mode A selected; implementation authorized.

## Goal and latest user direction

Use the non-PMC calculation shown in the user's Configuration screenshot: apply low-quantity impact to base cost, then calculate selling price using the configured maximum Lisno gross margin. Apply estimation GST last. The user twice clarified that this change is **for non-PMC**, and requested worked explanations of **both PMC and non-PMC after implementation**.

This supersedes the earlier independent base-plus-profit markup requirement. It changes the margin formula, including above-limit quantities, rather than merely changing the low-quantity basis.

## Confirmed examples

For quantity 1, base ₹75, eligible impact 10%, maximum margin 35%, discount 0%:

| Stage | Amount |
| --- | ---: |
| Base | ₹75.00 |
| Low-quantity impact on base | ₹7.50 |
| Adjusted base | ₹82.50 |
| Selling price: ₹82.50 ÷ (1 − 0.35) | ₹126.92 |
| Lisno margin: selling price less adjusted base | ₹44.42 |
| Discount | ₹0.00 |
| Price before GST | ₹126.92 |
| GST at 18% | ₹22.85 |
| Estimation line total | **₹149.77** |

The screenshot's ₹126.92 final total excludes estimation GST. A direct read-only invocation of the existing Configuration sub-vendor calculator reproduces its ₹7.50 impact, ₹44.42 margin and ₹126.92 selling price exactly.

With the earlier hypothetical ₹200 base, 10% impact and 15% margin, this newly requested formula gives adjusted base ₹220, selling price ₹258.82 and **₹305.41 including GST**. The previous ₹295 expectation is superseded. Do not overwrite Configuration to make different tiers share the same base or margin.

## Current behavior and evidence

- `backend/src/domain/estimate-profit.ts` currently adds base-only impact to a base-plus-profit markup amount. For ₹75/35%/10%, it yields ₹108.75 before GST, not the screenshot's ₹126.92.
- `calculateKnowledgeSubVendorPrice` in `ai-estimator-knowledge-mode-calculation.ts` uses `calculateMarginSellingPrice(adjustedBase, marginBps)`, which divides adjusted cost by the retained-cost fraction. This is the existing Configuration source for the screenshot.
- Configuration in-house calculations also use gross margin on independently adjusted labor/material amounts. These are non-PMC estimation scopes too; their own configured percentages and limits must be preserved.
- Frontend standard rates and line previews share the estimate helper. Backend catalogue metadata, Standard save/publication validation, component/aggregate pricing and current custom-cost evidence must change together to avoid stale rates or mixed formulas.
- PMC estimation has a separate vendor-cost/additive-fee path and preserved fingerprint identity. The user excluded PMC from this formula change.
- Existing prior changes are uncommitted, including low-quantity and Handover Tasks work. Preserve them and capture the incremental baseline before implementation.

## Requirements

1. For current non-PMC pricing, resolve the exact selected Main Line/tier/mode from latest saved draft Configuration, otherwise saved active revision, by stable ID. Signature, Premium and Functional retain their distinct settings. Default/reference values do not replace selected-tier settings.
2. Determine low-quantity eligibility using actual quantity <= configured scope limit at the established UOM precision. Impact remains based on base cost only; it is never a percentage of margin or GST.
3. Reuse the established Configuration calculation primitives and rounding sequence so the same inputs produce the same pre-GST result. For sub-vendor pricing, use configured maximum Lisno margin. For in-house, apply each labor/material scope's configured maximum/starting gross margin independently and sum the rounded amounts.
4. Selling price before discount is `adjusted base / (1 − margin fraction)`. Margin amount is the rounded selling price minus adjusted base. This applies even when impact is zero or quantity is above the limit.
5. Keep money in integer paise, validate denominators and safe numeric bounds, and use existing deterministic half-up rounding. Match Configuration's existing adjusted-unit/extended-quantity rounding rather than introduce a separate estimation-only approximation. Test fractional quantities explicitly.
6. Preserve existing estimation discount permissions and policy; do not introduce a new discount field or new discount authority. Where discount already applies, apply it in its established place before GST. Zero-discount output must match the screenshot. Do not import unrelated admin validation or discount-policy changes implicitly.
7. Apply the existing GST policy once to the final taxable amount after impact, gross margin and permitted discount. Preserve existing whole-estimate rounding; distinguish line totals from any final document rounding adjustment.
8. Update non-PMC catalogue standard selling rates, frontend previews, authoritative saves, publication validation and applicable current custom/component/aggregate calculations consistently. Standard rates continue to exclude low-quantity impact but must now use the gross-margin formula; existing GST-inclusive display convention remains consistent.
9. Keep the displayed low-quantity impact explanation truthful to the base-cost impact, not the full increase in selling price caused by impact and margin. Do not add private cost/margin details to client/vendor APIs or screens. This is a calculation alignment, not a full breakdown-panel redesign.
10. Give affected current pricing evidence a new formula identity. Old markup-based custom/component approvals or previews must not silently pass as current; use existing refresh/review/reapproval paths. Keep historical parsers compatible.
11. Preserve immutable approved/customer estimates, issued snapshots, accepted historical approval records, work orders and financial history. No automated repricing, backfill or data migration. Ordinary explicit saves may reprice eligible editable estimates through current validation.
12. **Do not change PMC arithmetic, fee basis, vendor/Lisno payment split, discount behavior, GST routing or formula fingerprint.** Add preservation regressions so a shared refactor cannot affect it.
13. After implementation, explain actual PMC and non-PMC calculations with numeric examples. Show base, impact eligibility/amount, margin formula/amount, any discount, GST basis, final amount and who receives each amount. Clearly identify the PMC vendor portion versus Lisno fee and do not imply GST applies to a portion the application does not tax. Use verified configured/test inputs and distinguish examples from live approved amounts.

## Scope, contracts and non-goals

Likely areas: shared estimate arithmetic and its consumers; mode/catalogue rate projection; component/custom fingerprints; affected backend/frontend regressions. Prefer existing Configuration helpers over duplicating formulas. Preserve API shapes and backend authorization; any additional internal breakdown representation must not disclose private cost data. No new dependency is expected.

Do not change saved rates, tier defaults, admin Configuration formulas, PMC policy, discounts/permissions, procurement or vendor payments, UI density, Handover Tasks, or unrelated workflows. No commits, deployment, live mutations or external communications are authorized by this specification.

## Acceptance criteria

- A1: Screenshot fixture ₹75/10% impact/35% maximum margin/quantity 1 yields ₹7.50 impact, ₹44.42 margin, ₹126.92 before GST and ₹149.77 after GST.
- A2: ₹200/10% impact/15% maximum margin/quantity 1 yields ₹258.82 before GST and ₹305.41 after GST; no stale ₹295 expectation remains in current-formula tests.
- A3: Below/equal/above thresholds, zero impact, fractional quantities, all three tiers and independent in-house labor/material settings match Configuration rounding. Above-limit prices still use gross margin.
- A4: Standard catalogue rates, previews, save/publication and current custom/component/aggregate pricing reconcile, using two unequal lines/estimates and no cross-tier policy borrowing.
- A5: Stale markup pricing cannot be published as current; historical approved snapshots and approvals remain unchanged. Missing or invalid Configuration stays explicit, never substituted with another tier or default.
- A6: PMC amounts, allocations, discounts, GST routing and fingerprint compatibility are unchanged.
- A7: Rendered rows show correct current rates, impact explanation and totals; existing responsive behavior and error/review states are preserved.
- A8: Final handoff includes verified worked calculations for both PMC and non-PMC, as explicitly requested.

## Verification and risks

Use focused shared arithmetic/configuration parity tests, mode/tier and component/aggregate tests, current custom-cost fingerprint tests and replica-set Standard/custom save/publication tests. Cover stale current evidence and immutable historical records, with two unequal estimates. Run rendered frontend pricing tests and synthetic desktop/mobile checks, both workspaces' typechecks/builds and diff hygiene. Record known baseline authorization failures separately; never weaken them to obtain a green suite.

Main risks are changing standard rates without updating validators, inconsistent rounding between Configuration and estimation, margin amplification near high percentages, stale custom approvals, historical repricing and accidental PMC changes. Reusing canonical primitives, explicit formula identity, contract reconciliation and dedicated preservation tests address these. No live migration is needed; rollback is scoped code reversion against the captured baseline, preserving unrelated work.

## Assumptions and open decisions

Non-PMC includes the existing sub-vendor and in-house estimation paths. Each uses its own configured margin policy; the screenshot is the sub-vendor example. GST remains the existing estimation policy. The user supplied the exact desired formula through the screenshot, so no additional formula choice is required. Task-plan and execution-mode gates follow specification approval.
