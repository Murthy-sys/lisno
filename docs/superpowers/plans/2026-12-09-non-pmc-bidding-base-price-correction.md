# Non-PMC bidding base-price correction: implementation plan

Date: 2026-12-09. Status: specification and task plan approved; Mode A implementation authorized. Phases 1–5 completed locally with the verification limitations recorded below; not deployed.

Source of truth: [approved specification](../specs/2026-12-09-non-pmc-bidding-base-price-correction-design.md).

## Outcome and invariants

Sub-vendor bidding uses one common configured Main Line base rate for all invited vendors. In-house bidding uses the applicable saved Material plus Labour bases. Multiply by approved quantity with the established precision rules. Customer-approved amounts, adjusted execution costs and vendor quotations remain separate values. Custom Items retain Designer-approved saved base costs.

No low-quantity adjustment, margin, discount, GST, vendor-specific price or project-only override may become this common bidding reference. Missing required source evidence is unavailable, not zero or a selling-price fallback. Preserve saved execution-mode authority and historical invitations, quotations, approvals and orders.

## Current code validation

- `project-purchase-order-mode.service.ts` already batches current Main Line revisions, Configuration sections and approved Custom Item costs. It defaults to reading project overrides and injects them into the calculation. Therefore, simply copying the existing preview base would not prove that a Sub-vendor reference came from shared Configuration.
- `procurement-basket-projection.ts` provides base, adjusted and selling amounts separately. `ProcurementBasketScopePanel.tsx` currently combines a base-rate column with adjusted-cost totals. Correct bidding labels and totals must use the same explicit reference projection.
- The outgoing BOQ currently carries `approvedQuoteAmountPaise`; `VendorBoqPublicPage.tsx` labels it “Our quoted amount”. Preserve its customer-history meaning and add a separate frozen bidding reference.
- Native basket rows currently show approved amounts and adjusted costs. Their contract and rendering must receive the same new reference rather than calculate another amount locally.
- Current worktree has only the new specification untracked. Capture status, hashes and target diffs again before implementation. Earlier requirement-bidding files are absent; restoring that architecture is outside this correction.

## Dependency-ordered work

Keep one parent phase in progress. The primary owns contracts and cross-layer integration. Parallel work is conditional on the later execution-mode choice, not authorized by this plan alone.

### 1. Baseline and configured reference contract

Owner: primary/backend integrator. Depends on task-plan approval and execution-mode selection.

Capture the actual worktree baseline. Trace the painting Main Line by stable ID through its current saved revision, selected mode, UOM and selected components. If the local saved data is available, read it without mutation to explain the screenshot's ₹400; otherwise report that numeric verification remains unavailable and use clearly synthetic test values.

Files:

- Add `backend/src/contracts/procurement-bidding-base.ts` for the internal ready/unavailable reference, immutable snapshot and public allowlist types.
- Add `backend/src/domain/procurement-bidding-base.ts` for checked aggregation and quantity extension using existing money/decimal helpers.
- Modify `backend/src/services/project-purchase-order-mode.service.ts` to project Configuration-owned reference evidence during its existing batched read, before project overrides are applied. Prefer an additive optional sink or result field; do not change ordinary mode calculations or run an extra full resolver per line.
- Modify `backend/src/domain/project-purchase-order-mode.ts` only if an additive source projection type/helper is necessary; existing estimate/order calculation outputs stay unchanged.
- Add `backend/tests/procurement-bidding-base.test.ts`; extend `backend/tests/project-purchase-order-mode.replica-set.test.ts` and `backend/tests/procurement-custom-cost-source.replica-set.test.ts` for source authority.

Models read, not reconfigured: Main Line/revision/section/UOM models, saved mode decisions, approved Custom Item evidence and project-rate records. Reuse `procurement-custom-cost-source.service.ts`; modify only its Procurement read projection if the required approved-base evidence is not already available.

Freeze the contract before client work: reference state, unit rate, extended total, currency, quantity/UOM and internal source identity. Public projection contains only the quoting amounts and appropriate scope/unit information. An unavailable reference has a typed reason and no invented amount.

Exit: asymmetric Sub-vendor/In-house fixtures, project overrides, fractional quantities, component deduplication, missing costs and Custom Item bases prove the correct source and paise values.

### 2. Basket projection and immutable BOQ snapshot

Owner: backend integrator. Depends on 1; shared service/model writes remain sequential.

Files:

- `backend/src/domain/procurement-basket-projection.ts`
- `backend/src/services/procurement-basket.service.ts`
- `backend/src/domain/procurement-basket-tender.ts`
- `backend/src/models/ProcurementBasketTender.ts`
- `backend/src/services/procurement-basket-tender-support.service.ts`
- `backend/src/services/procurement-basket-enquiry.service.ts`
- `backend/src/services/procurement-basket-boq-mailer.ts` only where message content serializes price information.
- `backend/src/services/procurement-basket-reconciliation.service.ts` only if the new reference identity requires a compatibility check; do not rewrite old BOQs.

Expose the backend reference on applicable Non-PMC basket lines. Freeze it in new BOQ revisions and include its identity in new digest/freshness comparisons. Keep historical digest interpretation intact when the optional field is absent. Dispatch must recheck current mode/source/configuration under existing transaction fences; it must not accept a client-provided authoritative price.

Public inspect, resend, counteroffer and shared-link paths use the appropriate stored BOQ snapshot. New Non-PMC invitations display the bidding reference, not the approved selling amount. Legacy invitations keep their existing historical behavior without retroactive recalculation. Preserve preflight-before-write mail behavior and existing permissions.

APIs remain existing basket list/detail, enquiry create/update/read, dispatch/batch/resend/counteroffer, history and `/vendor-boq/inspect`/`submit`. Changes are additive DTO fields and server validation, not new endpoints. No canonical route-operation changes are expected.

Tests: extend `backend/tests/procurement-basket-domain.test.ts`, `backend/tests/procurement-basket-tender.replica-set.test.ts` and `backend/tests/procurement-basket-routes.test.ts`. Verify equal references across two vendors with unequal own prices; changed Configuration between preview and dispatch; mode/source races; replay; frozen history; public privacy; and disabled/failed delivery with no unintended writes.

### 3. Web, native and API documentation

Depends on frozen contract from 1; integrate after 2. In Mode A, web and native can work independently on their exclusive paths while the primary owns backend/API integration. In Mode B, implement sequentially.

Web owner files under `frontend/src/features/procurement/`:

- `procurementBasketApi.ts`, `ProcurementBasketScopePanel.tsx`, `ProcurementBasketEnquiry.tsx`, `VendorBoqPublicPage.tsx`.
- `ProcurementBasketModeEditor.tsx` and `ProcurementBasketBaseRateEditor.tsx` only for reference refresh and clear separation of saved shared pricing from project-only edits. Do not remove or repurpose the existing project-override workflow.
- `ProcurementBasketHistory.tsx` for stored reference versus historical absence.
- `procurementBasketScope.css`, `procurementBasketEnquiry.css`, `procurementBasket.css` only for necessary responsive layout adjustments.
- Tests: `ProcurementBasketWorkspace.test.tsx`, `ProcurementBasketModeEditor.test.tsx`, `procurementBasketApi.test.ts`, `VendorBoqPublicPage.test.tsx`, `ProcurementBasketHistory.test.tsx`.

Show “Bidding base per unit” and “Bidding reference total” consistently. Keep approved customer amounts separately labelled. Do not sum PMC/customer values into a Non-PMC bidding subtotal; retain existing PMC presentation and distinguish mixed-basket totals. Unsaved mode previews must be visibly provisional. Missing prices, stale data, loading and errors remain explicit; retry preserves user input.

Native owner files under `mobile/src/features/procurement/`:

- `procurementBasketApi.ts`, `ProcurementBasketsPanel.tsx`, `ProcurementEnquiryPanel.tsx`.
- `ProcurementModeEditor.tsx` only if its save invalidation does not refresh the reference.
- `ProcurementNativeFlows.test.tsx`, `procurementApi.native.test.ts`.

Primary API files: `backend/src/openapi/procurement-basket-tender.ts`, and `backend/src/openapi/procurement-basket-operations.ts` only where needed for basket DTOs. Extend `backend/tests/api-docs.test.ts` with the additive contract and public-field assertions. Route files remain unchanged unless runtime response shaping needs to explicitly allowlist the new fields.

Exit: the same saved mode gives the same amounts across Procurement web/native and the outgoing vendor view. Public views omit private breakdowns and Configuration identity. Verify keyboard/focus, narrow screens and mode-switch invalidation without redesigning the screen.

### 4. Integrated review and verification

Depends on 1–3 with writers finished. Mode A uses an independent integrity reviewer followed by a verification runner. Mode B performs equivalent checks inline.

Run focused checks first:

- Backend: new base-reference unit tests; mode/custom-cost/tender replica tests; basket domain/routes and API-doc tests.
- Regression: `project-purchase-order-basket-issue.replica-set.test.ts`, `project-purchase-order-basket-monitor.replica-set.test.ts`, `procurement-basket-base-rate-routes.test.ts`, and affected PMC/approval tests selected from the final call graph. Demonstrate that references do not become order/Finance authority.
- Web: changed Procurement tests, followed by `npm test -- src/features/procurement`.
- Native: `npm test -- --runInBand src/features/procurement`.
- Typechecks and production builds for backend/frontend; mobile typecheck and Android export. Broaden tests once as warranted by the shared calculation/BOQ contract changes; independently classify failures against the captured current baseline.
- Browser checks at 1440/768/390px with actual components and synthetic data; no real invitation. Device/export and authenticated end-to-end limitations must be stated honestly.
- Final `git diff --check`, status and baseline-preservation comparison. No lint script is assumed.

Acceptance trace: phase 1 proves source/math rules; phase 2 proves common invitations, history, concurrency and privacy; phase 3 proves consistent presentation and saved-mode behavior; phase 4 verifies PMC/order/Finance and legacy compatibility boundaries.

### 5. Handoff and rollout boundary

No data backfill or index migration is planned. Optional snapshot fields preserve historical records without inventing values. Keep compatible readers if rolling back presentation; do not roll back dispatch to a version that cannot honor newly stored references. If rollback is needed, pause affected dispatch while retaining historical reads and orders.

Report actual numeric evidence for the painting item if available, synthetic test expectations separately, affected files, exact checks/results, remaining limits and generated artifact paths. No commit, push, deployment, live database change or real communication is included. Enabling changes in a live environment requires that action and target to be separately authorized.

## Open decisions and approval boundary

The common Main Line Sub-vendor rule and Material-plus-Labour In-house rule are resolved. No additional business confirmation is required. This plan authorizes no application edits by itself. After task-plan approval, ask for execution mode A or B once; implementation follows that choice.

## Execution record

- User approved specification, task plan and Mode A.
- Worktree baseline captured at `/var/folders/8j/zd8v148d3qs4hdqtz2sncbjm0000gn/T/lisno-bidding-base-baseline-9hlwi0yj`; only this task’s two documents were untracked.
- Primary owns shared bidding-base contract, OpenAPI, integration and plan; backend owner owns pricing/tender implementation; web/native owners are separate.

- Read-only local data verification: the approved painting source (estimate version 6) uses signature tier and quantity 1,500; saved Procurement mode is In-house. Current saved active Configuration has Sub-vendor ₹200/unit and In-house Labour ₹200 + Material ₹200/unit. Thus expected common references are ₹3,00,000 and ₹6,00,000 respectively. The screenshot’s ₹400 In-house rate agrees with saved configuration. No database or index writes were performed.
- Source projection is implemented using an optional sink in the existing batched resolver/preparation read, used only by basket reads. It does not change ordinary order calculations/digests. Hidden component disclosure retains aggregate pricing and redacts component provenance; existing visibility is presentation-only.
- Web focused 114/114 tests passed; native focused 26/26 passed. Mobile typecheck’s existing `DesignSignoffPanel.tsx:62` missing `awaiting_designer_renders` label was reproduced independently from HEAD in `/var/folders/8j/zd8v148d3qs4hdqtz2sncbjm0000gn/T/lisno-bidding-base-mobile-baseline-8e9497ap`; no unrelated code was changed.


### Integrated verification and scope record

- Backend and frontend typechecks and production builds passed. Frontend build retains its large-chunk warning. Android `npm run export:android` passed; `npm test -- --runInBand src/features/procurement` passed 87 tests across 12 suites.
- Frontend `npm test -- src/features/procurement` exercised 723 tests: 722 passed and an unchanged vendor-assignment test timed out. A lower-concurrency rerun again passed 722 with a different vendor-profile timeout. Both affected files then passed together with `--maxWorkers=1` (76/76); changed-screen final lane passed 67/67. The broad suite was not uniformly green in a single run, so these timing failures remain disclosed.
- Read-only integrity review found no confirmed implementation defect. Review of the subsequent order-test fixture update confirmed matching source identity and unchanged assertions.
- Browser checks used actual ScopePanel and public BOQ components with synthetic responses at 1440, 768 and 390px: no document overflow; zero WCAG A/AA axe violations; keyboard focus and horizontal table scrolling verified. No real invitations were sent. Temporary harness/screenshots and task-owned Playwright files were removed; the task-owned Vite server/browser were stopped.
- Baseline file-hash comparison found no missing files and only assigned source/test/plan changes. The tracked Expo export log was restored to its captured clean baseline after export. No dependencies or lockfiles changed.
- Generated verification outputs: `backend/dist`, `frontend/dist`, `mobile/dist/android` (local build/export artifacts); detailed test logs under `/private/tmp/lisno-bidding-base-*` and `/private/tmp/lisno-base-final-*`. No artifacts are staged or committed.
- Unrun: full repository suites, physical-device testing, authenticated live end-to-end dispatch, and a single end-to-end real-resolver Configuration-change race test. Resolver source rules and dispatch concurrency fences were verified in separate test lanes. No migration, index change, live database write, commit, push or deployment was performed.

- Final independent backend verification: 308 passed; seven failures reproduced on unchanged HEAD (six existing API-documentation mismatches and one unrelated Project Manager inspection-assignment fixture). No correction-specific failure remains. Backend commands:
  - `npm run typecheck && npm run build` — passed.
  - `npm test -- tests/procurement-bidding-base.test.ts tests/project-purchase-order-mode.replica-set.test.ts tests/procurement-basket-tender.replica-set.test.ts tests/api-docs.test.ts` — 236 passed / six baseline failures.
  - `npm test -- tests/project-purchase-order-preparation-mode.replica-set.test.ts tests/project-purchase-order-basket-issue.replica-set.test.ts tests/procurement-basket-domain.test.ts` — 72 passed / one baseline failure after the additive test fixture correction.
- Web final `npm run typecheck && npm run build` passed. Mobile `npm run typecheck` remains blocked by the independently reproduced baseline DesignSignoffPanel error noted above. `git diff --check` passed. Repository-wide verification is not completely green; these unrelated failures were not hidden or changed within this pricing correction.
- Local implementation and scope-matched verification are finished. No further business decisions are pending for this correction. Deployment remains outside the authorized task.
