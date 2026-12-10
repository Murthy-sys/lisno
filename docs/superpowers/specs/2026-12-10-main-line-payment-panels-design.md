# Compact Main Line payment panels

Status: approved and implemented in Mode A; integrated review, tests, builds and responsive component verification completed. Supersedes the presentation and project-only submission portions of the awarded Main Line payment specification; preserves its award eligibility and financial safeguards.

## Goal and scope

Refine the Client Payments to Lisno section only: show project total and balance first, followed by compact expandable Main Line panels showing total, paid, balance and next payment amount. Match the existing compact Vendor screen styling. Keep only necessary information and actions. The Vendor screen itself and direct-to-vendor PMC payments are not being redesigned.

## Current behavior and evidence

- `frontend/src/features/workflow/SignoffPaymentPanel.tsx` renders repeated project/breakdown summaries, an awarded-scope table, a project-wide submission form and transaction history.
- `backend/src/models/ClientSignoffPaymentReceipt.ts` records project, signer, source digest and receipt amount/status, but no Main Line/source-line allocation. Existing paid amounts cannot truthfully be attributed to individual Main Lines.
- The new awarded eligibility reader/calculator derives approved customer amounts and available collection capacity from effective approved work-order revisions. Receipt submission already rechecks eligibility inside the shared project transaction fence.
- `frontend/src/features/vendor/vendorPaymentChecks.css` screen-density rules use 14px section headings, 12–13px content, 18px summary values, 6–10px padding, compact controls and thin borders. Reuse this visual language with scoped payment styles and existing tokens/components.

## Recommended approach and alternatives

Add explicit source-line attribution to new receipts submitted from a Main Line panel. Preserve old receipts as project-level, unallocated history. This supports real line-level paid/balance figures without rewriting historical finance records.

A display-only accordion could reuse existing data, but cannot provide accurate line-level paid and balance amounts. Automatically spreading historical receipts across lines would invent financial attribution and is excluded. Manual historical allocation would require a separate audited workflow and is outside this change.

## UX requirements

1. At the top, one compact summary strip: **Total project amount (to Lisno)** and **Balance to Lisno**. These retain the existing approved Lisno collection boundary; direct vendor payments remain separate. Balance excludes verified receipts, while pending receipts reserve payment capacity. Show pending amount only when nonzero.
2. Replace the awarded table with one expandable panel per stable Main Line ID. Combine matching room/source rows beneath that Main Line; never group by name alone. For legacy lines without a Main Line ID, retain distinct approved source identities.
3. The collapsed summary shows Main Line name and concise total/balance values. Expanded content shows **Total amount**, **Paid**, **Balance**, and **Next payment amount**, followed by the receipt form and relevant receipt history. Work-order reference and room/scope appear only where needed to identify the work.
4. Main Line total means the approved customer amount payable to Lisno for that line; awarded eligibility can be lower for partial awards. Paid means verified, explicitly allocated receipts. Pending is shown separately when nonzero; rejected receipts do not consume capacity.
5. “Next payment amount” means the maximum currently available to submit for this Main Line after awarded eligibility, allocated receipts and project-wide reservations. It is not a new milestone schedule or mandatory installment. Use brief supporting copy “Available now” where necessary; allow a smaller positive submission.
6. New receipt submission occurs inside its Main Line panel, with explicit approved source identity. Where a Main Line covers multiple source/room rows, identify the selected source before submission; never arbitrarily assign money across rooms. Group totals sum source values, but form validation uses the selected source limit and project limit.
7. Old unallocated receipts remain in a compact project-history disclosure. If verified unallocated receipts exist, affected Main Line paid/balance fields show **Not allocated** rather than a false zero or fabricated balance; show one shared explanation and the allocated subtotal in expanded detail when useful. Project totals remain accurate. New submissions remain constrained by project capacity, including all old receipts.
8. Panels start collapsed to keep the screen compact. Native disclosure or equivalent accessible controls support keyboard activation, visible focus, and long names/amounts. On mobile the four values wrap into two columns; forms stack without page overflow.
9. Before award, keep the existing locked explanation and no editable receipt form. Missing/inconsistent scope, stale data, zero capacity and permission failures keep payment controls unavailable. Existing Finance review/history and centered success feedback stay intact.
10. Remove repeated aggregate breakdown blocks and explanatory prose from the default Client view. Retain financial distinctions, round-off/additional charges and exceptions in a small disclosure or concise conditional note when relevant. Do not alter staff workflow merely for Client styling.

## Data, API and financial invariants

- Store immutable allocation identity on new receipts: project, approved estimate/review/version and approved source-line key, with Main Line identity derived/validated by the backend. Optional persisted allocation supports historical records; new submissions require explicit valid scope. Return safe allocation fields in read DTOs and align OpenAPI/frontend types.
- Compute line values on the backend using integer paise. For source s, verified allocation V_s and pending allocation P_s: approved balance = max(0, approvedLisno_s − V_s); available source amount = max(0, eligibleLisno_s − V_s − P_s). New submission must also fit the existing global capacity. Main Line summaries aggregate compatible source rows without duplicating project reservations.
- Pending/verified receipts without allocation still reduce global capacity. Do not subtract the same unallocated amount independently from every line. Individual displayed maxima are constrained by shared project capacity and are not additive promises; every submit rechecks transactionally.
- Project round-off/additional charges remain explicit project adjustments; never duplicate them across Main Lines. Do not invent an award allocation for excluded charges. Any existing project adjustment collection path must retain its exact source and cap; if the current contract cannot collect a residual through a source-scoped form, present it separately and leave it unavailable pending explicit supported eligibility rather than silently attaching it to a line.
- Preserve immutable approved customer pricing, PMC fee-only Lisno collection, effective issued revision handling, partial-award math, authorization, source/version checks, storage cleanup and audit actor identity.
- Include allocation in new request identity/deduplication so one receipt cannot be replayed against a different line. Preserve exact legacy accepted replay and Finance verify/reject of existing receipts. Reject cross-project, unawarded, incompatible or unknown allocation identities.
- Award changes, receipt submission, verification and rejection must refresh all affected project and Main Line balances. Backend shared transaction fences continue to serialize competing receipts and order revisions.

## Assumptions and open decisions

- This request authorizes specifying the minimal receipt-allocation contract required for accurate line totals; implementation still follows approval gates.
- “Project amount” within this section is the approved amount payable to Lisno, not direct vendor principal. Explicit labels avoid combining unlike recipient totals.
- “Next payment” is current submission capacity, not a scheduled installment. No new schedule, percentage plan or due-date engine is proposed.
- Existing receipts remain unallocated; no migration or inferred historical split is proposed. Spec approval accepts this visible limitation.
- No blocking open product decision with these defaults. Material discoveries about allocation identity or residual adjustments must be reconciled before implementation, not hidden with frontend calculations.

## Risks and compatibility

This is a financial contract change as well as a UI refinement. Historical attribution, replay identity, stale concurrent submissions and estimate-version changes need regression coverage. Added persistence fields are optional for legacy reads; old clients attempting new unscoped submissions must receive a clear refresh/selection error. No live migration, backfill, deployment or permission expansion is included. Preserve all existing dirty workspace changes.

## Acceptance criteria

- A clean Vendor-style summary appears first, followed by compact Main Line disclosures, with only required content.
- Each Main Line exposes total, paid, balance and next payment amount accurately, or explicit unallocated state where history prevents a truthful balance.
- At least two unequal Main Lines and two unequal projects reconcile independently; room/source identities and duplicate names cannot misattribute money.
- New receipt allocation survives pending → verified/rejected transitions, retries and page reloads. Pending receipts reserve capacity; rejected receipts release it.
- Legacy history/replay/review work unchanged and are never silently assigned to Main Lines.
- Concurrent same-line and different-line submissions cannot exceed line or project capacity; award revisions and stale clients cannot bypass limits.
- PMC fees, partial awards, tax, round-off, excluded addenda and zero-value placeholders retain established financial behavior or clearly expose unsupported residuals.
- Rendered desktop/mobile, keyboard, loading/error/unavailable, historical-data and permission states pass focused checks. Relevant backend replica tests, frontend tests, typechecks/builds and diff hygiene pass before handoff.

## Expected affected areas

Receipt persistence/service/route validation and eligibility contracts; OpenAPI; Client payment presentation and scoped CSS; related tests and query invalidation. Reuse existing shared components. No new dependency is expected. A separate task plan is created only after this specification is approved.

Implementation evidence and verification limits are recorded in the [task plan](../plans/2026-12-10-main-line-payment-panels.md).
