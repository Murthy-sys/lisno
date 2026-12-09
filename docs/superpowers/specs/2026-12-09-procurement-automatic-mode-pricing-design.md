# Procurement automatic mode pricing

Date: 2026-12-09
Status: proposed specification; awaiting approval. No application changes in this stage.

## Goal

On the Non-PMC Procurement bidding page, show simple Sub-vendor and In-house radio buttons. Changing the radio automatically calculates and saves the selected mode and refreshes its bidding price and total without separate Preview calculation or Save mode buttons in the ordinary flow.

This extends the preceding base-price correction. Preserve all existing uncommitted/untracked changes, including that correction and any Project Manager work.

## Current behaviour and evidence

- `frontend/src/features/procurement/ProcurementBasketModeEditor.tsx` requires opening an expansion, choosing a local radio state, requesting a preview, and saving separately. Radio selection alone does not change the authoritative bidding reference.
- Its save mutation already uses source/revision/version checks and idempotency, then invalidates basket, preparation, enquiry, comparison, award, monitor and invitation-preview queries.
- `ProcurementBasketEnquiry.tsx` retains a loaded preparation digest. After mode changes, this can show “The BOQ changed while you were editing” even for a new, untouched enquiry. The screenshot shows this state.
- Backend `project-purchase-order-mode.service.ts` selects `line.modeTier ?? "signature"` and passes the selected tier into the bidding-reference projection. That explains the previously traced Signature Labour 200 + Material 200 = 400.
- The user's Configuration screenshot visibly shows Labour 100. Its Material rate and selected configuration scope are not shown. The latest Procurement screenshot shows Sub-vendor 100 and quantity 1,500. Do not infer the missing Material amount or assume those screenshots establish identical revisions/scopes.

## Pricing source decision proposed for approval

Use the Main Line's latest saved **Default configuration** base costs for standard-item Procurement bidding, independently of the approved estimate's Signature/Premium/Functional tier. This is a proposed clarification of the outstanding source question, not a claim that the user already expressly selected Default.

- Sub-vendor: the one common saved Default Sub-vendor base per unit.
- In-house: saved Default Labour plus Material bases for the applicable configured components; count each component once.
- Total: server-calculated base per unit multiplied by approved quantity using established paise/quantity precision.
- Custom Items: retain Designer-approved saved base costs.
- No fallback to Signature or another tier when Default costs are incomplete. Show unavailable and the reason.
- No project override, low-quantity impact, profit, discount or GST in the bidding reference.
- Existing estimate, order and execution-cost calculations retain their current pricing authority. Isolate the Default source change to the bidding projection; audit its source identity and preserve dispatch freshness checks.

Approving this specification also approves the explicit Default-cost rule above. If tier-specific bidding is intended instead, this section must be revised before implementation. No exact In-house numeric expectation is set until both saved bases are verified.

## Interaction requirements

1. Place the two labelled radios directly in each eligible Non-PMC line; ordinary selection needs no expansion, Preview or Save action. Keep detailed project-only execution costs behind an optional details control to reduce clutter without removing that workflow.
2. A changed selection invokes the backend validation/calculation and save flow automatically. Use the selected event value, not stale React state. Reuse existing endpoints and server-authoritative calculations.
3. While pending, show a concise saving/calculating status, mark old prices as pending, and block invitations and further mode changes for that line. Never present the previous mode's price as the newly selected result.
4. After save, refresh the saved mode and backend bidding reference together. Update unit rate, total, execution source and explanatory basis. Approved customer amounts remain unchanged.
5. On failure, show the reason and return the radio to the last saved mode. Refetch after ambiguous/network failures before allowing another write; retain retry idempotency and reject stale versions. Do not silently overwrite another user's mode decision.
6. Configuration-integrity recovery still requires its existing reason and acknowledgement. Missing required evidence, frozen/issued scope, permissions and unavailable modes remain enforced. Do not auto-acknowledge exceptional recovery merely because a radio was selected.
7. Auto-refresh the BOQ basis after this page's successful mode change only for a new/untouched unsent enquiry with no user edits at risk. Preserve valid vendor selections where eligible and revalidate before dispatch. Never silently rewrite sent snapshots, counteroffers or manually edited/reconciled BOQs. Real concurrent changes retain conflict handling.
8. Existing native clients remain API compatible and display the same server reference. This interaction change targets the supplied web bidding page; a native interaction redesign is outside this scope.

## Data, API and authorization impacts

Reuse current preview/save and enquiry APIs where possible. Backend mode save remains authenticated, scoped, version checked, idempotent and audited under the actual actor. UI visibility is not enforcement. If additional Default-source provenance is required, make it additive in the internal reference contract and retain the public amount-only allowlist. Do not accept client-calculated prices.

Current internal Configuration authority remains latest saved draft, otherwise active, joined by stable Main Line ID. Existing activation gates still govern new vendor dispatch. Frozen invitations and approved customer artifacts are immutable.

Likely affected areas are the mode editor, ScopePanel, enquiry synchronization and their tests; backend bidding projection/source selection and reference contract/tests; OpenAPI and mirrored client types only if the additive contract needs adjustment. Exact file ownership and dependency ordering belong in the subsequent task plan.

## Scope constraints and rollback

No Finance, Estimation, PMC or Project Manager workflow expansion; no component order issuance, shared Configuration edits, production writes, deployment, migration, dependency installation or historical backfill. No automatic email/invitation dispatch from a radio selection.

Preserve existing history readers on rollback. A UI rollback must retain support for stored reference snapshots; pause affected new dispatch if reverting the server pricing source cannot honor its provenance. No database/index migration is expected.

## Risks and verification criteria

- Switching modes must not race, duplicate saves, show stale values, or leave invitations enabled during refresh. Test delayed success, failure, duplicate attempts, external edits and ambiguous network outcomes.
- Default and Signature fixtures must deliberately differ: prove Default Sub-vendor and Default Labour + Material are used, with unequal Labour/Material values and fractional quantity. Prove missing Default is unavailable rather than a Signature fallback.
- Verify Custom Item base authority, project-override exclusion, hidden breakdown privacy and frozen historical references.
- Test new/untouched BOQ refresh versus edited/sent/concurrently modified BOQs, and preserve mail preflight and dispatch fences.
- Render radio changes with keyboard/screen-reader states at desktop/tablet/mobile widths; no manual Preview/Save in the ordinary flow. Test saved radio, unit price and total stay consistent and approved customer amount does not change.
- Run focused backend replica-set and frontend interaction regressions, applicable typechecks/builds and native contract checks if shared fields change. Classify known baseline failures separately. Capture the current dirty-file baseline and per-target diffs before writers start.

## Acceptance criteria

A1. One radio change completes a valid ordinary mode calculation/save and refreshes the bidding price automatically.
A2. Standard-item bidding uses the approved Default-source rule; In-house sums actual saved Labour and Material bases, Sub-vendor uses its saved common base.
A3. Pending/error/conflict states cannot produce a stale invitation or false saved price.
A4. A successful local mode change does not require manually loading an otherwise untouched unsent BOQ; edited and historical BOQs remain protected.
A5. Existing customer amounts, other pricing workflows, approvals, permissions, recovery audits and private-cost boundaries remain intact.
A6. Existing dirty/untracked work is preserved and verification evidence is reported honestly.
