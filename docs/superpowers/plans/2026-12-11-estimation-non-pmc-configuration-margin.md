# Non-PMC Configuration margin alignment: task plan

Status: implemented; Mode A integrity review and integrated verification complete. Two pre-existing authorization test failures remain; affected arithmetic checks pass.

Source of truth: [approved specification](../specs/2026-12-11-estimation-non-pmc-configuration-margin-design.md).

## Scope and ownership

Align current non-PMC estimation to Configuration gross-margin arithmetic, including its rounding sequence. Preserve PMC policy and immutable historical amounts. No saved Configuration edits, dependency additions, live migrations, commits or deployment.

Primary owns shared arithmetic, formula identity, integration and documents. Backend slice owns narrowly required backend consumer/freshness changes and backend regression tests. Frontend slice owns any required preview reconciliation and frontend tests. Set exact non-overlapping file boundaries after inspecting existing diffs. Shared `estimate-profit.ts` and shared exports remain primary-owned. Preserve previous low-quantity and Handover Tasks changes.

## Dependency-ordered tasks

### 1. Capture baseline and settle the shared contract

Owner: primary. Starts after plan approval and execution-mode selection.

- Capture dirty paths and target contents/diffs, including existing untracked tests. Reconcile prior implementations before assigning files.
- Trace standard sub-vendor, in-house labor/material, component/aggregate and custom-cost consumers, catalogue rates and save/publication validation.
- Establish Configuration parity fixtures: ₹75/10%/35% gives ₹126.92 before GST and ₹149.77 after GST; ₹200/10%/15% gives ₹258.82 and ₹305.41. Include above-limit and fractional quantities.
- Record the canonical adjusted-unit, quantity-extension and gross-margin rounding sequence and confirm standard-rate computation suppresses impact regardless of quantity-one eligibility.
- Trace PMC vendor amount, Lisno fee, discount, GST routing and fingerprint identity; capture unchanged expected examples for preservation tests and final explanation.

Acceptance: A1–A4, A6, A8.

### 2. Align shared non-PMC arithmetic and current formula identity

Owner: primary. Depends on task 1.

- Reuse existing Configuration calculation primitives for impact and gross-margin selling price. Calculate selling price from adjusted base divided by the retained-cost fraction, not additive markup.
- Preserve each scope's exact margin and quantity limit; round using the established Configuration sequence in integer paise.
- Define breakdown semantics explicitly: base-cost impact remains distinct from the extra selling margin attributable to that impact. Keep existing response fields compatible and consumers consistent.
- Update impact-free standard selling rates to gross margin. Reject invalid/unsafe margins and quantities through established unavailable/review paths.
- Introduce a distinct formula marker for changed current non-PMC evidence; preserve PMC marker and historical envelope compatibility.
- Add arithmetic parity tests covering both examples, independent unequal scopes, all tiers, fractional quantities, threshold boundaries, zero impact and overflow. Keep GST outside the cost helper.

Acceptance: A1–A3, A5, A6.

### 3. Reconcile backend catalogue, persistence and freshness

Owner: backend slice. Depends on task 2's settled helper/marker contract.

- Verify catalogue standard rates, backend Standard save calculations and publication validators all use the new non-PMC formula.
- Verify current custom-cost, component and aggregate calculations use the correct policy and new fingerprint identity without introducing private cost fields into public DTOs.
- Preserve existing discount authority and ordering; do not copy unrelated Configuration validation or discount behavior into estimation implicitly.
- Add Standard and custom save/publication regressions for two unequal estimates, including exact pre-GST/GST/document rounding reconciliation.
- Reject prior markup-based pricing as current through existing refresh/review/reapproval paths. Verify historical approved snapshots and approval records remain byte-for-byte or field-for-field unchanged as appropriate.
- Add PMC preservation checks for quantities below/equal/above the limit, discounts, vendor/Lisno split, GST basis and fingerprint compatibility.

Acceptance: A1–A6.

### 4. Reconcile frontend rates, impact explanation and totals

Owner: frontend slice. Depends on task 2; may run alongside task 3 with separate file ownership.

- Ensure configured Standard rates and line previews agree with backend gross-margin outputs for all non-PMC tiers/modes.
- Verify the displayed base-cost impact is ₹7.50 in the screenshot example, even though the total selling-price increase also includes margin. Do not mislabel the full increase as base impact.
- Update affected rendered tests for ₹149.77 and ₹305.41, quantity changes, fractional quantities, current custom/component pricing and historical read-only amounts.
- Preserve the existing GST-inclusive standard-rate convention, responsive layout and review/error states. No unrelated styling or new private breakdown panel.
- Prepare actual-component synthetic browser fixtures for desktop/mobile verification, without live estimate mutations.

Acceptance: A1–A5, A7.

### 5. Integrate and review financial correctness

Owner: primary; integrity reviewer in Mode A, equivalent inline review in Mode B. Depends on tasks 3 and 4.

- Inspect the incremental diff against baseline and reconcile frontend/API/persisted amounts.
- Review canonical rounding, margin denominator validation, tier isolation, current evidence invalidation, immutable history and PMC preservation.
- Verify no accidental admin Configuration, permission, discount-policy or payment changes.
- Resolve confirmed findings before final verification. Material scope changes require updating the affected approved document once.

Acceptance: A1–A7.

### 6. Verify integrated result and explain both calculations

Owner: verification runner after completed writers/review fixes in Mode A; primary in Mode B. Depends on task 5.

Begin with relevant backend arithmetic/mode/component/PMC suites, including:

```sh
cd backend
npm test -- tests/estimate-low-quantity.test.ts tests/estimate-mode-pricing.test.ts tests/estimate-component-pricing-contract.test.ts tests/estimate-pmc-payment-split.test.ts
```

Run Configuration arithmetic parity suites discovered during task 1 and these existing isolated replica-set regressions:

```sh
npm test -- tests/estimate-custom-costing.replica-set.test.ts tests/estimate-tiers.replica-set.test.ts tests/estimator-catalogue-estimate.replica-set.test.ts tests/quotation-edits.replica-set.test.ts --fileParallelism=false
```

Never use the application database or seed scripts for these checks. Add relevant suites where changed consumers require them.

Frontend focused verification:

```sh
cd frontend
npm test -- src/features/leads/configuredEstimate.lowQuantity.test.tsx src/features/leads/ConfiguredEstimateBuilder.sellingPrice.test.tsx src/features/leads/configuredEstimate.componentPricing.test.tsx src/features/leads/configuredEstimate.test.ts src/features/leads/configuredEstimate.customCosting.test.ts
```

Run affected save/rendered lifecycle tests identified by the audit. Run `npm run typecheck` and `npm run build` in both workspaces, plus repository `git diff --check` and `git status --short`. There is no lint script; do not claim lint passed.

Inspect real rendered components with synthetic fixtures at desktop/mobile widths. Check the two expected totals, impact text, tier and quantity changes, stale/review states and unchanged PMC behavior. Keep logs/screenshots in `/tmp` or ignored QA output; report paths and stop QA-only services.

Map results to A1–A8, separating the known authorization baseline failures from new regressions. Report exact commands/results, unrun checks, changed files and limitations.

The final user-facing handoff must include two verified worked calculations:

1. **Non-PMC:** base, eligible base-only impact, adjusted cost, maximum gross-margin division, margin amount, discount if applicable, GST and final line total. Explain the screenshot's ₹126.92 is before GST and the estimate line becomes ₹149.77.
2. **PMC:** base, eligible impact, vendor-payable amount, existing Lisno fee formula, discount if applicable, GST basis and vendor/Lisno payment destinations. Use observed code/test outputs; do not assume the non-PMC formula or GST routing applies to PMC.

Label example inputs clearly and distinguish line arithmetic from any whole-document rounding. Confirm saved Configuration and historical approved amounts were not rewritten.

## Parallelism and rollback

Keep one parent task in progress. In Mode A, settle the shared arithmetic contract before delegating independent backend/frontend slices. Use native subagents with explicit file ownership; complete integrity review before final verification. In Mode B, perform the same work inline. No subagents before execution-mode selection.

Rollback is confined to this change's code edits against the captured dirty-worktree baseline. Preserve earlier changes. No data rollback or migration is required.

## Execution record

- Captured dirty-path/full tracked diff and prior helper/untracked test snapshots under `/tmp/lisno-margin-baseline/`.
- Shared helper now uses canonical Configuration adjusted-unit/quantity rounding followed by gross-margin division; current non-PMC formula marker is `configuration_margin_v3`. Base-cost impact remains a separate breakdown value, not the entire selling-price increase.
- Direct fixture evaluation reproduces screenshot: ₹75 base, ₹7.50 impact, ₹126.92 before GST, ₹149.77 after GST; impact-free standard rate including GST is ₹136.15. ₹200/15%/10% gives ₹258.82 before GST and ₹305.41 after GST.
- PMC unchanged example verified from its existing helper: ₹100 base, 10% eligible impact, 20% fee gives ₹110 vendor amount and ₹22 Lisno fee; tax helper gives ₹25.96 Lisno fee including GST, combined ₹135.96 before any whole-document rounding.
- Primary owns shared arithmetic; backend and frontend writers own non-overlapping consumer/tests slices and preserve unrelated earlier changes.

- Backend consumer audit confirmed no runtime changes beyond the shared helper are needed. In-house component base metadata remains intentionally raw cost; selling evidence uses the shared margin helper.
- Backend regression ownership was split: primary backend writer handled focused/custom/catalogue cases; a second writer handled tier/quotation replica tests. Historical fixture prices remain preserved where tests exercise unchanged saved lines.
- Pre-final evidence: 90 focused backend tests, 182 focused frontend tests, 167 tier/quotation tests passed; current custom/catalogue arithmetic expectations were corrected and the final unequal-project assertion passed its targeted rerun. Two existing catalogue authorization failures remain outside this change.
- Independent integrity review found no confirmed defects. Reviewed canonical rounding, current save/publication validation, component/custom freshness, historical snapshots and PMC isolation.
- Browser QA passed 45 assertions at 1366px/390px using actual components and synthetic fixtures, including PMC toggle, thresholds, fractions and tiers. No page errors/overflow. Primary inspected `signature-390.png`: ₹126.92 subtotal, ₹7.50 base impact, ₹149.77 GST-inclusive line total and ₹136.15 impact-free GST-inclusive standard rate. Artifacts: `/tmp/lisno-margin-qa/`. QA-only server/browser stopped.

## Verified example for final explanation

Final integrated verification:

- Backend focused command listed above: 90 passed across 4 suites (exit 0).
- Backend replica-set command listed above: 338 passed and 2 baseline failures across 4 suites (exit 1). Failures match `/tmp/lowqty-auth-baseline.log`: price-ownership expects HTTP 400 but gets 403; post-approval Sales mode expects `ESTIMATE_PRICING_MODE_FORBIDDEN` but gets `ESTIMATE_SALES_REVISION_REQUEST_REQUIRED`. No new failures identified.
- Frontend focused command listed above, additionally including `src/features/leads/ConfiguredEstimateBuilder.test.tsx`: 182 passed across 6 suites (exit 0). Combined final test result: 610 passed, 2 existing failures.
- Both workspaces: `npm run typecheck` and `npm run build` passed. Frontend retains its existing large-chunk advisory (main JS 4,397.77 kB).
- `git diff --check` and `git status --short` passed; unrelated dirty work preserved. Logs: `/tmp/lisno-margin-final-*.log`; status: `/tmp/lisno-margin-final-status.txt`.
- Runtime change: `backend/src/domain/estimate-profit.ts`. Regression updates: backend `estimate-mode-pricing`, `estimate-low-quantity`, `estimate-custom-costing.replica-set`, `estimator-catalogue-estimate.replica-set`, `estimate-tiers.replica-set`, and `quotation-edits.replica-set` tests; frontend `configuredEstimate.lowQuantity.test.tsx` and `ConfiguredEstimateBuilder.sellingPrice.test.tsx`.
- Acceptance A1–A7 covered by arithmetic, freshness/history, lifecycle tests and integrity review; rendered checks cover user-visible behavior; A8 calculations recorded below.
- Full repository suites and OCR checks were not run. No lint script exists. Replica tests used isolated temporary MongoDB; no application database changes, migrations, installs, seeds, commits or deployment. Ignored build outputs: `backend/dist`, `frontend/dist`, TypeScript incremental artifacts.

For quantity 1, eligible 10% low-quantity impact and zero discount:

- Non-PMC screenshot: ₹75 + ₹7.50 = ₹82.50 adjusted base; maximum gross margin 35% gives ₹82.50 / 0.65 = ₹126.92, including ₹44.42 margin; GST ₹22.85 gives ₹149.77 payable to Lisno at line level.
- PMC comparison with the same ₹75 base and existing 20% PMC fee: vendor amount ₹75 + ₹7.50 = ₹82.50; Lisno fee ₹82.50 × 20% = ₹16.50; GST on that fee ₹2.97 gives ₹19.47 to Lisno. Combined line-level payable is ₹101.97 (₹82.50 vendor + ₹19.47 Lisno). The actual browser PMC fixture verified these vendor/fee values.
- These are line-level examples. Existing whole-estimate rounding remains separate. No saved Configuration values or approved historical amounts were rewritten.
