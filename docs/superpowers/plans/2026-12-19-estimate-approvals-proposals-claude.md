# Sales estimates, price approvals, quotations and Claude drafting, slides 18–23

19 December 2026 · Task plan for approval · Implementation pending

[Approved specification and acceptance criteria](../specs/2026-12-19-estimate-approvals-proposals-claude-design.md)

## Delivery sequence

Sales works on one estimate. A manual selection, accepted suggestion, required dependency or matched request enters the same room, pricing checks and save path. Price approval protects every way to issue that estimate. The client sees the approved scope and totals. Claude only proposes work for Sales to review.

Complete the four phases in order. Keep one parent task in progress at a time. Each phase ends with a usable manual workflow and an integrated verification checkpoint. The task numbers below refer to work in this plan. AC1 through AC12 refer to the approved specification.

| Phase | Criteria | Demonstration required to finish the phase |
| --- | --- | --- |
| 1. Item review | AC1–AC3 | Sales requests an item, Super Admin matches it, Sales adds it to the original room, and any required price approval controls submission. |
| 2. Quotation | AC4–AC8 | The same saved scope produces consistent terms, adjustments, tax and validity in the application and PDF. |
| 3. Documents and brief | AC9–AC10 | Sales can continue from a measured lead with one current plan, a saved brief, budget evidence and explicit catalogue eligibility. |
| 4. Claude review | AC11–AC12 | Sales reviews suggestions and saves confirmed changes through the earlier phases. Manual estimation still works when the provider is unavailable. |

**Protected boundary.** Do not open, modify, or test through Configuration or Material Configuration. Leave both tabs, their navigation entries, permissions, screens, endpoints, rules, rates and stored data unchanged. Read existing estimator-facing sources only. Review work belongs in an estimate inbox outside those tabs. No catalogue creation, activation, repair, production writes, seeds, backfills, customer delivery, deployment, bonus work or work beyond slides 18–23.

## Ownership and preparation

Owners below are file boundaries. In inline execution one engineer covers all of them. In parallel execution, use separate writers only for the named independent tasks after interfaces are settled. The integration owner alone edits shared types, common fixtures, application and route registration, OpenAPI, permission registries, the estimate model, common save and publication paths, LeadEstimateWorkspace.tsx, leadsApi.ts and shared styles. Other owners control only their named modules, local styles and focused tests. Hand shared-file changes back to the integration owner. Never have two writers edit the same file or test fixture.

### T0. Reproduce and establish contracts, AC1–AC12

**Owner** Integration. **Depends on** Execution authorisation.

- Reconfirm the active checkout and branch. The planning baseline is `feature/lisno_v1.1` at `e4ac5d64`, with 41 modified and 27 untracked paths including the approved spec before this plan. Capture current status, staged and unstaged diffs, relevant untracked contents and protected file hashes before assigning any write. Preserve earlier measurement, pricing, recommendation and PDF work.
- Trace setup, room IDs, save, revision, private Designer drafts, approval, projection, draft PDF, publication and delivery retries. Record each current authorisation and version check. Reproduce defects on synthetic fixtures before changing expectations. Use two unequal estimates with different owners, repeated room labels, a pre-project lead and an assigned project. Keep an issued version 1 quotation as a read-only compatibility fixture.
- Map the new operations to `backend/src/domain/route-operations.ts`, `authorization.ts`, `app.ts`, `openapi.ts`, runtime schemas, shared contracts and frontend route/permission checks. Register only the operations delivered in each phase. Scope access by actor, lead, linked project, estimate and saved room or line. Agree expected versions, request IDs, conflict responses, audit events and query invalidation before parallel work.
- Define the minimum reusable test data for an unapproved direct and grouped temporary line, a mandatory dependency, a Custom main line, a missing item and a hidden item. Use disposable test fixtures without changing either protected area. Record baseline failures separately.

## Phase 1. Item review and client visibility

### T1. Save and review temporary prices, AC2

**Owner** Backend review services. **Depends on** T0.

- Add estimate-scoped request, decision and read operations under `backend/src/{contracts,models,routes,services}`. Reuse estimate staff access checks, audit and in-app notifications. Store immutable evidence for the saved line, room, source and revision, unit, tier, mode, dimensions, quantity, pricing inputs, adjustments and server-calculated paise. Keep the decision separate from Designer Custom costing and client approval.
- Permit Sales to request review after saving. Default decisions to Super Admin and recognise only explicit price-review authority. No implicit access for general administrators, Designers or other Sales users. Present the current calculated price for approval or rejection with a reason. Reject client-supplied prices and decision flags. Do not permit reviewers to type a rate.
- Use scoped unique request keys and version-checked transactions. Persist each decision, audit event and in-app notification intent together. Reuse a current decision across unrelated edits. Invalidate it on relevant changes. Retire out-of-scope requests, preserve decision history and allow corrected resubmission.
- **Verify** Direct API and Mongo replica-set tests cover forbidden decisions, duplicate clicks, simultaneous reviewers, cross-project references, stale pricing, exclusion and re-entry, rejection, fresh review, and an unrelated edit retaining valid approval.

### T2. Resolve missing catalogue items, AC3

**Owner** Missing-item service and picker. **Depends on** T0 and agreed review interfaces.

- Extend `SalesEstimateItemPicker.tsx` and the empty state in `ConfiguredEstimateBuilder.tsx` with “Request missing item”. Capture the query, original room and estimate, requested work, category, optional quantity and unit. Preserve input if the parent must be saved or a conflict occurs. Keep requests outside priced scope.
- Provide a dedicated service and request detail component for pending, waiting for catalogue, matched, declined with reason and withdrawn outcomes. Super Admin can match a current eligible source. Without one, leave it waiting and allow a later match. No substitute price or automatic item creation.
- Link the outcome to the originating estimate and room. Sales must confirm insertion. Revalidate eligibility, tier, unit, price, dependencies and duplicates. Do not silently redirect when a room was removed. Reuse this entry point for AI exceptions in T12.
- **Verify** Searches with no matches, waiting and later matching, decline, correction, withdrawal, repeated requests, wrong-room attempts and stale matches. A confirmed match inserts once. An unresolved request cannot satisfy a mandatory rule or block unrelated work.

### T3. Connect the inbox, estimator and server gates, AC2–AC3

**Owner** Integration. **Depends on** T1 and T2.

- Connect the Sales actions and the separate Super Admin estimate inbox through the app router, route registry and scoped queries. Include room, source, pricing evidence, plain-language reasons and a link back to the affected row. Refresh status, draft, totals, inbox and counters after each outcome without discarding unsaved edits.
- Integrate one authoritative eligibility check into draft reads and save responses, `routes/estimates.ts`, `quotation.service.ts`, internal approvals, existing-item revisions, `quotation-draft-pdf.service.ts` and `estimate-publication.service.ts`. Check again in the final transaction against current evidence. Preserve existing measurement, PMC, scope, custom-costing and approval checks.
- Permit incomplete draft saves. Show “To be confirmed” and incomplete affected totals without leaking a candidate price into ordinary Sales totals. Block ready-to-issue previews, submit, publication and revisions on pending, rejected, stale or unverifiable included temporary prices. Do not leave a client round, mail, approval or downstream task on failed preflight.
- **Verify** Rework the priced-temporary success cases in `estimator-catalogue-estimate.replica-set.test.ts` and `estimate-publication.test.ts` into paired denied and approved cases. Exercise approval racing a source change or submission, old editable drafts, private Designer drafts and replay of an already committed round.

### T4. Clean client descriptions and close phase 1, AC1–AC3

**Owner** Presentation owner for rendering, integration owner for shared files and checkpoint. **Depends on** T0 for rendering and T3 for the checkpoint.

- Use one client description contract in Sales Proposal, `ClientPublishedEstimate.tsx`, client-facing submitted views, accessible names, `estimate-proposal-pdf/content.ts`, `estimate-pdf.service.ts` and related new exports. Retain meaningful work, room, tier, unit and specification. Require correction of absent names before issue. Preserve internal identity, historical artefacts, current disclosure restrictions and vendor-only rules.
- Replace the internal-label assertions in `ClientPublishedEstimate.temporary.test.tsx` with positive work-name and amount checks and negative disclosure checks. Inspect rendered and extracted text for grouped, direct, fallback, hidden and mixed lines. Do not weaken the existing visibility tests.
- **Checkpoint** Run a missing-item match returning a temporary line through rejection, correction, approval, reload and simulated publication. Verify manual, probable and mandatory additions obey the same rule. Show that a Custom variation still follows the first accepting Designer and cannot substitute for price approval.

## Phase 2. Scope-aware quotation

### T5. Establish one versioned terms source, AC4–AC6 and AC8

**Owner** Integration. **Depends on** Phase 1 checkpoint.

- Extend `shared/estimation/estimateProposal.d.ts` and `backend/src/domain/estimate-proposal.ts` with a new terms version, retaining the strict version 1 reader. Support unknown or inapplicable durations, relevant stages, filtered sections and empty material lists. Derive scope from saved included lines, authorised terms and allowed client visibility. Never classify a room by its label alone.
- **AC5 · Working days.** Where evidence is insufficient, allow Sales to confirm work categories and applicable working days on the estimate. Tie confirmations to relevant scope and invalidate them on material changes. Keep language neutral while uncertain. Use “To be confirmed after scope review” for an unknown timeline. Never use a guessed 21 or 60 days. Verify that changing one room's work clears affected timing evidence without discarding independent room measurements or changing an issued timeline.
- Call the same terms builder for Proposal, preview, published snapshot and revisions. Use the server issue date and existing 15-calendar-day India calculation unless an approved override applies. Draft dates remain provisional. Preserve historical snapshots, visibility enforcement, retry identity and issued files.
- **Verify** Test issue dates across midnight, month and year boundaries, altered scope, mixed and unknown scope, old readers and retries. The 19 December 2026 example expires 3 January 2027. No hard-coded 30-day alternative remains.

### T6. Render applicable milestones and specifications, AC4–AC6

**Owner** Proposal PDF and content. **Depends on** T5.

- Update `estimate-proposal-pdf/{pages,details,content,index}.ts` and related rendering helpers. Keep the ten sections, readable page breaks, continuation handling, room numbering and adjustment explanations. Cover both compact and full PDFs. Use the same filtered terms for letter, price, schedule, process, exclusions, materials, warranty and acceptance.
- For applicable non-PMC work retain 10%, 40%, 25%, 20% and 5%, due-day rules and any approved specific terms. Fit wording to scope without changing contractual triggers. Check that rounded stages sum exactly to the non-PMC basis and sign-off repeats the booking amount. Keep pure PMC recipient payments and mixed splits separate.
- **Verify** Extract text and inspect actual pages for paint and ceilings, carpentry, mixed work, long names, no materials and PMC cases. No unrelated woodwork, shutter, board, hinge or factory claims. Included work cannot also be excluded. No changes to collection or operational deadlines.

### T7. Reconcile visible prices and close phase 2, AC7–AC8

**Owner** Pricing and client UI owner for amounts and views. Integration owner joins T6 rendering and shared workspace. **Depends on** T5, then T6 for final composition.

- Reuse `estimate-gst-presentation.ts`, `estimate-quantity-presentation.ts`, `estimate-pdf-pricing.ts`, `client-quotation-projection.service.ts` and existing rounding and PMC rules. Carry the authoritative subtotal, tax rate and amount, round-off, payable and expiry into Summary, Proposal, client views and both PDFs. Keep tax-inclusive unit rate labels. Do not reconstruct totals by multiplying rounded displayed rates.
- Check discounts, hidden items, vendor-only liability, furniture fees and line-level tax allocation. Confirm the client projection discloses no suppressed scope. Retain the ₹708 and ₹1,307.46 quantity adjustments on the original fixture and its line order.
- **Checkpoint** Reconcile ₹2,04,927.48 + ₹36,886.95 − ₹0.43 = ₹2,41,814 across views. Repeat with a smaller project of a different scope, including a version with reordered rows. Verify a changed order can allocate a paise differently while the totals reconcile. Compare identical issue inputs for preview, newly published and re-opened documents.

## Phase 3. Documents, brief and eligibility

### T8. Connect the lead and the saved estimate, AC9

**Owner** Brief service and Sales panel. **Depends on** Phase 2 checkpoint.

- Reuse `LeadSiteScopeSection.tsx`, `LeadSiteScopeDialog.tsx`, the authenticated lead floor-plan route and `lead-floor-plan.service.ts`. Use one existing file reference across lead, setup and Builder. Preserve type and size checks, replacement, removal, storage cleanup and access control. Detect a replaced plan even if its filename is identical. Keep storage keys private.
- Add a scoped, revisioned requirements and design brief with author and update time, stable room references, inclusions, exclusions, preferences, constraints and notes. Present the real budget band or range, current tier choice, measurements and linked client requests. Keep requests, brief and design sign-off distinct. Offer direct corrections to missing inputs. Manual work remains available without a brief, attachment or provider.
- **Verify** Switching leads, duplicate room names, save/reload, two editors, deleted rooms, denied file access, replace/remove, and storage or metadata failure. Refresh both entry points and ensure no duplicate files, lost edits or cross-project data.

### T9. Provide trustworthy candidate lists, AC10

**Owner** Estimator eligibility. **Depends on** Phase 2 checkpoint.

- Build a server-side eligibility view over existing estimator reads. Keep manual eligibility unchanged. Distinguish unavailable manual rows from rows unsuitable for Claude. Count each item once within a category and expose permitted reasons and a review action. The five observed exclusions and the historical count of 22 are examples only.
- Require active status, matching current and live revisions, room compatibility, complete units, valid permitted tier and mode, and available pricing. Reject ambiguous, stale, incomplete and unapproved temporary candidates. Do not return a prior live rate for a diverged draft. Return only the minimal safe fields to the generation adapter. Recheck at acceptance.
- **Verify** Active, inactive, draft, invalid parent, missing unit, missing rate, changed revision, duplicate result and room mismatch fixtures. An estimator can still use existing eligible manual options. No catalogue writes.

### T10. Close phase 3, AC9–AC10

**Owner** Integration. **Depends on** T8 and T9.

- Wire “Documents and brief” into setup and Builder. Refresh lead, brief, plan, room, eligibility and review queries after relevant changes. Route readiness exceptions through AC3. Derive a server input fingerprint from the authorised versions, measurement facts, preferences and selection snapshot.
- **Checkpoint** With a 25 × 10 × 10 ft room, two 3 × 7 ft doors and two 4 × 4 ft windows, confirm 250 sq ft ceiling, 70 ft perimeter, 74 sq ft deductions and 626 sq ft walls. Change a linked source and preserve a manual override through save and reload. Verify default areas and counts are never interpreted as measured quantities. Complete a manual quotation with AI unavailable.

## Phase 4. Claude draft and estimator review

### T11. Generate suggestions safely, AC11

**Owner** Backend provider and draft service. **Depends on** T10 and the generation contract agreed with integration.

- Add an opt-in, server-side Claude adapter and scoped generation, status, cancellation and retry operations. Follow the existing backend runtime environment conventions in `backend/src/config/env.ts`. Keep credentials on the server. Confirm supported model and attachment formats against current provider documentation at implementation. Missing credentials give a useful unavailable state and leave manual work intact. Add the “Draft with Claude” action in Sales with a review of the proposed inputs before dispatch.
- Show exactly which rooms, measurements, permitted brief inputs, tier preference and budget band are selected. Require an explicit action to share the current authorised attachment. Recheck access, file version, size, format and safe content immediately before dispatch. If identifying details cannot be safely excluded, omit the attachment, explain why and offer text-only generation. Never transmit private links, credentials, contact data, costing or catalogue prices.
- Persist minimal job status and suggestion evidence separately from the estimate. Bind the request to its actor, scoped input fingerprint and idempotency key. Bound payloads, timeouts, retries and concurrent calls. Never hold a database transaction open across a provider request. Discard late or cancelled responses. Avoid logging prompts, documents and personal data.
- **Verify** Inspect outbound payloads with a synthetic provider. Test absent credentials, attachment opt-out, revoked access, oversized files, timeout, cancellation, duplicate generation, late completion, unsafe brief instructions and invalid output. No provider response alone changes an estimate.

### T12. Validate, review and apply, AC11–AC12

**Owners** Backend validation and frontend review in separate modules. Integration owner connects the normal save path. **Depends on** T10 and the same generation contract. T11 must be integrated before the checkpoint.

- Validate structured suggestion IDs, room, item, tier, mode, quantity, unit, basis and rationale. Reject unexpected monetary, approval or action fields. Unknown or incompatible items become visible exceptions. Use the normal measurement engine, `estimate-quantity-links.ts`, catalogue pricing, tier and dependency rules for previews and again at apply. Recheck permissions and all input versions. Never trust provider calculations.
- In a room-grouped review show reasons, measured basis, applicable rate, effects on totals, required and optional work, conflicts and unpriced exceptions. Support edit, reject, per-line accept and “Accept all eligible” with counts and a final preview. Unknowns go to AC3 only on Sales action. A mandatory temporary dependency goes through AC2. Protect manual values, Custom work, existing approvals and selections from silent replacement.
- Compare application-calculated tax-inclusive payable to the captured range or band. Distinguish below, within, above, incomplete and missing budget. Separate vendor obligations. Show warnings without applying discounts or historical-deal tolerances.
- **Checkpoint** Apply only explicitly confirmed changes once via the normal versioned draft save. Reject conflicting sessions without partial writes. Test replay, source cycles, missing tiers, invalid precision, stale plans, revised prices, duplicate items, 80-line review and manual edits. Reopen the resulting draft, Summary, Proposal and PDF. Applying a draft never submits or publishes it.

## Safe parallel work and integration order

| Phase | Independent work after the shared contract is settled | Required join |
| --- | --- | --- |
| 1 | T1 review service, T2 missing-item service and picker, T4 client description rendering | T3 integrates T1 and T2. T4 verifies the combined result after T3. |
| 2 | After T5, T6 owns PDF page layout and scope text. T7 owns financial presentation and client views. | T7 supplies values to T6. Only the PDF owner edits page files. Integration checks new and historical outputs together. |
| 3 | T8 owns brief and plan reuse. T9 owns the estimator eligibility view. | T10 connects both to the workspace and request inbox. |
| 4 | T11 provider adapter, T12 validation and T12 review UI can use the same agreed synthetic contract independently. | Integration joins them to the existing save path, then runs T13. |

When a boundary changes, pause the dependent task until the contract and fixtures agree. Do not run final acceptance during concurrent edits. In inline mode use the same joins in sequence.

## T13. Integrated verification and handoff, AC1–AC12

**Owner** Integration. **Depends on** All four checkpoints. Run an integrity review of the combined changes, resolve findings, then verify the final tree. In parallel mode use an independent reviewer followed by a verification runner. In inline mode perform these checks sequentially.

### Regression coverage

Run the relevant focused suites with each phase. Add new tests beside the affected modules for new operations, states and failure paths. Existing test names below are starting points. Run backend filters with `cd backend` then `npm test -- <filters>`, and frontend filters from `frontend` with the same test command. Use isolated databases and synthetic storage, mail and provider adapters. Exercise transactional paths on a disposable Mongo replica set.

| Coverage | Backend filters | Frontend filters |
| --- | --- | --- |
| AC1–AC3 | `estimator-catalogue-estimate estimate-custom-costing estimate-publication estimate-existing-item-revision quotation-approvals` | `ClientPublishedEstimate SubmittedEstimateBuilder CustomCostingPanel LeadEstimateWorkspace LeadEstimateRecommendations` |
| AC4–AC8 | `estimate-proposal estimate-pdf client-quotation-projection client-quotation-rendition estimate-publication` | `LeadEstimateWorkspace.rounding SalesDraftPdfPreview ClientQuotation QuotationPdfViewer` |
| AC9–AC10 | `lead-floor-plan quotation-measurements estimate-quantities estimator-catalogue-recommendations` | `LeadSiteScope RoomMeasurements estimateQuantityResolver LeadEstimateWorkspace.catalogue` |
| AC11–AC12 | New provider, result-validation and apply suites plus `quotation-edits estimate-tiers estimate-quantities` | New generation and review suites plus `ConfiguredEstimateBuilder LeadEstimateRecommendations LeadEstimateWorkspace.firstSubmit` |
| Every new operation | `authorization-policy super-admin-authorization frontend-authorization-contract route-operation-registry api-docs` | Authorisation and route visibility, read-only roles, expired access and wrong-project links |

### End-to-end acceptance

1. In the visible Codex browser, use dummy Sales data and pause at each handoff. On project A start with the lead plan and budget, confirm measurements, save the brief and build manually. Resolve a failed search, match it back to the right room, test rejection and approval through a separate authorised test identity and inspect the client-safe outcome. Keep the independent Designer Custom path working.
2. On project B use different quantities, ownership, tier, budget and scope. Exercise the same process using a controlled Claude response, an unknown item, a required temporary dependency and a manual exception. Verify the resulting saved draft and its projections. Return to A and confirm its values are unchanged. Check direct API denial for mismatched identities.
3. Check keyboard operation, focus return, readable statuses, error recovery and horizontal overflow at widths of 390, 768, 1024 and 1366 px. Inspect client text and printed pages in addition to DOM tests. Test committed-round retry and failed delivery with isolated doubles only. Do not send a quotation or actual client content externally.
4. Run `npm run typecheck`, `npm test` and `npm run build` in each of `backend` and `frontend` on a stable tree. From the root run `node scripts/release.mjs verify-local`, `git diff --check` and `git status --short`. Compare protected hashes, routes, role access and test write evidence against T0. Preserve every unrelated change. Never use a production store or modify either protected tab to make a test pass.
5. Report results against AC1–AC12 with commands, actual counts, failed or skipped checks, observed browser outcomes and any environment limitations. Distinguish synthetic Claude verification from any authorised real provider check. Keep manual fallback available. Do not claim a live provider result without evidence.

**Stop conditions.** Reject publication on stale approval, unverified price or a monetary discrepancy. Stop a rollout if it could overwrite issued evidence, expose a hidden item, drop a pending review or require protected catalogue changes. Preserve audit records and existing quotation readers. Rollback must continue blocking unapproved prices. No bulk rewrite, remote send or deployment is part of this plan.
