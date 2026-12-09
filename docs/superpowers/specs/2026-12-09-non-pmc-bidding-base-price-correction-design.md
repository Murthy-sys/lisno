# Non-PMC bidding reference: configured base costs

Status: specification awaiting approval. Date: 2026-12-09.

## Goal and confirmed decision

For Non-PMC Procurement, show and send a bidding reference derived from the selected execution mode's saved base costs. The user explicitly confirmed **one common Main Line base price** for Sub-vendor invitations. This supersedes the earlier vendor-specific reference rule for this correction. Vendor quotations remain independently entered commercial offers.

- Sub-vendor: the applicable saved Configuration Sub-vendor base rate for that Main Line, common to all invited vendors.
- In-house: saved Material base rate plus saved Labour base rate for the selected scope. With configured components, sum the applicable selected components once each.
- Bidding reference total: base rate multiplied by approved quantity, using the established UOM precision and integer-paise arithmetic.
- Exclude low-quantity impacts, markup, profit, discounts and GST from the bidding base. Do not substitute the customer selling amount, adjusted execution cost, vendor quotation or project-only override.
- Custom Items retain the previously confirmed Designer-approved saved base-cost authority; do not replace it with selling values or a standard Main Line fallback.

## Current evidence

The current checkout is clean at `17eb3d51` (`renamed Lisno to Latha`). The earlier requirement-bidding implementation and its December 9 documents are absent from this checkout. Do not restore them implicitly or treat their previous test results as evidence for this correction.

- `frontend/src/features/procurement/ProcurementBasketScopePanel.tsx` labels `line.baseUnitRatePaise` as “Base amount”, but its row total uses `modePreview.adjustedCostPaise`; the header also uses `basket.adjustedCostPaise`. These do not explicitly represent an unadjusted bidding reference.
- `backend/src/domain/procurement-basket-projection.ts` computes `baseUnitRatePaise` from preview/standard-cost scope rates. This must be traced to the configured source rather than assumed wrong solely from the screenshot.
- `backend/src/domain/project-purchase-order-mode.ts` already distinguishes base, adjusted and selling totals and computes In-house base from its applicable calculations.
- `backend/src/services/procurement-basket-tender-support.service.ts` freezes `approvedQuoteAmountPaise` from the approved customer amount into BOQ lines. The public enquiry projection exposes this field. A distinct bidding-reference field is required; do not relabel or overwrite the approved customer amount.

The screenshot shows 1,500 sq-ft, ₹400 and ₹6,00,000 for “False Ceiling Painting in Royal Emulsion”. The actual saved Material/Labour configuration values have not been supplied or independently read, so this specification does not assert a replacement numeric rate.

## Behavior and scope

1. Resolve the Main Line by stable ID, using its latest saved draft revision when available, otherwise its saved active revision. Respect selected component IDs and UOM applicability. Missing or incompatible costs produce an explicit unavailable state, never another line's price or a stale/selling fallback.
2. Provide a backend-owned bidding reference separate from approved customer amounts and existing mode-preview calculations. Procurement displays the base per unit and extended reference total with clear labels. Its provenance identifies the saved source and, for In-house, the applicable Material/Labour bases.
3. Saving or switching a mode refreshes the reference and dependent queries. An unsaved mode selection must not silently change the authoritative invitation price. Configuration/source changes invalidate stale dispatch preparations.
4. Freeze the common bidding reference and its source identity when preparing the outgoing BOQ. All invited vendors receive the same reference for the same frozen line/scope. Public content shows the reference amount and unit/quantity, without private configuration identifiers or internal cost breakdowns.
5. Keep customer-approved amounts immutable and separately labelled. Existing sent invitations, submitted quotations and issued orders retain their historical values; absent reference snapshots remain explicitly historical, without invented backfills.
6. Backend validation, authenticated APIs, OpenAPI, web and native representations must agree. Existing permissions, vendor eligibility, mail preflight, concurrency protection and idempotency remain authoritative.

No new independent requirement architecture, component-level order issuance, Finance, Estimation, PMC or Project Manager workflow changes are included. No live migration, seed, deployment or real invitation is authorized. Preserve any worktree changes appearing after this specification.

## Data, compatibility and risks

Use additive optional reference/snapshot fields on existing DTOs and BOQ persistence where necessary. Legacy records must remain readable without fabricated references. Existing submitted artifacts must not be recalculated. Retain rollback-compatible readers; disable newly changed dispatch behavior if incompatible persisted references are detected. Do not change indexes unless subsequent evidence establishes a genuine requirement and it is separately planned.

Principal risks are mixing per-unit and extended money, double-counting components, exposing private In-house breakdowns publicly, allowing a project override to become the common Configuration reference, dispatching stale mode/configuration data, and conflating customer amounts with bidding amounts.

## Acceptance and verification

- An asymmetric fixture with Sub-vendor base ₹120, Labour ₹30 and Material ₹50 at quantity 1,500 yields Sub-vendor reference ₹120/unit and ₹1,80,000 total; In-house reference ₹80/unit and ₹1,20,000 total. Deliberately different selling/adjusted amounts do not affect either reference. These are test values, not the user's saved painting prices.
- Two invited vendors with unequal individual prices both see the same configured common reference; their quotations remain independent.
- Fractional quantities, selected components, missing Material/Labour costs, unavailable configuration, Custom Item saved bases and mismatched UOMs are tested.
- Mode save/switch, stale configuration, dispatch replay and historical invitation reads preserve source identity and frozen values.
- Web/native show consistent amounts; approved customer totals remain unchanged. Public responses contain no private cost breakdown or provenance.
- Use focused domain/projection, Mongo tender integration, API/authorization, web interaction and native contract tests, followed by appropriate typechecks/builds and responsive checks. Re-establish the baseline from this checkout rather than relying on earlier results.

## Open decisions and approval boundary

No further business decision is outstanding for the stated correction. Actual painting rates must be verified from saved configuration during investigation; do not invent them. This document is the specification stage only. Application edits, a task plan and implementation have not started for this correction.
