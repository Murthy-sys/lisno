# Custom Main Line: Designer costing and approval before Client estimation

Date: 2026-11-28
Status: Specification proposed for approval. No task plan or implementation for this request has been created.

## Goal and confirmed decisions

When a selected estimate Main Line is marked **Custom**, a Designer must check its scope, provide its base cost, and explicitly approve that costing before Lisno sends the estimate to the Client.

Confirmed by the user:

- Designer enters **base cost**; Lisno applies the existing margin and tax rules. The entry is not the final customer selling rate.
- Show available Designers using the existing Super Admin suggestion experience, including language, saved location and project workload.
- Use the existing **assignment request → Designer acceptance** interaction, rather than silently assigning someone.

This request supersedes the pricing/approval non-goals of the 2026-11-25 Standard/Custom-label specification for selected Custom lines. It preserves Standard pricing and the separate **Client design approval → Designer signoff → Procurement** workflow implemented on 2026-11-28.

## Current behavior and evidence

| Area | Current evidence | Consequence |
| --- | --- | --- |
| Custom selection | `frontend/src/features/leads/configuredEstimate.ts`, `updateConfiguredLinePricing`, treats a customization-only update as metadata. `backend/src/models/Estimate.ts` stores `customizationType` separately from Standard/Special classification and Main Line/temporary item type. | Custom currently has no costing review or price effect. Scope is this saved Custom flag, not temporary items or Configuration `designRules.itemNature`. |
| Commercial identity | `backend/src/services/estimate-collaboration-policy.service.ts`, `estimateQuotationContent`, explicitly removes `customizationType` from commercial comparison. | Custom costing and approval provenance must now participate in relevant commercial/source validation. A label change cannot retain a different price source silently. |
| Price authority | `backend/src/routes/estimates.ts` accepts configured inputs but validates rates against current Configuration. `quotation.service.ts` reprices selections through `pricedLine`. | A Designer-approved estimate-specific base-cost source is required. Reusing unrestricted manual-rate inputs would bypass the requested approval. |
| Financial calculation | `ai-estimator-knowledge-mode-calculation.ts` implements Sub-Vendor, PMC and separate In-house labour/material calculation, low-quantity impact, gross margins and discounts. `estimate-component-pricing.service.ts` creates immutable component-selling evidence. | Reuse these calculations, including per-component rounding and PMC payment splitting. A single invented markup formula is insufficient. |
| Publication | `estimate-publication.service.ts` validates, generates/stores a PDF, then commits its review round and publication transaction. `/submit` and `/send-client` in `routes/estimates.ts` have different commercial branches. | Gate every new publication in the shared service before artifact generation and again transactionally, with early UI/route feedback. Do not rely on a single button or threshold-based approval path. |
| Designer selection | `DesignAssignmentPanel.tsx`, `designer-assignment.service.ts` and `domain/designer-assignment.ts` show active Designers, project count, preferred/known languages, location and match reasons; requests require acceptance. | Reuse presentation and matching logic. Availability currently means active/eligible plus recorded workload, not a verified calendar slot. |
| Assignment timing | `project-workflow.service.ts`, `readDesignerAssignmentSource`, requires a Client-approved estimate before normal Design assignment. The current suggestions service is Super Admin-only. | Custom costing needs an earlier, narrowly scoped assignment purpose. Broadening normal Design assignment or granting unrestricted project access would create an approval cycle/security regression. |
| Existing estimate review | `/estimates/:id/assign` and `/designer-decision` assign commercial review only after `pending_manager_assignment`; they do not provide per-line custom cost entry. | The existing threshold review must not substitute for explicit custom costing or bypass it. |
| Client editing | `clientQuotationEditable` and `quotation.service.ts` allow V3 Client edits to supersede pending rounds. | Quantity, tier, mode and other relevant edits must invalidate custom costing and cannot silently restore standard rates. |
| Native compatibility | Mobile estimate authoring has explicit line parsers/serializers and pricing-source enums; the current Custom metadata is not comprehensively represented there. | Native clients must preserve the Custom flag, costing provenance and blocked state, and expose the costing assignment/review workflow consistently. |

The worktree contains the completed, uncommitted Designer-signoff implementation. Its initial status and tracked diff are captured under `/tmp/lisno-custom-cost-approval/`; preserve those changes. No application backend is to be started.

## Scope and approach

Use **estimate-scoped custom costing**, with one accepted costing Designer responsible for that estimate and separate approval evidence for every included Custom line occurrence. Stable estimate-line, room and Main Line IDs distinguish the same Main Line used in different rooms or projects.

The costing assignment is a separate purpose of the existing request/accept pattern. Acceptance grants only the custom-cost review context. It does not appoint the project's primary Designer, open later Design stages, sign off drawings, or release Procurement. Existing project assignment and costing assignment are displayed with distinct labels.

The estimate's authorized editor requests costing from the estimation workspace: the assigned Sales owner initially, the current primary Designer in the permitted post-approval editing phase, or Super Admin. This follows existing estimate edit ownership. General project membership, an Admin label or being another Designer does not grant this action. The selected costing Designer may accept/decline, enter costs and approve only their accepted estimate assignment. Super Admin can manage requests and assignment recovery but cannot impersonate the personal Designer costing approval.

**Alternative considered:** expand normal project Design assignment to before Client estimation approval. This would couple costing to project ownership, kickoff and drawing tasks and change an established approval boundary. A separate costing purpose keeps the required early review narrow while reusing candidate selection and request handling.

## Product behavior

### 1. Select and request review

1. The existing Standard/Custom control remains per configured Main Line occurrence. Only included Custom lines require approval; excluded lines retain history without blocking the estimate.
2. Save the custom scope before requesting review. Show the Main Line, room, specification, UOM, quantity/dimensions, mode/tier and any custom-scope notes. Missing mandatory dimensions or required pricing-policy inputs are explicit blockers.
3. Show **Custom items need Designer costing**, the number pending, and **Request Designer costing**. Saving an incomplete draft remains possible; do not invent a zero cost or treat the ordinary configured rate as approved custom pricing.
4. Open available Designers with the same pagination, name search, workload, preferred/known language and saved-location matching as Super Admin. Explain unknown matches instead of inventing missing profile values. Keep eligible non-matching Designers selectable, as today.
5. Send a costing assignment request. Show pending, accepted, declined and cancelled states. Reuse the safe request preview and first-acceptance-wins behavior if multiple requests are pending; other requests close atomically when one is accepted. Exact retries do not create duplicate requests or inbox entries.
6. A requested Designer sees enough non-sensitive scope to decide whether to accept. Full custom costing access begins only after acceptance. Acceptance does not grant edit rights over the rest of the estimate.

### 2. Cost and approve

1. The accepted Designer opens **Custom item costing** and checks each pending line against its current scope.
2. Enter base cost **per saved UOM, before GST**, with explicit currency/unit labels. Input precision is two decimal places and storage/calculation uses integer paise. Approved cost must be positive; absence or an accidental zero is not a valid approval.
3. Sub-Vendor/PMC use the approved custom unit base cost in the established calculation. In-house requires the labour/material base inputs for the selected components where the existing pricing policy calculates them separately; show their combined cost without inventing a split from one total.
4. Margins, low-quantity thresholds/impact, discounts, UOM precision and applicable tax policy remain Configuration-controlled. Designer approval does not authorize editing those shared rules. Missing or incompatible rules block approval with an actionable explanation.
5. Show the calculated selling result through existing pricing disclosures. **Save costing** keeps a draft; **Approve custom cost** records an explicit, version-bound Designer decision. **Request changes** requires a reason and returns the line to its editor for clarification.
6. An approval records the Designer, server time, exact line/source identity, cost inputs and calculation-policy fingerprint. Historical decisions remain immutable. A correction creates a new decision/revision rather than editing the old approval.
7. When every included Custom line has a current approval and complete price, remove the costing blocker. Existing estimate submission, Sales approval and Client-send permissions still apply; costing approval itself sends nothing.

### 3. Changes and history

- Changes to custom scope/specification, quantity/dimensions, UOM, pricing mode/tier, component selection, proposed cost or relevant pricing rules invalidate the affected approval. Unrelated project/room display-name edits do not invalidate costing merely because a general record version changed.
- Changes to one line do not invalidate unrelated approved lines. Cost review uses line/source fingerprints with transaction CAS, not an estimate-wide approval invalidation for every unrelated edit.
- Custom → Standard restores the current allowed Standard price source and removes the custom override from the working line. It cannot carry an approved custom rate under a Standard label. Approval history remains available.
- Re-including a Custom line rechecks its current source and approval; a missing/stale approval blocks sending. Copying or recreating a line/estimate does not copy another line's approval authority.
- Reassignment, decline/cancellation, user deactivation and completed-project restrictions are checked server-side. Approval commands from a former/inactive assignee fail. Existing immutable approvals remain evidence for their unchanged source; a new costing or source change requires the current assignee's approval.
- Already published/approved estimates, issued PDFs, receipts, design signatures and work orders remain immutable. Existing unissued drafts with selected Custom lines need approval before their next new publication. Exact retries/delivery of an already committed historical publication preserve its stored artifact; they do not regenerate it using current pricing.

## Financial and source invariants

- Custom base cost is **estimate-line-specific**. Never update a shared Configuration Main Line, another room occurrence, another estimate or project.
- Resolve current Configuration-owned names, units and pricing policies by stable Main Line ID, using latest saved draft revision when present, otherwise saved active revision. Override only the authorized base-cost inputs for the approved custom line.
- Keep an explicit internal pricing provenance such as `designer_approved`, plus the immutable custom approval reference and pricing fingerprint. Do not mislabel a custom cost as Configuration or accept a forged/manual price as equivalent approval.
- Compute quantities, low-quantity impact, gross-margin selling price, discounts, PMC vendor/Lisno split, tax and round-off through the established arithmetic. Preserve separate In-house component rounding. Do not add a percentage directly where the existing calculator uses gross margin.
- Maintain private base-cost evidence in a protected internal representation. Client APIs, PDFs, emails, shared links, broad notifications and public logs receive only permitted customer-selling data. Do not accidentally serialize private cost inputs by spreading an estimate document.
- New published snapshots freeze approved selling amounts and internally trace the corresponding custom approval. Historical approved financial baselines, Procurement amounts and issued artifacts continue to use their frozen estimate source. Existing downstream configuration/procurement override rules must remain distinct.
- Before final publication, reconcile every selected line and aggregate total in paise. Pending/stale costing cannot appear as a complete, ready-to-send total.

## State, contract and permission impacts

Assignment state: `pending → accepted | declined | cancelled`; replaced/outdated requests retain their terminal reason. One effective accepted costing assignment exists per estimate.

Line state projection: `awaiting_assignment`, `awaiting_designer_acceptance`, `awaiting_cost`, `cost_draft`, `changes_requested`, `approved`, `stale`; exclusion/Standard is `not_required`. These are separate from Client estimate approval, Design-plan status and Procurement signoff.

Introduce shared typed contracts for candidate/request summaries, accepted assignment, per-line costing state, missing/stale blockers, cost commands and approval decisions. Each mutation carries stable IDs, expected assignment/source/version tokens and an idempotency key. The backend derives actor/time, allowed actions, costs and publication readiness.

Add scoped operations for costing suggestions/request/cancel, Designer accept/decline, cost draft and approve/request-changes. Align the canonical backend operation registry, OpenAPI inventory, web authorization contract and native operation/permission manifests. Protect Designer decisions as personal operations; Super Admin overrides apply only to explicitly authorized management actions. Extend existing repository boundaries where shared assignment/identity data is needed and keep memory/Mongo behavior aligned.

Persist assignment purpose separately from normal project Design assignment, either using a safely discriminated existing request model or a narrow related model. New purpose-specific constraints must not invalidate old request rows or change normal assignment eligibility. Persist cost decisions as append-only evidence with stable line/source and command uniqueness. Do not tie costing access to initial Client approval or to the later project Design assignment requirement.

Authorization matrix:

| Actor | Allowed behavior |
| --- | --- |
| Authorized Sales estimate owner / post-phase primary Designer | Save their permitted working scope; see costing status; browse scoped suggestions; send/cancel their costing requests; send the estimate only after all costing and existing gates pass. |
| Requested Designer | Read safe invitation preview; accept/decline their own request. |
| Accepted costing Designer | Read assigned costing scope; enter private base costs; approve/request changes for current Custom lines. No unrestricted estimate/project/configuration writes. |
| Super Admin | Scoped costing oversight/request management and audited recovery; no personal Designer-approval bypass. |
| Other staff | Existing authorized reads only, with private-cost redaction and no implicit new assignment/approval permissions. |
| Client | Existing quotation choices and customer totals only; never base cost or Designer approval authority. |

## Publication, concurrency and failure behavior

1. Centralize the authoritative Custom-cost readiness check and reuse it in all new publication paths: initial direct submit, threshold/manager path, send-client, revised quotation publication, and any alternative client-facing publishing entry point.
2. Check before generating/storing a new Client-ready artifact and recheck/fence in the publication transaction. A concurrent cost, scope, assignment or applicable policy change must cause a conflict/retry that sees the new state. Roll back database effects and compensate stored artifacts if validation fails after storage.
3. Client-facing draft/proposal downloads must not present pending custom pricing as ready. Preserve authorized immutable historical downloads and internal draft review, with clear incomplete status and no private costs.
4. V3 Client edits that affect a Custom line must supersede the pending round as today, invalidate affected costing and require staff re-costing/republication before a new Client approval. They must not silently replace custom pricing with Configuration's base rate.
5. Saving incomplete drafts, requesting/accepting a Designer, or approving costs does not publish an estimate, send a Client email, activate Design or create Procurement work.
6. Keep committed publication independent of external email success; retry the same stored round/artifact under existing disabled/failed delivery semantics. Assignment notifications use existing internal inbox patterns without adding an unapproved external-mail channel.
7. Preserve uncertain-response commands for exact retry. Reject changed-payload key reuse, stale versions, cross-project references and revoked access without partial price/approval writes. Duplicate/concurrent approvals cannot double-apply amounts or create duplicate effective decisions.

## UX and compatibility

Extend the existing estimation rows and Designer inbox/workspace. Show concise costing status beside the Custom choice and a summary near Send. The primary next action follows the state: request Designer, await acceptance, enter cost, review changes, or approve cost. Show why sending is blocked and provide a route to the relevant review to authorized actors.

Provide loading, no-Designer, permission-denied, declined/cancelled, changed-scope, unavailable-policy, failed-save and uncertain-retry states. Keep drafts recoverable without presenting stale permission/source data as actionable. Use accessible labels including room/Main Line/UOM, visible focus, keyboard controls and responsive layout; reuse existing design primitives without new decorative effects or dependencies.

Web and native read/write contracts must preserve Custom metadata and approval references. Old payloads omitting these fields must not erase a stored Custom choice or approved provenance. Older clients may receive a clear backend costing-required error; they cannot bypass the gate. Add the necessary native request/review/status flows rather than allowing native save/reprice paths to replace custom pricing silently.

## Assumptions and non-goals

- The user's request to reuse Super Admin assignment is interpreted as the same suggestions/request/accept experience within the costing purpose. The authorized estimate editor can initiate it; it does not grant that editor access to the general Super Admin assignment API.
- Reuse currently stored location and project-location matching, preferred language and workload. The final clarification requested the existing request flow; adding a new Designer preferred-work-locations profile field or geolocation service is outside this scope.
- One accepted costing Designer covers an estimate's Custom lines; approvals remain per line/room occurrence. No automatic copying of one approved cost to every use of a catalogue item.
- Temporary items, legacy rows without the Custom flag, and Configuration item-nature rules do not independently trigger this workflow.
- No redesign of ordinary Design assignment, existing high-value commercial review, pricing policy ownership, or the new pre-Procurement Designer signoff.
- No production backfill, retroactive invalidation of historical published artifacts, deployment, seed, migration execution, commit/push or real customer communication. Any new purpose/index rollout needs a separately authorized operational step if required.
- No unresolved product question is required to draft this specification; the stated assumptions and permission boundary are part of its approval.

## Risks and mitigations

- **Pre-approval assignment deadlock:** keep early costing requests separate from normal Design assignment and prove first-estimate costing without Client approval.
- **Price leakage or accidental shared edits:** private base-cost records, explicit response projections and estimate-line scope; test two unequal projects and the same Main Line in two rooms.
- **Alternate-path bypass:** use one backend readiness resolver and audit submit/send, direct services, Client repricing, downloadable proposals, native saves and publication retries.
- **Incorrect mode arithmetic:** use real Sub-Vendor, PMC and In-house calculators, different low-quantity thresholds, quantities and component margins; no fallback cost or blended margin.
- **Stale approval/reassignment races:** immutable source fingerprints, source/authorization fences, CAS and actual replica-set race tests.
- **Regression in prior work:** preserve the existing uncommitted signoff changes and Standard behavior; document baseline failures separately from new failures.

## Acceptance criteria and verification

| ID | Acceptance criterion | Required evidence after execution approval |
| --- | --- | --- |
| AC1 | Saving a selected Custom Main Line creates an actionable costing-required state without changing other lines or shared Configuration. | Web/native save/reload, omitted-field compatibility, same Main Line in two rooms and two projects, excluded/Standard controls. |
| AC2 | Available Designers use existing language/location/workload matching and assignment request/accept behavior before initial Client estimate approval. | Candidate access tests, missing-profile states, acceptance/decline/cancel, concurrent first acceptance, safe preview and no project Design assignment side effects. |
| AC3 | Only the accepted active costing Designer can enter and approve the current Custom cost; approval is explicit and immutable. | Asymmetric identity matrix, Super Admin personal-action denial, former assignee/inactive user, completed project, command replay and duplicate races. |
| AC4 | Custom base costs produce correct existing mode/margin/impact/tax calculations in integer paise, without private-cost leakage. | Unequal project/room cost fixtures, PMC split reconciliation, separate In-house labour/material component rounding, publication/PDF/Client payload inspection. |
| AC5 | Every new estimate publication containing an included Custom line requires current approval; missing/stale states produce no new Client artifact/review/mail side effects. | Initial/revised and threshold/direct-send routes, direct service calls, native paths, publication rollback and disabled/failed/successful delivery tests. |
| AC6 | Relevant edits invalidate only affected approval; Standard switching, Client mode/tier edits, catalogue refresh and concurrent changes cannot retain or publish an unauthorized custom price. | Source-fingerprint, price-source and real transaction-race tests; safe reinclude/copy behavior; no lost drafts. |
| AC7 | Existing historical approvals, PDFs, estimate baselines, orders, Standard pricing and Designer Procurement signoff remain valid and unchanged. | Immutable snapshot/replay tests and targeted existing finance/design/Procurement regressions. |
| AC8 | Web/native users can complete request, acceptance, costing and approval with clear blockers, responsive layout and accessible interaction. | Rendered state/permission tests; desktop/mobile browser widths and keyboard/axe checks; native interaction tests and Android JS export. |
| AC9 | Contracts, authorization, persistence and source projections agree across all consumers. | Canonical/mirror/provenance tests, affected memory/Mongo paths, typechecks/builds, focused and appropriate integrated suites, `git diff --check`. |

At this stage only read-only investigation and this specification were created. Implementation tests, application startup, task planning and agents have not been started for this new request.
