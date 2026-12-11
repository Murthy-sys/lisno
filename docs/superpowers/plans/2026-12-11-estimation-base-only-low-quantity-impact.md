# Base-only low-quantity impact implementation plan

Status: implemented and verified after approval and Mode A selection. Two documented, unrelated authorization baseline test failures remain unchanged.

Source of truth: [approved specification](../specs/2026-12-11-estimation-base-only-low-quantity-impact-design.md). This plan records its approval and supersedes the earlier impact-on-selling calculation only within the approved correction scope.

## Scope and ownership

Correct eligible impact to use the quantity-adjusted base price. Preserve existing profit rounding, GST ordering, selected-tier configuration, PMC fee policy and immutable financial history. No dependencies, schema migration, live data writes, deployment or commits are included.

Primary owns the shared arithmetic contract, `backend/src/domain/estimate-profit.ts`, shared exports if necessary, the formula fingerprint marker, integration and documents. A backend slice may own relevant backend tests and narrowly required component/custom-cost freshness changes. A frontend slice may own configured-estimate tests and any narrowly necessary presentation reconciliation. Agree exact file ownership before delegation; shared helper edits remain with primary. Unrelated Handover Tasks and earlier low-quantity edits must be preserved.

## Dependency-ordered tasks

### 1. Capture baseline and settle arithmetic/freshness boundaries

Owner: primary. Begin after plan approval and execution-mode selection.

- Capture dirty paths and per-target diffs, including untracked tests from the previous low-quantity work. Understand existing edits before assigning any dirty file.
- Trace common helper consumers through standard/sub-vendor, in-house, component, aggregate and current custom-cost paths; identify all formula-marker readers and historical/current evidence distinctions.
- Establish failing regression fixtures for the confirmed ₹200/15%/10% example and the distinct saved Signature ₹75/35%/10% example without changing saved Configuration.
- Confirm the PMC path already derives impact from vendor base and record its fee/split behavior as a preservation invariant.

Acceptance: A1, A2, A4–A6. Deliverable: agreed arithmetic and ownership boundaries with baseline evidence.

### 2. Correct the shared impact basis

Owner: primary. Depends on task 1.

- Retain the existing rounded base-plus-profit selling amount.
- For eligible scopes, calculate impact with BigInt from original base-rate paise, scaled actual quantity and impact basis points; round half up at the final impact division.
- Add the independently rounded impact to the existing selling amount. Do not multiply profit by impact, round an intermediate quantity-adjusted base unnecessarily, or apply GST inside the helper.
- Keep inclusive limit checks, UOM precision validation, overflow handling and standard-rate behavior unchanged.
- Change the formula identity used by current component/custom fingerprints to distinguish the corrected arithmetic. Preserve historical envelope/parser compatibility.
- Add focused helper tests for the two examples, fractional quantities, below/equal/above limit, zero impact/base, malformed inputs, overflow and unequal independently eligible scopes.

Acceptance: A1–A3, A6.

### 3. Verify authoritative backend consumers and historical protection

Owner: backend slice. Depends on task 2's settled helper/marker contract.

- Update impacted mode/tier/component/aggregate/custom-cost expectations to base-only impact, with explicit expected paise rather than assertions that merely reuse the implementation.
- Confirm current save/publication validation agrees with the corrected arithmetic and stale component/custom evidence cannot pass as current.
- Add or extend meaningful regressions proving approved estimates, accepted historical custom-cost evidence and issued artifacts are not recalculated by this change.
- Exercise two unequal lines/projects, independent tier policies and labor/material eligibility to detect policy borrowing or total mismatches.
- Preserve PMC vendor base impact, Lisno fee basis, discount handling and allocation; add a regression demonstrating no duplicate impact or unintended fee change.
- Change services only where needed to enforce the existing freshness contract; no broad refactoring or database writes.

Acceptance: A3–A6.

### 4. Verify frontend preview and displayed breakdown

Owner: frontend slice. Depends on task 2; can run alongside task 3 on non-overlapping paths.

- Ensure shared-helper previews and current component/aggregate responses produce the corrected impact and totals.
- Update focused configured-estimate and rendered-row tests for all three tiers and the ₹295/₹128.33 fixtures.
- Verify standard rate remains the existing GST-inclusive rate before impact; the low-quantity explanation displays ₹20 or ₹7.50 before GST for the corresponding fixture.
- Check quantity changes across the threshold, current Configuration refresh, unavailable policy and stale custom/component pricing states. Preserve read-only approved pricing.
- Keep existing rate-label convention and styling; no dashboard or unrelated UI redesign.

Acceptance: A1–A4, A6, A7.

### 5. Integrate and perform financial integrity review

Owner: primary; integrity reviewer in Mode A, equivalent inline review in Mode B. Depends on tasks 3 and 4.

- Inspect the integrated diff against baseline, confirming no unrelated work was reverted.
- Reconcile helper, frontend preview, saved draft and backend validation in integer paise.
- Review rounding boundaries, fingerprint changes, current-versus-historical evidence, permission preservation and PMC isolation.
- Resolve confirmed findings before final verification. Any material scope expansion returns to specification review rather than silently changing fee or approval policies.

Acceptance: A1–A7.

### 6. Final verification and handoff

Owner: verification runner after review fixes in Mode A; primary in Mode B. Depends on task 5.

Start with these focused backend suites from `backend/`:

```sh
npm test -- tests/estimate-low-quantity.test.ts tests/estimate-mode-pricing.test.ts tests/estimate-component-pricing-contract.test.ts tests/estimate-pmc-payment-split.test.ts
```

Run relevant existing custom-cost, tier and catalogue/save/publication regressions, including `estimate-custom-costing.replica-set.test.ts`, `estimate-tiers.replica-set.test.ts`, `estimator-catalogue-estimate.replica-set.test.ts` and `quotation-edits.replica-set.test.ts`. Use the established isolated replica-set test setup; never seed or mutate the user's application database. Add affected suites found by the consumer audit, not unrelated tests merely to inflate coverage.

Frontend checks from `frontend/`:

```sh
npm test -- src/features/leads/configuredEstimate.lowQuantity.test.tsx src/features/leads/ConfiguredEstimateBuilder.sellingPrice.test.tsx src/features/leads/configuredEstimate.componentPricing.test.tsx src/features/leads/configuredEstimate.test.ts
```

Run additional affected rendered save/approval tests identified during implementation. Run `npm run typecheck` and `npm run build` in both frontend and backend, followed by repository `git diff --check` and `git status --short`. No lint claim: this repository has no lint script.

Use actual rendered components with synthetic pricing fixtures at desktop/mobile widths to verify the base-only impact explanation, final totals and threshold updates. No live customer/estimate mutations. Capture temporary logs/screenshots under `/tmp` or ignored QA output, report their paths and stop QA-only services afterward.

Map verification to A1–A7. Distinguish pre-existing failures with baseline evidence rather than weakening assertions. Final report includes changed files, exact commands/results, unrun checks, remaining risks and confirmation that no migration or external action was performed.

## Parallelism and rollback

Keep one parent task in progress. In Mode A, primary establishes task 2 before independent backend and frontend slices run in parallel; use explicit non-overlapping ownership and communicate the helper/marker contract. Integrity review and final verification follow completed writers sequentially. In Mode B, perform the same tasks inline. No subagents before the user selects Mode A.

Rollback is limited to this correction's code edits against the captured working-tree baseline. Preserve earlier low-quantity and Handover Tasks changes. No data rollback or live migration is required.

## Execution record

- Baseline dirty paths/full tracked diff and copies of prior untracked low-quantity tests captured under `/tmp/lisno-base-impact-baseline/`.
- Reproduced original ₹200 fixture: impact ₹23, subtotal ₹253, GST-inclusive ₹298.54. Corrected helper returns impact ₹20, subtotal ₹250, GST-inclusive ₹295.
- Primary owns shared arithmetic and `base_impact_v2` marker. Backend and frontend writers own non-overlapping tests/consumer slices; earlier low-quantity and Handover Tasks work preserved.
- Preserve the old formula marker specifically in the unchanged PMC custom fingerprint, to avoid invalidating PMC approvals unnecessarily.

- Backend focused checks passed 90 tests; frontend focused checks passed 89 tests. Replica run exposed three obsolete compounded-arithmetic expectations, corrected with a 5-test targeted passing rerun. Two known authorization baseline failures remain outside this correction.
- Added Standard saves for two unequal estimates, custom save/publication for ₹295, stale compounded publication rejection and preserved approval/snapshot history.
- Integrity reviewer found no confirmed defects in the incremental correction.
- Browser QA passed 33 assertions with actual configured-estimate components and synthetic fixtures at 1366px and 390px. Verified ₹295/₹128.33, ₹20/₹7.50 impact, standard rates, inclusive limits, above-limit removal, fractions and tier changes. No page errors/overflow. Primary inspected the mobile ₹295 screenshot. Existing desktop control scrolling remains unchanged; total screenshots scroll the existing control row into view.
- Browser artifacts: `/tmp/lisno-base-impact-qa/`, including `example-1366-total.png`, `example-390.png`, Signature equivalents and `matrix.result.txt`. QA-only browser/server stopped.

## Final verification and handoff

- Final focused backend command from `backend/`: `npm test -- tests/estimate-low-quantity.test.ts tests/estimate-mode-pricing.test.ts tests/estimate-component-pricing-contract.test.ts tests/estimate-pmc-payment-split.test.ts` — 4 files, **90 passed**, exit 0.
- Final frontend run covers `configuredEstimate.lowQuantity.test.tsx`, `ConfiguredEstimateBuilder.sellingPrice.test.tsx`, `configuredEstimate.componentPricing.test.tsx`, `configuredEstimate.test.ts` and `configuredEstimate.customCosting.test.ts` — 5 files, **89 passed**, exit 0. Exact invocation is retained in `/tmp/lisno-base-impact-final-frontend-focus.log`.
- Final backend replica command: `npm test -- tests/estimate-custom-costing.replica-set.test.ts tests/estimate-tiers.replica-set.test.ts tests/estimator-catalogue-estimate.replica-set.test.ts tests/quotation-edits.replica-set.test.ts --fileParallelism=false` — **336 passed, 2 failed**. The two failures are the previously documented catalogue authorization tests for Sales/Designer price ownership and post-approval Sales mode reset/replacement. They match prior baseline failures; no pricing regression remains. Isolated replica execution required sandbox escalation for loopback binding; no application database was used.
- Combined final automated result: **515 passed, 2 pre-existing authorization failures**. Real-component browser verification separately passed **33 assertions**.
- Both `backend` and `frontend`: `npm run typecheck` and `npm run build` passed (exit 0). Frontend retains the existing advisory for chunks above 500 kB. `git diff --check` and `git status --short` passed. Logs/status are under `/tmp/lisno-base-impact-final-*`.
- Production code change is limited to `backend/src/domain/estimate-profit.ts` and `backend/src/services/estimate-custom-costing-pricing.ts`. Regression changes are in backend low-quantity, custom-costing, tier and catalogue tests, plus `frontend/src/features/leads/configuredEstimate.lowQuantity.test.tsx`. Shared frontend consumers already use the corrected helper, so no runtime UI change was needed.
- A1/A2: explicit helper, rendered and save/publication fixtures. A3/A4: tier/quantity/component tests and two unequal Standard estimates. A5: unchanged PMC split and fingerprint compatibility tests. A6: stale current-evidence rejection and preserved snapshot/approval history. A7: rendered unit tests and browser matrix.
- Full repository suites were not run; verification focused on affected financial paths. No lint script exists. No dependencies, live Configuration edits, migrations, external communications, staging, commits or deployment occurred. Ignored build outputs remain in `backend/dist` and `frontend/dist`; existing user services were left running.
