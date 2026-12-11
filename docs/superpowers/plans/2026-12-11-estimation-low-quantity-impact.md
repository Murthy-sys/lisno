# Estimation low-quantity impact implementation plan

Status: specification and task plan approved; Mode A selected. Implementation, independent integrity review and scoped final verification complete. Known baseline failures are documented below.

Source of truth: [approved specification](../specs/2026-12-11-estimation-low-quantity-impact-design.md).

## Outcome and boundaries
Apply the exact selected Main Line/tier/scope Impact (%) when entered quantity <= configured Low Quantity Limit. Preserve the existing estimation profit formulas, PMC fee/vendor split, discount rules and GST allocation. GST follows the adjusted taxable subtotal. Existing approved/published records remain immutable.

This is financial calculation work spanning shared arithmetic, catalogue metadata, backend persistence validation, component/aggregate pricing and frontend presentation. Primary owns the shared contract, integration, evidence and historical compatibility decisions. Keep one parent stage in progress. No live migration, seed, backfill, deployment, commits or customer communication.

## 1. Baseline, source trace and contract freeze
Owner: primary. Depends on execution-mode selection. Acceptance: A1–A7.

- Capture fresh dirty paths and per-target snapshots, including untracked files. Preserve recent vendor changes and all unrelated work.
- Trace current Configuration resolution through estimator-catalogue, tier projection, estimate save, quotation refresh, component/aggregate preview and custom/manual boundaries. Verify latest saved draft else active revision and stable Main Line/tier identity.
- Inspect all consumers of `calculateEstimateSellingAmountPaise`: it is shared with frontend via `shared/estimation/estimateProfit.ts` and is also used for unconfigured/manual and custom price arithmetic.
- Freeze additive per-scope metadata for low quantity: exact canonical limit and normalized configured impact basis points, with explicit separation of policy-bearing configured scopes from intentional unconfigured/manual arithmetic. Required missing configuration must not become a no-impact scope by accident.
- Preserve existing omitted-impact normalization where Configuration defines it, distinguish explicit zero, and validate the limit against the selected UOM scale.
- Specify the shared calculation breakdown without leaking cost/profit details to restricted clients. Non-PMC order: existing per-scope rounded pre-tax selling amount, then rounded eligible impact, then sum scopes. PMC keeps existing adjusted-base order and rounding.
- Separate standard catalogue unit-rate derivation from measured-quantity impact eligibility. A helper invocation with quantity 1 must not activate a low band for an actual above-limit line. Decide whether rate metadata remains standard with a separate applied-impact display or exposes a measured-quantity effective rate; both must derive from the exact line calculation and remain consistent with existing rate validation.
- Trace component/aggregate formula evidence. Version new formula/fingerprint evidence as necessary so stale editable evidence is rejected/refreshed while immutable historical artifacts still render their recorded amounts.
- Record exact contract decisions and ownership before writers begin. No calculation migration or historical record mutation.

## 2. Backend and shared arithmetic implementation
Owner: backend slice, including shared exports. Depends on task 1. Acceptance: A1, A2, A4–A7.

Affected areas, subject to the traced dependency boundary:
- `backend/src/domain/estimate-profit.ts`
- `backend/src/domain/estimate-mode-pricing.ts`
- `shared/estimation/estimateProfit.ts`
- `backend/src/services/estimator-catalogue.service.ts`
- `backend/src/openapi.ts` estimation pricing schemas
- `backend/src/services/estimate-component-pricing.service.ts`
- Component/aggregate evidence domains and OpenAPI only where required by formula compatibility
- `backend/src/routes/estimates.ts`, `estimate-tiers.service.ts`, `quotation.service.ts` where needed for authoritative recomputation/validation
- Existing custom/revision/assistant pricing consumers only as needed to preserve their intended no-policy or already-adjusted behavior.

Tasks:
- Carry selected tier/scope limit and impact through configured non-PMC pricing rather than dropping them.
- Extend shared calculation using exact scaled-decimal threshold comparison, integer-paise percentage rounding and checked sums. Above-limit and zero-impact results must match current formulas exactly.
- Retain current PMC impact behavior and prove exact-once application; do not reuse simulator gross-margin formulas in the additive-profit estimation path.
- Supply each component's labor/material policy independently, preserving existing selection, attribution and aggregate visibility. Do not apply another surcharge to the already adjusted sum.
- Recompute and validate editable saved lines against current source/version and entered quantity. Reject forged/stale amounts through existing errors. Ensure missing configured policy cannot fall through to a plain-rate fallback.
- Preserve explicit unconfigured/manual, approved custom and immutable historical semantics. Audit custom and project-assistant helper calls to prevent unintended global surcharges.
- Keep GST calculation downstream; preserve existing taxable scopes and PMC split. Ensure quote generation uses authoritative adjusted amounts rather than repricing recorded history.

Focused regression coverage:
- Below/equal/above limits for all tiers and all supported delivery modes, with unequal limits/impacts by tier to detect wrong-source reuse.
- Fractional UOM equality, zero quantity/impact, large impact, invalid/missing settings and overflow.
- Existing additive-profit rounding, impact rounding, multi-scope sum and PMC exact-once calculation.
- Two unequal projects; multiple unequal lines/components; total/subtotal/GST reconciliation.
- Current Configuration refresh, stale/forged values, saved/reopened drafts and unchanged approved/published artifacts.

## 3. Frontend estimation integration
Owner: frontend slice. Depends on frozen task 1 contract; may run alongside task 2 in Mode A. Acceptance: A1–A5, A8.

Affected areas:
- `frontend/src/features/leads/estimationCatalogueApi.ts`
- `configuredEstimate.ts`, `ConfiguredEstimateBuilder.tsx`
- Component/aggregate pricing readers and fixtures only where the shared evidence contract changes
- Existing client tier/quotation presentations only where necessary for consistent newly computed totals and impact indication.

Tasks:
- Consume the same shared calculator and exact selected-tier metadata; do not duplicate formulas in UI.
- Recalculate line amount and compact applied-impact indication when quantity, tier, pricing mode or Configuration revision changes.
- Fix the current unit-price path that calls `calculateEstimateSellingAmountPaise(..., 1, 0)` so it cannot evaluate low-quantity eligibility using 1 instead of entered quantity. Follow the frozen rate presentation/validation contract.
- Preserve server-derived component/aggregate prices and role-based hiding of internal costs; do not locally invent component pricing.
- Keep GST-inclusive display, subtotals and final amounts consistent with backend responses. Do not add a duplicate impact row into charge totals.
- Handle missing/incompatible policy with the existing pricing-review state. Preserve historical read-only amounts and existing manual/custom controls.
- Keep existing compact font/spacing. Add only a concise applied-impact indication in existing pricing detail and accessible review text.

Rendered regressions:
- Threshold crossing by quantity edit; exact equality; zero impact; three tiers with distinct settings.
- Unit-rate/line-total consistency above and below threshold.
- PMC and non-PMC; split/component/aggregate results; GST and stale preview refresh.
- Current-source review state and historical read-only values; no internal margin disclosure.

## 4. Integration and financial integrity review
Owner: primary; independent `integrity_reviewer` in Mode A. Depends on completed writers. Acceptance: A1–A8.

- Compare backend and frontend results for a single shared matrix with exact expected paise values.
- Review all helper call sites, unit-rate computations and fallback paths for dropped policy or double impact.
- Trace estimate draft/save/reopen, tier selection, publication/quotation and historical evidence reads.
- Confirm new formula identifiers do not make existing immutable history unreadable or silently reprice it.
- Review source/version authorization and any transactional changes; retain existing CAS/approval semantics.
- Resolve confirmed findings before final verification and compare changes to the initial snapshots.

## 5. Final verification
Owner: primary; `verification_runner` after integrity review in Mode A. Acceptance: A1–A8.

Run focused tests first, adding the new low-quantity matrix suite and exact affected consumer tests identified in task 1:

Backend core candidate suites:
```sh
npm test -- tests/estimate-mode-pricing.test.ts tests/estimate-pmc-payment-split.test.ts tests/estimate-component-pricing-contract.test.ts tests/estimate-total-rounding.test.ts tests/estimate-price-ownership.test.ts tests/estimate-pricing-mode-policy.test.ts tests/estimate-in-house-presentation.test.ts
```
Serial replica-set lanes for changed save/tier/quotation paths:
```sh
npm test -- --maxWorkers=1 tests/estimator-catalogue-estimate.replica-set.test.ts tests/estimate-tiers.replica-set.test.ts tests/quotation-edits.replica-set.test.ts
```
Add affected approval/publication/custom/assistant suites when those consumers or evidence compatibility change. Do not execute concurrent Mongo integration lanes. Run backend `npm run typecheck` and `npm run build`.

Frontend candidate suites:
```sh
npm test -- src/features/leads/ConfiguredEstimateBuilder.sellingPrice.test.tsx src/features/leads/LeadEstimateWorkspace.tiers.test.tsx src/features/leads/configuredEstimate.componentPricing.test.tsx src/features/leads/configuredEstimate.aggregatePricing.test.ts src/features/estimates/estimateGstPresentation.test.ts
```
Add new quantity-boundary and relevant quotation/client projection suites. Run frontend `npm run typecheck` and `npm run build`.

Browser verification with synthetic data and real estimation components:
- Desktop/mobile threshold crossing, equality and tier/mode switches.
- Correct adjusted amount, GST-inclusive totals and concise explanation.
- Missing configuration and stale pricing states; keyboard/accessibility and no overflow.
- No live approval, publication, payment or customer action.

Run `git diff --check`, `git status --short` and baseline reconciliation. No lint script exists. Full suites are warranted only if shared-consumer impact or unresolved failures exceed focused coverage. Document exact checks, warnings and unrun checks.

## Execution mode and parallel ownership
- Mode A: primary freezes shared arithmetic/contracts first. Backend owns backend and shared files; frontend owns frontend files. Independent source/compatibility audits may run before those writers, but do not overlap writers on contracts. Writer findings that change contract return to primary before proceeding. Integrity review and final verification run sequentially on the integrated worktree.
- Mode B: primary performs the same stages inline.
- No subagents or implementation before execution-mode selection. No dependency installation is expected.

## Handoff
Record exact applied formulas/rounding, configuration lineage, affected files, compatibility behavior and test/browser evidence. State any unsupported legacy configuration clearly. No live migration or historical repricing is part of this task. Report generated temporary logs/screenshots/build outputs without committing them.

## Frozen implementation contract
Baseline `/tmp/lisno-low-quantity-baseline` captured the two dirty task documents; product sources were clean at implementation start.

- Extend EstimateProfitScope with optional `lowQuantity: { limit: string; impactBps: number }`. Absence is reserved for intentional policy-free/manual or legacy arithmetic. Current Configuration resolvers must emit valid policy or an unavailable configured scope, never omit invalid policy and fall through to ordinary pricing. Empty scope arrays may represent unavailable configured pricing because the calculator returns null.
- Shared exports: `calculateEstimateSellingBreakdown(scopes, quantity, scale)` returns `{ baseSellingPaise, lowQuantityImpactPaise, totalPaise }` or null; `calculateEstimateSellingAmountPaise` returns its total; `calculateEstimateStandardSellingAmountPaise` retains existing no-impact standard-rate semantics. Exact entered quantity determines eligibility.
- Preserve per-scope rounded additive selling amount, then round eligible impact, then sum safely. Standard catalogue/stored rate remains unchanged. UI labels it clearly and shows adjustment separately rather than evaluating eligibility at quantity 1.
- Component/aggregate evidence retains its v1 structural envelope, reads recorded historical money, and uses a new calculation marker in current inputFingerprint. Optional `lowQuantityImpactPaise` (selling-only amount) is allowed in newly generated evidence/readers/OpenAPI; absent historical evidence is not recomputed. Aggregate projection includes only this public selling amount, never raw settings.
- Custom non-PMC context gets explicit new formula fingerprint identity for new governed cost approvals; stale editable custom approvals require explicit review rather than silent surcharge. Historical stored decisions/artifacts remain untouched. Approved manual selling-rate revision arithmetic stays policy-free.
- PMC arithmetic and split remain unchanged. No secondary impact application. Missing/invalid settings fail through existing review states.
- Client tier choices must not extrapolate a fixed standard non-PMC rate after quantity edits across a threshold. Pending server recalculation is acceptable (as with aggregate pricing); preserve saved published values. No customer cost/profit policy exposure.
- Backend/shared writer owns backend and shared files; frontend writer owns frontend files only. Primary owns documents/integration. All changes remain within the approved spec and require no data migration.

### Corrected PMC source evidence
Implementation tracing found configured_base explicitly zeroes impact. The estimation helper will select the existing vendor_cost branch instead: same additive PMC fee/discount/rounding logic, but configured impact enabled once. No global simulator changes. Verify unchanged above-limit/zero-impact results and new below/equal vendor/Lisno/GST splits. Include affected PMC custom formula identity in explicit stale-approval review, without rewriting historical decisions. Frontend may show the measured Lisno fee increment as “Low quantity impact included in Lisno fee”; never label vendor impact as Lisno revenue.

## Integration progress and baseline evidence
Core implementation and frontend presentation are in place; static integrity review is clear, including the later editable-GET review flag for missing non-PMC policy. Current invalid pricing can retain recorded draft values for history but must show incomplete and fail publication.

Primary owns only fixture-response updates in LeadEstimateWorkspace.test.tsx, LeadEstimateWorkspace.firstSubmit.test.tsx and LeadEstimateWorkspace.catalogue.test.tsx. These synthesize explicit zero-impact Configuration policies at response time to preserve tests of mutable catalogue rates. Frontend writer owns the shared fixture helper and all other frontend changes.

Preexisting failures were reproduced in isolated unchanged HEAD archives without reverting the shared worktree:
- Backend: two Sales-authorization assertion mismatches, `/tmp/lisno-lowqty-auth-baseline` and `/tmp/lowqty-auth-baseline.log`.
- Frontend: eight failures in workspace/catalogue suites, `/tmp/lisno-lowqty-frontend-baseline` and `/tmp/lisno-lowqty-frontend-baseline.log` (74 passed, 8 failed). Current corresponding suites reproduce the same eight failures; first-submit adds 20 passing tests. No unrelated expectations were changed.

Final integrated verification remains pending; writer/preliminary test counts are not final completion evidence.

## Final verification in progress
Frontend final 12-suite run: 312 passed, 8 failed; the failure-name set exactly matches the isolated unchanged-HEAD baseline. Browser final rerun passed 163 assertions with real components and synthetic responses; no console errors or page overflow. Evidence: `/tmp/lisno-lowqty-qa/`. Primary inspected `regular-390.png` and `regular-1366-total.png`; existing compact layout preserved. Isolated browser/server stopped.

Backend/shared writers have stopped. Final verifier owns the 12 core suites, five serial replica suites and both workspace typechecks/builds. The final hydration fix was independently reviewed and preserves stored amounts while flagging editable missing-policy data.

## Final handoff
Final integrated result: **916 tests executed, 906 passed, 10 preexisting failures; no new failure names/assertions in the selected suites.** Both workspace typechecks and production builds passed. Frontend build retains the chunk-size warning above 500 kB. `git diff --check` and `git status --short` passed. No lint script exists.

Exact verification commands (run in the named workspace):

```sh
# backend core: 249 passed
npm test -- tests/estimate-low-quantity.test.ts tests/estimate-mode-pricing.test.ts tests/estimate-pmc-payment-split.test.ts tests/estimate-component-pricing-contract.test.ts tests/estimate-total-rounding.test.ts tests/estimate-price-ownership.test.ts tests/estimate-pricing-mode-policy.test.ts tests/estimate-in-house-presentation.test.ts tests/project-assistant-estimate.test.ts tests/estimate-custom-costing-routes.test.ts tests/estimate-publication.test.ts tests/client-quotation-projection.test.ts
# backend serial integration: 345 passed, 2 baseline authorization failures
npm test -- --maxWorkers=1 tests/estimator-catalogue-estimate.replica-set.test.ts tests/estimate-tiers.replica-set.test.ts tests/quotation-edits.replica-set.test.ts tests/estimate-custom-costing.replica-set.test.ts tests/project-assistant-estimate.replica-set.test.ts
# frontend: 312 passed, 8 baseline UI failures
npm test -- src/features/leads/configuredEstimate.lowQuantity.test.tsx src/features/leads/ConfiguredEstimateBuilder.sellingPrice.test.tsx src/features/leads/LeadEstimateWorkspace.tiers.test.tsx src/features/leads/configuredEstimate.componentPricing.test.tsx src/features/leads/configuredEstimate.aggregatePricing.test.ts src/features/client/ClientQuotationLine.description.test.tsx src/features/estimates/estimateGstPresentation.test.ts src/features/leads/configuredEstimate.test.ts src/features/leads/ConfiguredEstimateBuilder.test.tsx src/features/leads/LeadEstimateWorkspace.test.tsx src/features/leads/LeadEstimateWorkspace.firstSubmit.test.tsx src/features/leads/LeadEstimateWorkspace.catalogue.test.tsx
# both workspaces
npm run typecheck
npm run build
```

Final logs: `/tmp/lisno-lowqty-final-*.log`; scope inventory: `/tmp/lisno-lowqty-final-scope.json`. Baseline failures are retained, not weakened or silently excluded. Their exact test names and error output are in the final logs and matching isolated-HEAD logs cited above. Full repository/OCR suites were not run. Replica tests used isolated test databases; loopback test binding required authorized escalation.

Affected implementation: backend estimate-profit/mode/PMC helpers, configured catalogue/source resolution, component/aggregate evidence readers and schemas, editable estimate readiness projection, custom/assistant pricing, shared estimation exports/mirrors; frontend configured estimation calculation/detail and client pending-price display. Test fixtures and focused regression suites updated. No CSS, dependencies or permission changes.

Visual verification: 163 assertions passed with real components and synthetic responses at desktop/mobile widths, covering all tier boundaries, PMC, split/aggregate evidence, invalid policies, zero/fractional quantities, historical records and keyboard actions. No console errors or page overflow. Screenshots/logs are temporary under `/tmp/lisno-lowqty-qa/`. Build artifacts are generated under backend/dist, frontend/dist and TypeScript caches.

Outcome: eligible entered quantities receive the selected configured impact once; existing profit and PMC split formulas remain intact; GST follows the adjusted taxable subtotal. Standard rate metadata remains standard and applied impact is shown separately. Historical records remain recorded values; editable stale custom/component pricing requires explicit refresh/reapproval. No live data repair, migration, backend restart, deployment, commit, push or customer communication was performed.
