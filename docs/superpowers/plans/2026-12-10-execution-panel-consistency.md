# Client Execution panel consistency: task plan

Status: approved and implemented in Mode A. Integrity review and final integrated verification complete.

## Boundaries

Frontend-only refinement inside Client Execution. Keep financial values, source allocations, award gates, permissions, receipt review, draft guards and success effects unchanged. Preserve the outer phase headers and all unrelated dirty work. No dependencies, backend changes, migration, commit or deployment.

Primary owns integration, shared style decisions and documentation. The Execution/PMC owner owns `ClientProject.tsx`, `ClientPaymentPanels.tsx`, `clientWorkflow.css`, `clientPaymentPanels.css` and their focused tests. The Lisno owner owns `ClientMainLinePayments.tsx`, Client-only presentation in `SignoffPaymentPanel.tsx`, `signoffEvidence.css` and payment tests. Establish shared disclosure classes before independent writes; a single owner maintains their CSS definitions.

## 1. Baseline and presentation contract

Depends on plan approval and execution choice. Owner: primary; read-only investigation can be delegated in Mode A.

- Capture initial dirty paths and target diffs, including untracked Client payment components from the preceding task. Preserve existing allocation and milestone work.
- Run the focused Client/payment baseline listed in task 6. Inspect actual Execution markup, shared disclosure pseudo-elements, global typography and responsive styles before editing.
- Define one explicit nested disclosure class family under the Client Execution scope: header surface/border, title, trailing chevron, open separator, body inset and focus state. Retain compact secondary variants for history/details. Reuse existing tokens and chevron implementation; suppress competing native/legacy markers without losing semantics.
- Trace every nested disclosure rendered by PMC and Lisno, including embedded award/order/request components. Decide whether scoped parent selectors or explicit classes provide the narrowest safe change. Do not alter shared staff/Vendor styles.
- Trace PMC response guarantees: `PmcClientScope` includes `approvedLines`, `orders`, `sourceAvailable`; the page also supplies request items/total. Verify whether these plus the award response establish absence of historical records. Do not use `groups.length === 0` alone as proof of emptiness.
- Inspect payment query states and the missing-projection scenario from the screenshot. Define a single status precedence: failed/invalid data requires recovery; a valid pre-award response requires only its normal lock explanation. Do not label missing data as a normal award lock.

Acceptance: specification requirements 1–3, 8–10 have an explicit presentation/state contract. If API evidence cannot establish safe PMC absence, use the approved compact fallback rather than change backend behavior.

## 2. Unify Execution and PMC disclosure presentation

Depends on task 1. Owner: Execution/PMC writer.

- Add an explicit Execution subtree scope if needed. Wrap Work progress in an initially open disclosure while preserving its heading/accessibility label, progress, state text and actions.
- Apply the shared nested treatment to the PMC/Lisno parent panels and applicable PMC Main Line/order/request disclosures. Keep right-aligned chevrons, consistent compact title weight, open-state separators and body insets. Remove conflicting leading-marker rules only within the new scope.
- Rename parent headings to **PMC vendor payments** and **Payments to Lisno**. Keep outer Estimation, Design flow and Execution titles/subtitles/styles unchanged.
- Shorten PMC instructions to recipient-specific information only where useful. Keep approval actions and refresh/retry controls discoverable.
- Suppress the empty PMC workspace only after all required authorized queries succeed, source data is available, and scope/orders/requests/awards/history are authoritatively absent. Keep queries mounted so refresh or newly received data can reveal the section.
- Retain compact loading/error/unknown/partial-permission states when absence is unproven. Never hide existing history or in-progress drafts. Preserve `PaymentNavigationGuard`, query keys, polling and mutation invalidation.
- Preserve `#pmc-payments` and `#pmc-awards` behavior: a direct link reveals an appropriate panel/state even when empty. Keep existing open-state behavior and mounted content where needed to avoid losing inputs.

Acceptance: specification requirements 1–4, 8–9, 11; empty PMC content no longer dominates the no-PMC case, while history/actions and recovery remain available.

## 3. Simplify Lisno amounts and status handling

Depends on task 1. Owner: Lisno writer. Can run alongside task 2 after shared class names/ownership are settled.

- Change the Client top label to **Total to Lisno**, retaining **Balance to Lisno** and conditional pending amount. Render the same backend values; identical total/balance is valid and must remain distinguishable.
- Make the Client Amount details disclosure conditional. For a valid Non-PMC-only response without adjustments, omit the redundant breakdown and disclosure. For mixed components or adjustments, show only meaningful component values and explanations, without another project aggregate.
- Determine breakdown visibility from authoritative classification/components, not amount equality alone. Keep unavailable component data explicit where it affects interpretation; never replace unavailable amounts with zero. Preserve staff Finance `PaymentBreakdown` behavior.
- Consolidate award/projection messages into one status block. Valid awaiting-award state shows the lock explanation once. Missing, malformed or unavailable projection/eligibility shows one actionable explanation and a retry wired to the existing payment query; disable retry while fetching.
- Keep submission locked for invalid data and retain relevant backend rejection messages, historical attribution notes, pending reservations, source selection/reset and project-level agreement behavior.
- Apply the common disclosure classes to Lisno Main Lines, earlier project payments and conditional amount details. Keep Main Lines initially collapsed and preserve their four financial values, source-specific form and history.

Acceptance: specification requirements 5–7, 10–11; no duplicate Non-PMC amount, no empty details disclosure and no contradictory status stack.

## 4. Focused interaction and state regression tests

Depends on tasks 2–3; writers own their respective tests, primary reconciles fixtures.

- Execution wrapper: Work progress starts open and toggles with keyboard; outer phase collapse keeps draft content mounted; shared classes do not change Estimation/Design behavior.
- PMC: authoritative empty hides the large workspace; loading, unavailable source, missing scope, one failed query, restricted permissions, historical orders/requests and awards-only records remain visible or recoverable. Test direct hashes on initial render and subsequent navigation.
- Lisno: Non-PMC-only total/balance remain visible even when equal, redundant breakdown is absent; mixed PMC/Non-PMC, round-off and additional charges preserve necessary component information. Staff breakdown remains unchanged.
- Payment states: valid no-award has one explanation; missing/malformed projection and failed eligibility have one recovery state with a working retry and no editable form. Retry success reveals current content; 409 errors remain understandable after refetch.
- Retain coverage for Main Line source selection, allocated history, pending/rejected receipt handling, staff review and milestone feedback. Tests must assert behavior and financial labels rather than incidental CSS implementation.

Acceptance: all specified empty/error/mixed/history/permission cases have evidence; existing financial/workflow behavior remains intact.

## 5. Integrated visual and integrity review

Depends on tasks 2–4 and completed writers. Primary integrates. In Mode A use an independent integrity reviewer; in Mode B review inline.

- Inspect the complete Execution subtree inside the actual `ClientProjectPhasePanel` with project/global styles, alongside Estimation and Design headers. Use synthetic data or a safe read-only local route; no real receipt submissions or award mutations.
- Check 1366px, 768px and 390px plus coarse-pointer controls: header/chevron alignment, open/closed hierarchy, compact spacing, long names/currency, multi-room forms, history and no overflow.
- Exercise native disclosure Enter/Space, visible focus, source selector, retry, relevant deep links and retained inputs after collapsing/reopening. Verify normal no-award, awarded, mixed, legacy-history, PMC-history-only, missing-data and error cases.
- Inspect screenshots as images, correct confirmed visual defects and repeat only affected checks. Do not validate solely with the isolated Lisno component.
- Review empty-PMC suppression against source guarantees and permissions, status precedence against missing data, and CSS scope against outer phases/staff screens. Resolve findings before final verification.

Acceptance: all specification criteria, especially complete-wrapper consistency and safe absence handling. Record any synthetic-harness or unavailable-live-route limitation.

## 6. Final verification and handoff

Depends on task 5. In Mode A use verification_runner after review fixes; in Mode B verify inline.

- Frontend focused: `npm test -- src/features/client/ClientProject.test.tsx src/features/client/ClientProjectPhasePanel.test.tsx src/features/client/ClientPaymentPanels.test.tsx src/features/client/ClientPmcAwards.test.tsx src/features/workflow/SignoffPaymentPanel.test.tsx` plus any new focused presentation test and affected milestone suites.
- Run `npm run typecheck` and `npm run build` in `frontend`. Broaden tests only for actual affected consumers or discovered failures. No backend verification is required for an unchanged backend contract.
- Run `git diff --check` and `git status --short`. No repository lint script exists. Preserve unrelated work; report ignored temporary build/browser outputs.
- Record exact commands/results, rendered checks, review findings/resolutions, remaining limitations and unrun checks. No dependencies, migration, seed, backfill, live-data mutation, commit, push or deployment.

## Parallel execution boundaries

After plan approval, ask for a fresh A/B choice. Mode A permits independent read-only state/style audits first, then task 2 and task 3 on their disjoint paths after primary settles the shared disclosure classes. One owner defines shared CSS; the other only consumes agreed classes. Browser preparation may run independently without product edits. Final integrity review and verification follow writer completion in sequence. Mode B keeps all work inline. Only one parent task is in progress at a time.

## Execution record
- Initial status/diff and relevant source copies captured under `/tmp/lisno-execution-panels/`. Prior payment allocation, Vendor density and milestone work must be preserved.
- Baseline focused5 files64 tests passed before implementation.
- Read-only backend trace: `pmc-client-payments.service.ts::list` passes all accessible requests before pagination into `readClientPmcScope`; its orders include those request orders and issued Client-routed awards. Source availability is explicit. Hiding requires successful authorized queries, sourceAvailable, empty scope/orders/items/total/awards and no active draft/deep link; otherwise retain recovery/compact state. Backend unchanged.
- Ownership: execution_panels owns ClientProject/ClientPaymentPanels and common nested disclosure CSS; execution_lisno owns ClientMainLinePayments/SignoffPaymentPanel and Client-only payment state/breakdown tests. Common class family `client-execution-disclosure` is scoped to Execution. Temporary full-wrapper browser QA is separate.

### Implementation and review
- Work progress and payment disclosures now share compact scoped headers/right-aligned chevrons. Outer phase styling remains unchanged. Lisno summary labels are concise; plain Non-PMC breakdown is omitted, mixed components/adjustments remain available; missing projection/eligibility has one retry state rather than a duplicate lock/error stack.
- Writer checks: Execution/PMC initially33 focused tests, Lisno34 tests, typechecks and diff hygiene passed. Added matching-PMC-hash regression later brings ClientPaymentPanels to18 tests.
- Integrity reviewer found one P2: switching between PMC hashes after manual collapse did not reopen because effect depended only on a boolean. Effect now also depends on the hash; regression passes, reviewer confirmed resolution. No remaining confirmed findings.
- Complete actual ClientProject browser QA identified inherited PMC download shadow and coarse-pointer header sizing; scoped styles corrected, final rerun pending. Initial desktop/mobile screenshots inspected by primary confirm consistent hierarchy and absence of duplicate Non-PMC details/empty PMC workspace.

### Final verification
- Frontend: `npm test -- src/features/client/ClientProject.test.tsx src/features/client/ClientProjectPhasePanel.test.tsx src/features/client/ClientPaymentPanels.test.tsx src/features/client/ClientPmcAwards.test.tsx src/features/workflow/SignoffPaymentPanel.test.tsx src/components/feedback/MilestoneFeedback.test.tsx src/components/feedback/MilestoneViewport.test.tsx src/components/feedback/MilestoneOverlay.test.tsx` —8 files,93 tests passed, exit0.
- Frontend: `npm run typecheck && npm run build` —both passed. Build warns about chunks exceeding500kB; no dependencies added.
- Browser: `node /tmp/lisno-execution-panels/qa/run.mjs` —48 checks passed, zero JavaScript errors, actual ClientProject/phase/payment components at1366/768/390px with synthetic auth/API and unrelated context stubs. Verified complete section hierarchy, headers/chevrons, source draft retention across outer collapse, keyboard controls, duplicate removal, mixed/adjustments, PMC absence/history/loading/errors/partial permissions/hash transitions, retry and44px coarse-pointer headers. Screenshots/results under `/tmp/lisno-execution-panels/qa/`; browser/server closed. Primary inspected full desktop and mobile pre-award/history screenshots.
- The apparent touch-size failure after screenshot capture was a browser media restoration timing artifact; final measurements before capture/after restoration confirm44px. No unresolved visual finding remains.
- Repository: `git diff --check`, `git status --short`, `git check-ignore frontend/dist frontend/node_modules/.tmp` passed. Ignored build/cache outputs remain local.
- Limits: no full suites, backend tests, OCR or live authenticated browser integration; frontend presentation only, backend contracts/rules unchanged. No lint script exists. No dependencies, migrations, seeds, backfills, live data changes, commits, pushes or deployment.

Affected product paths: ClientProject.tsx, ClientPaymentPanels.tsx, clientPaymentPanels.css, ClientMainLinePayments.tsx, SignoffPaymentPanel.tsx and signoffEvidence.css, with focused Client/payment regression tests. Existing financial amounts/allocations, staff presentation and outer Estimation/Design/Execution headers preserved.

### Panel corner correction
- Corrected square nested Execution containers to use the existing phase card radius. Closed headers retain all rounded corners; open headers retain rounded top corners and a straight body seam. Secondary history disclosures remain lightweight separators. Payment behavior and amounts are unchanged.
- Re-ran the temporary rendered ClientProject harness: 51 checks passed, zero JavaScript errors, including open/closed corner assertions and desktop/tablet/mobile interaction coverage. Inspected desktop and mobile screenshots. `git diff --check` passed. This CSS-only correction did not repeat the earlier unit tests/typecheck/build; synthetic browser data remains the verification limitation.
