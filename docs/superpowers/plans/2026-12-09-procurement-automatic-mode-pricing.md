# Procurement automatic mode pricing: task plan

Date: 2026-12-09
Status: specification and plan approved; user selected Mode A. Local implementation, independent integrity review and final verification finished with the baseline limitations recorded below. Not deployed.

Source of truth: [approved specification](../specs/2026-12-09-procurement-automatic-mode-pricing-design.md). Its approval resolves Default Configuration as the standard-item bidding authority, independent of estimate tier. The specification retains its original proposal wording as approval history.

## Outcome

A normal Sub-vendor/In-house radio change automatically validates, saves and refreshes server-calculated bidding prices. Standard-item references use Default configured bases; Custom Items use Designer-approved bases. No client price calculation, new invitation side effect or change to customer-approved values.

Keep one parent phase in progress. Do not start writers until this plan is approved and the subsequent execution choice is selected.

## 1. Capture baseline and settle shared state contracts

Owner: primary. Acceptance: A3, A5, A6.

- Capture dirty/untracked paths, file hashes and per-target diffs before writers start. The preceding bidding correction is already dirty across backend, web and native. Preserve it and all unrelated work; no resets, staging or cleanup of others' files.
- Trace Default section applicability and current component identity/selection against Signature. Resolve by stable component IDs, never names. Missing or incompatible Default component evidence must produce unavailable, not fall back to a tier or silently change the chosen scope.
- Reuse latest saved draft/active revision authority and existing dispatch activation rules. Verify both actual saved Labour and Material rates read-only if local data is available; do not infer Material from the screenshot.
- Freeze the internal provenance addition `configurationScope?: "default"` for new standard-item bidding snapshots. Legacy absence remains valid and does not retroactively imply Default; Designer snapshots omit the field. Public amounts-only projection excludes it.
- Define an explicit page-local mode-change lifecycle keyed by source line, saved decision/version and source identity: saving, refreshing, success or failure. It coordinates sibling scope/enquiry components through their parent, not a global event or generic query-refresh heuristic. Shared callbacks carry the successful local operation identity so external changes cannot masquerade as a safe local refresh.
- Pending pricing must block invitation controls before save starts and until authoritative basket/enquiry refresh completes. A refresh failure remains blocked with retry instead of declaring success.

Primary-owned shared files:

- `backend/src/contracts/procurement-bidding-base.ts`
- `backend/src/models/ProcurementBasketTender.ts`
- `backend/src/openapi/procurement-basket-tender.ts`
- `backend/tests/api-docs.test.ts`
- `frontend/src/features/procurement/procurementBasketApi.ts`
- `mobile/src/features/procurement/procurementBasketApi.ts`
- This task plan. The earlier specification/plan remain historical records.

## 2. Use Default costs in the bidding projection

Owner: backend implementer. Depends on phase 1. Acceptance: A2, A5.

Expected files:

- `backend/src/services/project-purchase-order-mode.service.ts`: isolate a Default payload for standard-item bidding; leave ordinary tier-specific mode/estimate/order calculations unchanged. Resolve Default component references and visibility from the actual Default payload, not the Signature projection. Retain Designer-approved Custom Item costs. Publish typed unavailable reasons when Default applicability, required base costs or selected component identity are incomplete.
- `backend/src/domain/procurement-bidding-base.ts`: retain checked integer-paise aggregation/quantity multiplication; extend only for source validation required by the approved rule.
- `backend/src/services/procurement-basket-tender-support.service.ts`: preserve snapshot construction and non-ready rejection; change only if source-provenance validation needs it.
- `backend/tests/procurement-bidding-base.test.ts`
- `backend/tests/project-purchase-order-mode.replica-set.test.ts`
- `backend/tests/procurement-basket-tender.replica-set.test.ts`
- `backend/tests/project-purchase-order-basket-issue.replica-set.test.ts`: adjust only affected mocked ready-reference fixtures when needed.

Read/reuse without broad refactoring: `ai-estimator-knowledge-mode-tiers.ts`, existing component selection/reference helpers, `procurement-custom-cost-source.service.ts`, basket/preparation optional sink, enquiry dispatch/replay/fences and public allowlist.

Do not swap the resolver's main `advanced` payload to Default globally. The bidding projection alone receives Default data. Ensure its revision digest covers the relevant saved configuration and new BOQ digest includes its snapshot. Existing APIs and auth operations remain unchanged; no new pricing request field accepted from clients.

Verification:

- Deliberately unequal Default versus Signature/Premium/Functional rates; unequal Labour versus Material and fractional quantity.
- Missing Default and partially configured components show unavailable. Duplicate components cannot inflate costs; incompatible selected IDs do not silently select other components.
- Project overrides, quantity impacts, margin and GST do not enter the reference. Designer base rather than selling amount remains authoritative.
- Hidden component breakdowns remain private while allowed aggregate amounts remain available.
- Mode/configuration changes during dispatch reject stale state; historical sent snapshots and retries preserve old references.
- Ordinary order preparation remains tier-based and produces unchanged amounts/digests except the intended additive bidding snapshot.

## 3. Automatic radio selection and safe page synchronization

Owner: web implementer. Depends on phase 1 contracts; can proceed alongside phase 2 after execution authorization. Acceptance: A1, A3, A4, A5.

Exclusive files under `frontend/src/features/procurement/`:

- `ProcurementBasketModeEditor.tsx`
- `ProcurementBasketScopePanel.tsx`
- `ProcurementBasketDetailView.tsx`
- `ProcurementBasketEnquiry.tsx`
- `ProcurementBasketScopePanel.test.tsx`
- `ProcurementBasketModeEditor.test.tsx`
- `ProcurementBasketWorkspace.test.tsx`
- `procurementBasketScope.css` and `procurementBasket.css` for necessary layout/focus/status styling only.
- Add `ProcurementBasketAutomaticMode.test.tsx` if separate integrated race/interaction coverage keeps existing suites clearer.

Implementation:

1. Render ordinary Non-PMC radios directly, with accessible grouping and unavailable reasons. Keep PMC behaviour and explicit integrity-recovery review intact. Put project-only execution-cost controls in optional details.
2. Pass the selected radio value into the existing backend calculation/validation and save sequence. Avoid closure reads of stale selected state. Preserve expected estimate source, revision digest, decision version, audit identity and idempotency.
3. Track saving/refreshing at the detail-page boundary so scope prices and enquiry invitation controls respond together. Disable duplicate/racing changes; stale results cannot overwrite a newer source. Show status via an accessible live region and preserve keyboard focus.
4. After a successful save, invalidate/refetch basket list/detail, preparation, enquiry, comparison, award, monitor and invitation preview as appropriate. Treat refresh completion as part of the operation. Render saved radio and reference from consistent authoritative data.
5. On rejected save, restore last confirmed radio and show a useful error. On ambiguous transport failures, refetch authoritative state before enabling retry; do not mint a new idempotency key for the same unresolved attempt.
6. Refresh the loaded BOQ basis automatically only for this operation's new/untouched unsent enquiry. Detect user-edit metadata, sent/reconciled history and concurrent enquiry-version changes. Retain the existing explicit conflict path for those cases. Do not remount the whole editor on every digest update, since that could discard local edits/selections.
7. Preserve still-eligible selected vendors; revalidate eligibility and current basis before dispatch. Radio selection never sends invitations or silently creates a revised sent BOQ.

Tests: ordinary one-click save; no-change radio produces no write; delayed preview/save/refetch; failed save; successful save but failed refresh; unknown network outcome; stale result; two-line pending coordination; frozen/permission/recovery states; new versus edited/sent/concurrent BOQ; vendor selection retention; fixed approved customer amounts. Assert actual network payload values and lifecycle state, not only helper calls.

## 4. Integration, compatibility and final verification

Owner: primary integration, then independent integrity reviewer and verification runner in Mode A. In Mode B, perform the equivalent stages sequentially inline. Depends on all writers finished. Acceptance: A1–A6.

Primary integrates shared contracts and resolves mismatches before review. No reviewer/verification writes overlap active implementation. If findings require edits, rerun affected verification after the final integrated change.

Compatibility checks:

- `mobile/src/features/procurement/procurementApi.native.test.ts` and `ProcurementNativeFlows.test.tsx`: new optional provenance accepted, same server-calculated amounts displayed, legacy absence supported. No native interaction redesign.
- `frontend/src/features/procurement/procurementBasketApi.test.ts`, `VendorBoqPublicPage.test.tsx`, `ProcurementBasketHistory.test.tsx`: historical and public boundaries remain intact; change tests only where this feature affects their contract.

Commands from the applicable workspace:

- Backend focused: `npm test -- tests/procurement-bidding-base.test.ts tests/project-purchase-order-mode.replica-set.test.ts tests/procurement-basket-tender.replica-set.test.ts`.
- Backend regression: preparation-mode, basket-issue, basket-domain and API-doc suites; use isolated replica sets for transactional tests. `npm run typecheck && npm run build`.
- Frontend focused: ModeEditor, ScopePanel, Workspace and new automatic-mode suite if added. Then `npm test -- src/features/procurement --maxWorkers=2`; `npm run typecheck && npm run build`.
- Native: `npm test -- --runInBand src/features/procurement`; `npm run typecheck`. Android export if shared runtime code changes, beyond type-only provenance.
- Browser: actual components with synthetic requests at 1440/768/390px; keyboard radio selection, pending/success/failure, no manual Preview/Save, no stale invitation and no horizontal page overflow. No real vendor communications.
- Final `git diff --check`, status and baseline hash/diff comparison. Remove only task-owned temporary harnesses/screenshots. Report generated build outputs and all unrun checks.

Prior verification found pre-existing API-doc mismatches, a PM inspection fixture failure, a mobile DesignSignoffPanel type error and intermittent unrelated web timeouts. Recheck/classify against the current baseline as relevant; do not silently treat earlier counts as current evidence or expand scope to fix unrelated workflows.

## Dependencies and ownership

Sequence: 1 → (2 and 3, potentially parallel) → 4 → handoff. Primary contract/type changes complete before dependent writers begin. Backend and web ownership is non-overlapping. Primary handles any native type/test additions after contract freeze; neither implementation owner edits shared files without coordination. Preserve the existing dirty content of every assigned target before extending it.

No subagents before the execution-mode choice. In Mode A delegate substantive independent slices with explicit ownership and no-revert instructions; in Mode B keep implementation inline. Maintain one parent phase in progress.

## Rollout, rollback and open decisions

No migration, index change, seed, live data update, dependency/lockfile change, commit, push or deployment is authorized. Optional `configurationScope` preserves legacy snapshot readers. Rollback must retain snapshot interpretation; pause affected dispatch before reverting a backend that cannot honor newly stored references. UI rollback can restore manual interaction without rewriting saved history.

No open business decisions: specification approval includes Default costs and automatic save. Actual item totals remain evidence-based, requiring both saved cost components. Missing configuration is unavailable rather than a reason to invent prices. Report implemented behaviour, current verification results and remaining limits at handoff.

## Execution record

- Baseline captured at `/var/folders/8j/zd8v148d3qs4hdqtz2sncbjm0000gn/T/lisno-auto-mode-baseline-rqod6o2u` before changes. Earlier correction preserved.
- Primary owns optional provenance/schema/client types; backend and web agents own separate planned slices.
- Read-only local Configuration query verified the painting Main Line's latest saved active Default payload is configured: Sub-vendor 10,000 paise, Labour 10,000 paise, Material 10,000 paise per sq-ft. At quantity 1,500 this gives ₹1,50,000 Sub-vendor or ₹3,00,000 In-house. No data/index writes performed.
- Optional private `configurationScope: "default"` provenance is aligned across backend contract/schema/OpenAPI and web/native types. Native API contract test passes (6 tests).

- Backend Default projection implemented independently of tier-based execution calculation; no other pricing workflow changed. Initial focused checks: mode 75/75, tender 80/80, base domain 9/9; backend typecheck/build passed.
- Web automatic radio flow implemented with page-level pending lock, source-checked refresh, guarded untouched BOQ refresh, missing Default dispatch guard, and optional execution-cost details. Independent review found and resolved a same-mode reconfirmation regression: quantity/component-basis changes retain the explicit review flow. Keyboard focus restoration was added and browser verified.
- Final browser verification used actual DetailView/Auth/Query components and synthetic endpoints: Sub-vendor ₹100→In-house ₹200→failed Sub-vendor save retains ₹200→retry Sub-vendor ₹100. Approved customer ₹3,60,000 remained separate. Pending old prices were hidden, invitations disabled, selected vendor retained, untouched BOQ did not require manual reload, and keyboard focus returned to the selected radio. No invitation endpoint was invoked.
- Actual project style containers checked at 1440/768/390px: no document overflow, zero WCAG A/AA axe violations. Task-owned harness/screenshots/Playwright logs were removed after inspection; isolated `autoqa` browser and port5182 Vite server stopped.
- Native Procurement suite: 87/87 passed. Native typecheck remains blocked solely by the known pre-existing `DesignSignoffPanel.tsx:62` missing `awaiting_designer_renders` label, previously independently reproduced on HEAD. No native runtime changes, so no new Android export required for this follow-up.
- New API provenance schema check passed (1 selected, 87 skipped). `configurationScope` is optional and internal; legacy references remain readable and public fields unchanged.
- Final backend six-file pricing/tender/preparation/order/domain lane: 236 passed, one existing PM inspection-assignment fixture failure (same previously confirmed baseline failure). Final web verification initially found incomplete required fields in the newly added reconfirmation test fixture; fixed the fixture with real required source/version fields and removed its cast without changing assertions or application code. Affected ModeEditor tests passed 14/14 and frontend typecheck passed after the typed fixture fix. Production build and broad Procurement verification are the remaining checks.
- Baseline preservation comparison: no missing files; only planned existing paths changed, plus the new automatic-mode component. Existing earlier correction, unrelated Project Manager work and untracked documents preserved. `git diff --check` passed. No dependencies, migrations, live database/index writes, commits, pushes or deployment performed.
- Broader web regression exercised 733 tests: 732 passed; the existing whole-basket dispatch fixture in `ProcurementBasketModeGroups.test.tsx` lacked the now-required bidding reference. Added complete, matching Default references to that test's three executable lines only (quantity 1, fixture base rates 8,000/16,000/24,000 paise); left PMC, shared fixture builder and exact BOQ/dispatch payload assertions unchanged. This bounded additional test file is included in final ownership/preservation review. Rerun in progress; no runtime changes after clean integrity review.


## Final handoff evidence

- Frontend `npm run typecheck` and `npm run build`: passed. Build retains the existing large-chunk warning.
- Frontend `npm test -- src/features/procurement --maxWorkers=2`: **733/733 tests passed across 50 files** on the final rerun. Focused integrated 82/82, final typed ModeEditor fixture 14/14 and ModeGroups fixture 19/19 also passed.
- Backend final isolated replica-set/domain lane: **236 passed, one pre-existing PM inspection-assignment fixture failure**. No correction-specific failures remain. Included base pricing, mode, tender, preparation-mode, basket-issue and basket-domain suites. Backend typecheck and production build passed.
- Native `npm test -- --runInBand src/features/procurement`: **87/87 passed**. Mobile typecheck has only the unchanged baseline DesignSignoffPanel error described above.
- Independent integrity review found no remaining confirmed defect after same-mode reconfirmation/focus fixes. Final test fixture review confirmed the new references and typed fields without weakening existing assertions.
- Browser interactions, responsive widths, keyboard focus and accessibility passed as recorded above. No real invitation, email, financial commitment or live project mutation occurred.
- `git diff --check` passed; baseline preservation verified. Existing dirty/untracked work remains intact. No dependencies, lockfiles or indexes changed.
- Logs: `/private/tmp/lisno-auto-final-*`, `/private/tmp/lisno-auto-mode-*`, `/private/tmp/lisno-auto-web-*`. Local ignored build artifacts: `backend/dist`, `frontend/dist`. Temporary browser harness/screenshots were removed.
- Unrun: full repository suites, physical native-device QA and authenticated live dispatch. Known baseline backend/mobile failures prevent claiming the entire repository is green. No migration, backfill, commit, push or deployment was performed.
- No remaining business decisions for this correction. Standard bidding now uses Default source costs; ordinary radio changes calculate/save/refresh automatically. Exceptional integrity/quantity/component reconfirmation remains explicit and audited.
