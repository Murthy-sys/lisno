# Selected-role approvals for non-PMC vendor awards

Date: 2026-12-14
Status: Approved on 2026-12-14; implemented locally in Mode A
Classification: High-risk approval authority and revision lineage change

## Goal

For non-PMC bidding awards, require approval only from the ordinary reviewer roles selected when submitting the award. PM and Designer are optional. Preserve the existing PMC workflow.

## Current behavior and evidence

- `backend/src/domain/procurement-basket-tender.ts`, `requiredProcurementBasketApprovalSlots`, automatically requires Procurement below or at ₹50,000 and PM, Designer, Procurement and Finance above that amount.
- `backend/src/services/procurement-basket-award.service.ts`, `calculateProposal`, builds award `requiredSlots` from that amount rule independently of milestone reviewer selections. Approver resolution includes both sets. Submission stores the resulting requirements in a proposal revision; decisions and readiness use that revision's requirements.
- The reported Painting award is pending with Procurement and Finance approvals recorded, while PM and Designer remain required despite being deselected on payment rows.
- The earlier flexible-payment-row specification explicitly preserved this separate award rule. This specification supersedes that restriction for non-PMC awards.

## Requirements and proposed behavior

1. For a new or revised non-PMC internal award, derive ordinary award approval slots from the unique union of the five payment rows' selected reviewer roles. Use deterministic ordering and the existing role identifiers.
2. A role selected on any row must approve the award once. Roles selected on no rows must not be required, assigned approval tasks, or block submission because a corresponding project assignment is missing.
3. Keep at least one selected reviewer on every payment row. Continue defaulting Procurement and Finance above ₹50,000 gross and Procurement at or below it. These are editable defaults, never backend-imposed approval requirements.
4. Preview, saved proposal, submission, approval queues, readiness and issue must use the same frozen selected-role requirements. Editing selections creates a successor revision through existing versioned operations, with fresh approval requirements.
5. Show selected required roles and outstanding approvals clearly in the award dialog, including when no action can currently be taken. Do not present unselected PM/Designer as required.
6. Preserve operation-specific actor authorization, assigned identities for selected PM/Designer, Super Admin Finance authority, actor separation, audit, CAS checks and idempotency. Selecting a role does not grant its authority to the submitter.
7. Keep the separate existing budget-exception approval when an award exceeds its approved budget. It is an exceptional financial control, not an automatically selected ordinary reviewer. Display it explicitly when applicable. Client/design release checks and induction remain unchanged.

## Existing awards and compatibility

- Do not rewrite immutable submitted revisions or delete recorded approvals.
- For the reported pending award and similar unissued awards, provide a clear existing revision/resubmission path that recalculates requirements from saved selections. Explain that approvals on the old revision remain historical and the selected roles must approve the new revision again.
- Prefer the existing revision/update operation over adding a migration or silently recalculating requirements on reads. Verify this path is available even when the displayed selections have not changed but the saved approval requirements differ.
- Do not carry old decisions automatically into a new revision. Stale decisions and stale issue attempts must fail safely.
- Legacy proposals without stored reviewer selections retain their historical requirements until explicitly revised with a complete selected schedule. No silent fallback to amount-based requirements for newly submitted non-PMC proposals.
- Issued awards, existing payment requests, payments and vendor acknowledgements remain unchanged.

## Data, API and UX impacts

Reuse milestone `reviewerSlots` and proposal `requiredSlots`; no schema migration is expected. Calculate requirements on the backend, retain immutable snapshots, and align web and mobile consumers with the returned requirements. Invalidate affected previews, awards, comparisons and approval queues after revision, submission and decisions. Show errors and pending roles accessibly without hiding stale or unavailable data.

## Scope and non-goals

Scope: non-PMC award requirement derivation, selected-role assignment checks, submission/decision/issue consistency, existing pending-award revision UX, web/mobile parity and regression verification.

Non-goals: PMC or mixed/Client approval behavior; payment amounts, GST, percentages or cash controls; changing identity or actor separation rules; removing budget-exception authority; automatic issuance; live data updates, deployment, migrations, commits or external communication.

## Risks and mitigations

- Removing a required role from a live snapshot could invalidate recorded approvals: use an explicit successor revision and retain history.
- UI-only changes leave backend blockers: verify direct API submission, queue authorization and issue readiness against the same frozen requirements.
- Missing assignments for unselected roles could still block: test projects without PM/Designer assignments when only Procurement/Finance are selected.
- Roles edited during approval can cause stale approvals: retain version and revision checks and transactional behavior.
- Shared helpers may affect PMC: trace callers and add explicit PMC regression coverage.

## Acceptance criteria and verification

1. A non-PMC order above ₹50,000 with Procurement and Finance selected on all rows requires only those ordinary approvals. Completing them produces approval readiness without PM/Designer.
2. Only PM, only Designer, only Procurement, only Finance, and mixed selections derive exactly their unique selected roles. A role selected on one row is required once. Empty rows and unsupported roles are rejected.
3. Threshold tests below, at and above ₹50,000 verify defaults only; the saved selection determines required ordinary roles at every amount.
4. Unselected roles neither receive approval tasks nor block missing-assignment checks; unauthorized or unselected-slot decisions are rejected. Selected identities remain enforced with asymmetric actors/projects.
5. A pending legacy four-role award with Proc/Fin selections can be explicitly revised and resubmitted using the UI; old decisions remain historical and do not authorize the new revision. Concurrency and retry tests preserve one current revision.
6. Budget-exception gates, release checks, issued artifacts and PMC routes retain existing behavior.
7. Run focused backend domain and replica-set award tests, rendered web/mobile selection and pending-state tests, affected typechecks/builds and `git diff --check`. Report unrelated baseline failures separately. No real approvals, issuance or payments are executed as verification.

## Assumptions and open decisions

The existing payment-row controls are the selection source; no second independent role selector is introduced. Historical approvals remain revision-bound. No unresolved product decision is required for specification review.

## Approval boundary

The user approved this specification and its task plan, then selected Mode A. Local implementation and verification are authorized. No saved business records were changed; deployment, migration, live approvals, issuance and payment actions were not performed.
