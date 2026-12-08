# Designer submission after a revised quotation

## Goal

Allow an assigned Designer to submit designs after the Client approves a revised quotation when the saved Client confirmation of no existing furniture still applies to the same project and room geometry.

## Current behavior

- Approval of an **Edit existing item** request can advance the design-scope revision when the item quantity, tier, specification or another design input changes. Submission currently compares that revision with the one stored on the furniture confirmation. An estimate item edit can therefore block submission even when the room geometry did not change.
- The linked local project has a current Client quotation approval and completed kickoff, key collection, site measurement and existing furniture checks. The submission service allows draft uploads. It rejects submission because the furniture confirmation is bound to design scope revision 1 and the approved quotation is now on design scope revision 4.
- The original and current room IDs match. The current room geometry also matches the saved furniture and site-measurement fingerprints. The workflow still verifies the Client’s original no-furniture response.
- The Designer workspace’s **Reconcile design scope** action appears when a previously approved design needs reconciliation. This project is preparing its first design submission, so that action is unavailable.

## Requirements

1. Use the existing workflow v3 room geometry comparison to determine whether a valid Client confirmation of no existing furniture still applies after an approved quotation revision. Require the same stable estimate ID, a newer current approved revision, and exact coverage of current room IDs and their stored geometry fingerprints. Treat missing, duplicate, or conflicting sources as requiring reconciliation.
2. Use that applicability decision wherever the stale furniture confirmation would otherwise block this Designer submission flow. Keep the Designer workflow's displayed status consistent with API enforcement. Preserve the original response, actor, timestamp, and scope binding in workflow history.
3. Keep the reconciliation block when geometry or the room set changes, when the Client reported existing furniture, or when verification of the Client response fails. Make the blocking reason identify the furniture confirmation and the revised scope.
4. Keep draft uploads, quotation and design approval rules, initial payment timing, and the existing reconciliation action for previously approved designs in their current workflows.

## Data and API impact

Derive applicability on the backend from the current approved estimate, persisted room fingerprints and existing Client response evidence. Use the existing workflow response and submission endpoints, and evaluate against the current source under the submission transaction’s version checks. No schema change or backfill is needed. A verified match takes effect for existing records when their workflow is loaded or submission is attempted. Applying the rule to incomplete evidence would risk accepting stale approval, so incomplete evidence retains the current block.

## Acceptance criteria

- A workflow v3 project with no previous design review can submit a valid design for Client review after a normal **Edit existing item → internal approval → Client approval** sequence when the Client previously confirmed no existing furniture and the room IDs and geometry still match. The previously traced local project had matching room geometry and furniture confirmation evidence.
- Adding, removing, or changing room geometry keeps submission blocked. Legacy records with missing fingerprints, invalid Client response evidence, different estimate IDs, or an unresolved current quotation also stay blocked.
- A Client confirmation of existing furniture continues through the existing dimension and reconciliation checks. A current matching confirmation behaves as before.
- The Designer sees the relevant next step in the workspace. The submission transaction still enforces approval and authorization, and the original approval records remain intact.

There are no open product decisions for this scope.
