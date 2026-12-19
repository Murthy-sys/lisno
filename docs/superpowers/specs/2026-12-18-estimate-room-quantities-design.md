# Sales estimate quantities and recommendations, slides 14–17

18 December 2026 · Specification for approval · feature/lisno_v1.1 · e4ac5d64

## Outcome and boundaries

Sales can measure each room once, review how every quantity was obtained, adjust exceptions, and carry accurate quantities and prices through save, reload, summary and quotation. Slide 14 introduces the journey. Slide 15 identifies friction, and slides 16 and 17 specify the measurement, layout and recommendation changes. The existing lead follow-up rules continue to apply.

Keep Configuration and Material Configuration untouched, including their tabs, routes, controls, permissions, APIs, stored definitions and records. Consume only existing estimator-facing data. No catalogue edits, new pricing rules, new role grants, approval changes, external sends, production writes, data backfill, Module 1 business decisions or PDF copy and layout changes from later slides. Preserve the existing availability rules for incomplete items. The sample room, quantities and item counts in the feedback are examples.

## Current evidence

- In Sales, open Leads & estimates, choose an editable lead and start or continue its estimate. EstimateSetupFields and RoomsMultiSelectDropdown expose length and width inside the selector. LeadEstimateWorkspace initializes default square footage and rounds the product on edit. The quotation setup service also copies dimensions. Room height and openings have no complete path through these screens.
- In configuredEstimate.ts a fresh eligible line prefers Signature, then Premium, then Functional. Ordinary quantity starts at one. The separate estimateEngine helper does not drive these lines. shared/estimation/estimateDimensions.ts requires item measurements for designated items and computes length times width. Height is recorded. A room measurement cannot silently bypass this rule.
- ConfiguredEstimateBuilder uses EstimateLineLayout with inline controls. estimator-dashboard.css prevents wrapping and allows horizontal scrolling above 767 px. PMC controls appear for included lines.
- LeadEstimateWorkspace.selectRecommendedLine and estimatorRecommendationSelection.ts retain source IDs without copying quantities. Required eligible items and baskets already auto-add. LeadEstimateRecommendations.test.tsx covers automatic lights and probable selections. Unavailable dependencies can leave generic review or refresh instructions.
- LeadEstimateWorkspace groups open requests, fetch state and some design checks under publicationBlocked. StaffEstimateCollaboration also displays a general reminder in post-estimation. A zero count can coexist with an instruction to resolve requests.

## User journey and acceptance criteria

### AC1. Room measurements

Keep room selection and make measurements accessible outside its dropdown in a compact selected-room section with labels for repeated rooms. Edit length, width and height in feet. Allow multiple door and window rows with type, count, width and height. Show live area, perimeter, deductions and net wall area with units and a calculation explanation. Distinguish catalogue estimates from measured values. Two rooms with identical names must retain separate values.

Assume rectangular rooms, full ceiling coverage and rectangular wall openings. Floor and ceiling area = length × width. Perimeter = 2 × (length + width). Deductions = sum of count × opening width × opening height. Net walls = perimeter × height minus deductions. Deductions apply to walls only. With 25 × 10 × 10 ft, two 3 × 7 ft doors and two 4 × 4 ft windows, show 250 sq ft floor and ceiling, 70 ft perimeter, 74 sq ft deductions and 626 sq ft net walls.

Require finite positive measurements when provided, positive integer counts and complete opening rows for calculations. Reject impossible dimensions and deductions that exhaust or exceed the gross area. Show errors at the offending field. Partial measurements may leave unrelated quantities usable. Clearing a field must invalidate affected automatic results. Never substitute a catalogue default for missing measurements in a verified calculation.

### AC2. Quantities and edits

For measured rooms, default eligible flooring and gypsum ceiling to floor area, full-wall painting to net walls, and confirmed full-perimeter work to perimeter. Show the source beside quantity, including Manual, Floor, Ceiling, Net walls, Perimeter and From item. Allow Sales to change a proposed basis or override editable quantities, with an explicit return to automatic calculation. Retain manual values on room edits, tier changes, save and reload. Editing a measurement refreshes dependent automatic lines, subtotals, tax and summary without changing unrelated rooms. Preserve manual quantities on existing drafts until the user chooses automatic calculation.

The current catalogue contract lacks a general surface classification. Use an estimator-only, unit-checked basis suggestion for unambiguous item descriptions and existing trusted metadata. Show and persist the selected basis by stable room and item identity. Never use a display name as a record key. For ambiguous or unsupported items offer a compatible basis picker and manual entry. Avoid assuming all square-foot items cover the entire floor. Respect mandatory item dimensions. Prefill only directly compatible measurements and require valid item inputs otherwise. Never synthesize wall dimensions to force a net quantity. Preserve existing rounding, UOM precision, approved pricing, low-quantity impacts, PMC amounts and GST. Calculate before rounding to the target scale. Invalid or unsupported quantities cannot silently become one or zero.

### AC3. Tier and PMC

Keep tier and pricing method visible on included items, with the current choice and any unavailability reason. For new lines honor an applicable explicit estimate choice, then a single eligible tier. When multiple tiers remain and none was chosen, ask for a choice before finalizing price. Offer a visible bulk choice for applicable items without overwriting explicit exceptions. Never silently price an unchosen tier as Signature. Keep saved selections, allowed pricing methods and current pricing restrictions. Show pending prices clearly and prevent incomplete quotes from being submitted.

### AC4. Responsive item rows

Use the existing estimate controls. Stack tier and pricing controls above quantity, rate and amount in constrained desktop panels. Allow additional wrapping on small screens. Keep item selection, units, amount, warnings and edit actions visible without sideways scrolling in each card. Verify long names, multiple tiers, mandatory dimensions and keyboard order at 1366 × 768, 1024 × 768, 768 × 1024 and 390 × 844. Use labeled fields, visible focus, accessible inline errors and announced calculation changes.

### AC5. Suggested and required items

Apply the same quantity rules to probable additions and automatic dependencies. A 250 sq ft ceiling suggests 250 sq ft of related ceiling painting. A change to 200 updates the automatic painting line. A manually entered painting quantity survives further edits. Count-based lights and panels must never inherit square feet. Use a compatible measured perimeter for full-perimeter cove where appropriate, otherwise request a length. Preserve supported independent counts and require confirmation where the count is unknown.

Restrict parent links to selected items in the same room and estimate. Handle multiple candidate sources by asking which to use or allowing an explicit manual quantity. Never double count or clone an independently selected item. Handle cycles, missing parents, edits, removal and re-addition without infinite updates or stale pricing. Preserve existing dependency removal protections. Review invalidated links before submission.

### AC6. Required-item recovery

Retain automatic inclusion of available mandatory dependencies, including their baskets. For each unresolved requirement show the room, source, required item, basket where known and specific reason. Offer Add or retry for eligible missing dependencies, a direct way to review a selectable tier or pricing method, and refresh for stale availability. If unavailable, explain the missing prerequisite and offer a way back to the source item. Never offer an ineffective Add button, create unavailable catalogue entries or bypass an existing submission restriction. Show blockers across rooms and clear each after successful resolution. Preserve Sales draft-saving rights.

### AC7. Accurate submission warnings

Show a request-resolution instruction only when a successful current response contains open requests. Include the count and a way to reach them. With zero open requests and current approval, show no such warning. Distinguish initial loading, refresh, failed verification with Retry, pending design approval and changed scope. Show the applicable reason in the workspace, collaboration notices and submission controls. A request fetch error cannot mean zero. Keep server checks and the existing workflow-specific design and submission gates intact.

## Contract, permissions and integrity

Extend the existing draft and setup contracts additively with optional room height, opening rows with stable IDs, line quantity basis, explicit manual override state and linked parent identity where applicable. Preserve room and line IDs, saved measurements, UOM, revision identifiers, recommendation origins and estimator-specific metadata across setup edits, draft serialization, fingerprints, persistence, reads and authorized revision flows. Do not let partial setup edits from another consumer erase fields it does not own. Use existing client/server estimate types, schema validation and storage paths. Document any payload changes in the existing API descriptions. No new endpoint or index is expected.

Use shared deterministic measurement arithmetic. Validate relationships, compatible units, precision, bounds and automatic quantities at the server boundary before pricing. Treat manual edits as explicit choices under existing edit rights. Reject stale or contradictory evidence with actionable errors. Retain version checks, retry safety and existing audit identity. Refresh affected estimate and summary queries after save. Keep integer paise and existing pricing services authoritative. Verify the same final quantities and amounts flow through the saved estimate and new quotation PDF.

Sales edits only authorized drafts. Designer and client setup paths retain existing scopes and edit restrictions. Other roles gain no editing powers. Historical, signed, approved, published and issued artifacts remain unchanged. Do not recalculate on read. Preserve old drafts without basis metadata as existing quantities. No migration. Roll out compatible readers before writers. For rollback preserve saved quantities and additive data, and prevent incompatible writers from stripping measurements. Use existing validation and conflict diagnostics without logging client details.

## Decisions and verification

Recommended approach is linked automatic quantities with explicit manual overrides. A one-time copy is simpler but becomes stale after measurement changes. Persisting the basis and source resolves that risk. Estimator-side suggestions with visible confirmation cover ambiguous items without changes to protected catalogue definitions. The proposed tier default avoids silent premium pricing while adding a choice for new multi-tier items. These defaults are assumptions for approval. No new financial or consent policy is required.

Acceptance includes the numerical example, decimal inputs, missing and impossible dimensions, two unequal projects and duplicate room labels, no cross-room inheritance, incompatible units, overrides and reversion, stale edits, disabled options, automatic missing-basket recovery and independent blocker combinations. Check permissions, old drafts, save/reload, setup round trips, immutable approvals and totals through a local quotation without sending it. Verify focused frontend and backend regressions, typechecks, normal builds, local release verification, protected file integrity and visible Codex browser testing with isolated dummy data. Report any unverified paths separately.

