# Sales estimate quantities and recommendations | Slides 14–17

18 December 2026 · Task plan for approval · Implementation pending

[Approved specification and acceptance criteria](../specs/2026-12-18-estimate-room-quantities-design.md)

## Outcome and constraints

Sales measures each room once. Linked quantities follow measurement changes while explicit overrides survive save and reload. The same quantities and current authorized pricing reach the summary and new quotation. The seven acceptance criteria below map directly to the approved specification.

Planning baseline is feature/lisno_v1.1 at e4ac5d64. Before this plan, the approved specification was the only untracked path. Confirm the actual baseline before execution. Keep Configuration and Material Configuration untouched in every role, including tabs, navigation, permissions, code, APIs, catalogue records and fixture writes. Use existing estimator-facing contracts. No change to rates, approval authority, issued documents, PDF wording, Module 1 policies or later slides. No commits, deployment, migration, seed scripts, customer communication or production changes.

## Ownership and dependencies

The integration owner controls all shared contracts, common types, shared test fixtures, workspace state, integration tests and the final diff. T0 and T1 run first, in order. T2–T6 may run concurrently after T1 within the boundaries below. T7 joins their results. T8 reviews the integrated result before T9 verifies it. T10 is a single-operator local walkthrough. In inline mode use the same sequence with one writer. In parallel mode allocate only disjoint slices, queue excess work and route contract changes through integration. No concurrent edits to LeadEstimateWorkspace.tsx, configuredEstimate.ts, the common stylesheet or shared contracts.

### T0. Baseline and reproduction | Integration owner | AC1–AC7

- Record branch, HEAD, dirty paths, target diffs, protected hashes and existing effective grants. Check local frontend and backend versions and identify a local-only dummy workspace. Do not rely on a particular port or a previous browser session.
- Trace Sales setup, configured item creation, mandatory and optional recommendations, save, client setup and patch operations, revision editing, publication and PDF generation. Record which fields each path copies, replaces or strips. Confirm actual UOM metadata for the target examples through the estimator interface. Check for duplicate item names, different units and mandatory dimensions.
- Reproduce the current dropdown measurements, initial quantity, default tier, laptop scrolling, required basket behavior and warning conditions in tests. Capture pre-existing failures separately. Review fixture helpers before running them. Replace any helper that writes protected data with isolated estimator response fixtures.
- Exit with a baseline and a list of authorized test paths. Preserve unrelated changes. If a live example lacks eligible items, cover it with test doubles and identify the remaining live check.

### T1. Measurement and quantity contract | Integration owner | AC1, AC2, AC3, AC5

- Own shared/estimation, shared DTOs, frontend API types and the common fixture contract. Extend existing room and line shapes additively. Define optional room height and opening IDs, types, dimensions and counts. Record automatic basis or explicit manual choice, and the one chosen same-room parent where relevant. Keep all recommendation origins separately for dependency checks. Preserve stable room, main line, revision, UOM and estimate version identity.
- Define deterministic geometry and unit compatibility for both runtimes. Use precise decimal arithmetic through final UOM rounding. Document invalid, incomplete and unsupported states. Reuse existing mandatory item measurement validation and keep the integer-paise pricing pipeline authoritative.
- Establish precedence for existing saved lines, explicit overrides, mandatory item measurements, compatible selected parents, measured surfaces and manual entry. Keep a missing tier unpriced in the UI until explicitly resolved. The draft must never send a fabricated value to satisfy the required numeric quantity or fall back silently to Signature. Follow existing save restrictions for incomplete lines with an actionable reason.
- Verify formulas with the approved 25 × 10 × 10 ft example, decimal inputs, zero/negative/overflow inputs, partial dimensions, openings exceeding gross walls, incompatible units, duplicate IDs and cycles. Release typed fixtures and expected outputs to the other owners only after the contract is stable.

### T2. Authoritative persistence and validation | Backend owner | AC1, AC2, AC3, AC5, AC6

- Own backend estimate DTOs, models/Estimate.ts, routes/estimates.ts, quotation-setup.service.ts, quotation.service.ts, estimate-publication.service.ts, affected repository adapters, OpenAPI and backend tests. Use existing routes and permission checks.
- Preserve optional measurement and linkage metadata on draft reads, accepted edits, authorized revisions and partial setup updates. Confirm compatible Mongo and memory behavior. Validate the proposed final room and line set together after applying edits. Check ownership, source eligibility, parent identity, units, precision, mandatory dimensions and current item rules before pricing. Reject forged or stale links, contradictory automatic values, unsupported tiers and conflicts without partial writes.
- Check every authorized write path that may change measurements or a parent. Recalculate linked editable values consistently or return a reviewable conflict when unresolved. Preserve independent manual lines and immutable prior approvals, published versions and PDFs. Retain existing transaction, audit, version and retry semantics.
- Test round trips, cross-room and cross-project rejection, concurrent edits, no metadata loss on partial updates, historic drafts, fixed approvals and monetary reconciliation. Include publication and PDF regressions using isolated fixtures. Report any path that cannot retain the contract before integration.

### T3. Selected-room measurement editor | Room UI owner | AC1

- Own the Sales measurement editor, its scoped styles and component tests. Use the existing room selector and setup controls. Keep the shared client setup surface compatible. Expose a visible section for selected rooms outside the dropdown. Derive both views from one room state with stable IDs and clear labels for duplicate names.
- Provide length, width and height in feet, repeatable doors and windows, counts, inline validation, measurement status and a readable breakdown of floor, ceiling, perimeter, gross walls, deductions and net walls. Distinguish defaults from measured area. Move focus predictably on add or remove and keep disabled states consistent.
- Test two identical labels with different dimensions, clearing values, fractional lengths, impossible openings, removal, keyboard use, accessible labels and responsive behavior. Supply typed callbacks for T7.

### T4. Quantity propagation and dependency recovery | Recommendation owner | AC2, AC5, AC6

- Own the estimator-specific quantity resolver, roomRecommendations.ts, estimatorRecommendationSelection.ts, EstimatorRecommendations.tsx, salesRecommendationScope.ts and their unit tests. Supply pure operations to T7 for normal selection, optional additions, mandatory auto-add, parent edits, manual overrides and resets. Leave configuredEstimate.ts and workspace wiring to integration.
- Suggest a compatible surface for unambiguous work and offer a basis choice for ambiguous items. Use stable IDs for all saved relationships. Carry ceiling area to related paint, require an applicable length for cove and keep count items independent. Recompute descendants in dependency order. Handle competing sources, missing parents, cycles, re-addition, shared mandatory targets and existing independent items without duplication or lost overrides.
- Preserve automatic basket inclusion. Return structured issues with room, source, basket, item and available action. Add or retry eligible missing items, navigate to tier or pricing correction, refresh stale data and explain unavailable items. Keep removal protection and Sales draft rights.
- Test 250 → 200 sq ft propagation, manual 175 retained after another parent edit, automatic reset, incompatible units, multiple rooms, multi-parent choice, cycles and missing baskets. Confirm an unavailable light cannot be added or silently skipped.

### T5. Tier, PMC and responsive controls | Item UI owner | AC2, AC3, AC4

- Own ConfiguredEstimateBuilder.tsx, EstimateLineRow.tsx, relevant estimator-dashboard.css selectors, matching UI tests and local component styles. Restrict layout changes to the Sales estimate context. Receive quantity source, override, tier and unresolved states through the T1 interface.
- Present applicable tiers, bulk choice, current pricing method, PMC eligibility and reasons beside the included item. Preserve explicit exceptions and disabled options. Present a pending amount until priceable. Show quantity basis, units, manual editing and return to automatic where permitted. Preserve mandatory measurement inputs, custom costing and in-house controls.
- Replace the constrained one-line scrolling layout with wrapped rows in visual and keyboard order. Verify long labels, amount visibility, focus, inline errors and no horizontal scrolling within cards. Check shared non-Sales consumers for regressions.

### T6. Accurate submission status | Collaboration owner | AC7

- Own a common submission-reason selector, StaffEstimateCollaboration.tsx and focused tests. Supply derived states to T7. Keep server publication rules unchanged.
- Separate actual open requests from initial loading, background verification, failed fetch, missing design approval and stale scope. Show current count and a link to requests when appropriate, Retry on fetch failure, and design guidance only where required. Resolve simultaneous blockers independently. Retain existing read-only, revision and workflow-version restrictions.
- Test zero, one, several and resolved requests, stale responses, fetch failure and retry, pending or mismatched approval, combined blockers and permitted submission. Ensure banners, checklist and disabled controls agree.

### T7. Integrate one estimate workflow | Integration owner | After T2–T6 | AC1–AC7

- Own LeadEstimateWorkspace.tsx, configuredEstimate.ts, leadsApi.ts, estimateDraftFingerprint.ts, workspace tests and any necessary client serialization compatibility work. Connect selected rooms, the existing dropdown, item controls, required selection, probable popup, tier and publication state to one editable draft.
- Ensure room and parent changes propagate once, mark drafts dirty, refresh affected totals, and invalidate the correct cached data after save. Preserve room metadata and manual overrides across navigation, refresh, client setup edits and revision changes. Reconcile full draft and patch semantics. Reject stale results from another lead or room.
- Exercise the complete Sales flow with the approved example and a second unequal project. Check summary, current rates, PMC and low-quantity impacts, GST, rounded total and new quotation output against the same saved lines. Verify prior issued evidence is unchanged.

### T8. Integrity review | After T7

Review all integrated changes against the specification. Inspect unit conversions, server validation, override persistence, stale saves, unauthorized edits, approval immutability, protected hashes, shared UI impact and the absence of silent repricing. In parallel mode use the repository integrity reviewer. In inline mode perform the equivalent review directly. Resolve confirmed issues and recheck affected criteria before T9.

### T9. Integrated verification | After T8

Use the repository verification runner in parallel mode or verify inline. Record actual commands, results, existing failures and unrun checks. Start with the following focused suites and include all newly added tests.

- Backend from backend/ — `npm test -- tests/estimate-dimensions.test.ts tests/estimate-dimension-publication.test.ts tests/estimate-mode-pricing.test.ts tests/estimate-publication.test.ts tests/estimate-pdf.test.ts`. Exercise isolated Mongo replica-set cases for setup, edits, stale saves and publication with approved fixture boundaries.
- Frontend from frontend/ — `npm test -- RoomControls configuredEstimate LeadEstimateRecommendations estimatorRecommendationSelection estimateDraftFingerprint LeadEstimateWorkspace StaffEstimateCollaboration EstimateLineRow ClientQuotation.setup`.
- In each workspace run `npm run typecheck` and `npm run build`. Broaden regression coverage where fixture writes respect the protected scope. Run `node scripts/release.mjs verify-local` at the root after both builds use the same final source. No repository lint script is declared.
- Run `git diff --check`, compare final status and protected hashes against T0, and review untracked files. Do not claim local release readiness on a failed or mismatched build.

### T10. Visible Codex browser acceptance | Integration owner | After T9

Use the visible Codex browser with local dummy Sales data only. Announce each checkpoint and pause between actions. Do not send a quotation or contact a customer. Record which results were seen live and which used automated fixtures.

| Criteria | Scenario | Expected result |
| --- | --- | --- |
| AC1, AC2 | Living & Dining 25 × 10 × 10 ft with two 3 × 7 doors and two 4 × 4 windows | Floor and ceiling 250 sq ft, perimeter 70 ft, deductions 74 sq ft, walls 626 sq ft |
| AC2, AC5 | Add gypsum, wall paint, suggested ceiling paint and count items. Change ceiling to 200, override paint to 175, change parent again and reload | Paint follows until overridden. Manual 175 survives. Counts stay independent. Reset restores the link |
| AC3, AC4 | Review a multi-tier line, bulk choice, individual exception, unavailable PMC and long labels | No silent Signature price. All controls reachable without sideways card scrolling at 1366 × 768, 1024 × 768, 768 × 1024 and 390 × 844 |
| AC5, AC6 | Exercise available and unavailable mandatory lights, retry and source removal | Eligible basket appears once. Other blockers explain recovery and still protect submission |
| AC7 | Compare zero and multiple requests, loading, error, pending approval and changed scope | The visible reason matches the active blocker. No false request warning |
| AC1–AC7 | Reopen a second project with different measurements and an older draft. Inspect local summary and PDF preview | No cross-project changes, stale repricing or historic document changes. Totals reconcile |

Report limitations explicitly if any scenario lacks a safe local fixture or available viewport. Do not bypass a check to demonstrate a pass. Correct any scoped failure and repeat the affected review, verification and visible checks before reporting completion.
