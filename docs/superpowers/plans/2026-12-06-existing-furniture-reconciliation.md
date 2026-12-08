# Client review of existing furniture after an estimate edit

[Approved specification](../specs/2026-12-06-existing-furniture-reconciliation-design.md)

## 1. Determine when Client review is required

**Backend ownership.** In the design workflow service and project projection, derive the review state from the current approved estimate, saved room fingerprints and verified Client furniture evidence. Use the same decision for the project view and first design submission. Preserve the verified no-furniture match. Expose affected rooms, the review state, and the linked Client’s action through the existing project workflow contract. Report a source issue when the current approval cannot be resolved.

**Verify** identical scope, changed or removed rooms, newly added rooms, unverifiable evidence, and pending or ambiguous estimate approval in the submission and projection tests.

## 2. Record the Client’s confirmation

**Backend ownership.** Extend the existing versioned design workflow action. Recheck linked Client authorization, project scope, the approved estimate and expected workflow version in the write transaction. Use existing idempotency and audit mechanisms. For unchanged details, record a new Client review event tied to the original response and the new approved scope. Retain original measurement evidence and its response references. For corrections, require renewed confirmation or measurements for affected rooms and preserve unaffected verified records. Keep the existing rules for Client-entered and Designer-assisted measurements, independent pending reviews, design review state, and approved estimate amounts.

**Verify** unchanged scope, partial room changes, direct and assisted measurements, permission denial for Designer and unrelated Client, stale versions, retries, audit attribution, and original evidence retention. Use a replica-set test for **Edit existing item → internal approval → Client estimate approval → Client furniture review → first design submission**.

## 3. Update the Existing furniture section

**Frontend ownership.** Extend the existing ExistingFurnitureWorkflow component and project workflow API types. Show **Review existing furniture** to the Client with affected rooms or saved details. Let the Client confirm or correct details in the same section. Show **Awaiting Client furniture confirmation** to the Designer while the step is pending. Keep the existing assisted measurement flow. Refresh workflow and design task queries after confirmation. Handle stale submissions with a refresh and a clear message.

**Verify** rendered Client review and correction, measurement visibility, keyboard interaction, stale responses, and the Designer status before and after confirmation.

## 4. Integrate and verify

Settle the shared contract before implementation. Backend mutation and frontend implementation can then proceed in parallel with separate file ownership. Run the focused workflow, project projection, and Client and Designer component suites, the replica-set regression, both workspace typechecks and builds, and git diff --check. Review approval lineage, authorization and version checks before final verification. Use test data for write verification.
