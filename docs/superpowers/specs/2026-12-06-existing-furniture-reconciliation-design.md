# Reconcile existing furniture before design submission

## Goal

Let the Client review and confirm their existing furniture against the current approved estimate from **Existing furniture**, including before the first design submission. Show the assigned Designer whether that step is still pending.

## Current behavior

- An approved estimate item edit can advance the design-scope revision. Design submission checks which revision the furniture confirmation covers.
- The existing v3 submission check can reuse a verified confirmation of no existing furniture when the estimate and room fingerprints still match. A local project reporting existing furniture reproduced the 409 after the design-scope revision advanced from 3 to 4, even though the room fingerprint still matched.
- The Designer page exposes **Reconcile design scope** when an already approved design has a stale scope. That action can reopen design review and withdraw a pending design round. It does not offer a recovery action in the Existing furniture section for the first design submission.

## Required behavior

1. When the backend detects a stale furniture confirmation that blocks submission against the current Client-approved estimate, show **Review existing furniture** in the Client's Existing furniture section. Show which rooms changed or indicate that the saved rooms still match. Give the Designer a status for the same blocking condition.
2. When the same estimate and room fingerprints match and the saved Client response and applicable measurements can be verified, let the Client confirm that their saved furniture details still apply. Carry verified evidence forward and record the new Client confirmation with its actor, time, and approved scope. Preserve the original response and measurement history and leave any independent pending measurement approvals visible.
3. When rooms, geometry or furniture details need correction, let the Client update their furniture choice and confirm affected furniture details through the Existing furniture section. Preserve unaffected verified records. Where the Client has chosen Designer assistance, keep the existing measurement-entry and Client confirmation flow.
4. Refresh the Existing furniture section and submission status after Client action. While the review is pending, show **Awaiting Client furniture confirmation** to the Designer. The Designer can submit once the Client has completed the furniture step and the other prerequisites are satisfied.

## Boundaries

- Keep the current estimate approval rules and existing design review workflow. Only the linked Client can confirm the furniture scope. This action must not withdraw an unrelated review round, change estimate amounts, or overwrite historical Client approvals.
- Resolve scope using stable project, estimate and room IDs, the current approved revision, and verified furniture history. Revalidate the expected scope and workflow versions in the write transaction. Repeated submissions should not duplicate audit or request records.
- Missing or conflicting approval sources cannot be carried forward. Existing scope checks continue to apply when the evidence cannot be verified. Show the reason and the applicable Client update path when recovery is available.
- Use the existing workflow storage and approval mechanisms. No backfill or production data update is in scope.

## Acceptance criteria

- On a first design submission, an approved item edit that changes the revision while leaving the rooms and verified furniture evidence intact can be resolved by the Client in Existing furniture. The Designer then sees that the furniture step is complete and can submit if the other prerequisites are satisfied.
- A changed room or furniture measurement needs fresh evidence where applicable. The affected Client approvals are enforced and the unaffected records and original history are preserved.
- The existing verified no-furniture match still allows submission. An unapproved estimate revision, a Designer or unrelated Client, a stale request, or a conflicting source cannot record a furniture reconfirmation.
- The Existing furniture panel and the submission gate agree. Regression coverage exercises both the matching and changed cases, role permissions, Client approval, and the first design submission.
