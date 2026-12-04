# Final renders and Client design signoff

## Goal and evidence

Keep the Designer's render task open after preliminary design review until the Designer submits final renders. Record final Client design approval only through Client signoff.

The current configuration lists Renders as a phase, but the upload classification and submission layout requirements identify only 2D and 3D layouts. The space-planning projection accepts a valid generic design review round as completion evidence, and the signoff service treats an approved design review round as sufficient review evidence. This explains how a layout review can advance the displayed workflow without proof of render submission. The reported project was identified from the screenshot and user description. Its database records have not been inspected.

## Workflow and scope

1. Preserve layout review and individual drawing decisions as review history. After layout review, show the assigned Designer the pending **Create and submit renders** task in Design Approval, with an upload and submission path that works when the layout round is already approved.
2. Give final renders explicit identity in the existing upload and versioned review flow. A draft upload, a layout-only round, or a superseded submission cannot satisfy the render milestone. Successful Designer submission completes the render task for the submitted revision and changes the pending action to **Awaiting Client render review**.
3. Keep the existing review and revision controls available for the submitted renders. With current render review requirements satisfied, show **Awaiting Client signoff** and use the existing agreement and payment receipt requirements. Label drawing or round decisions as review progress. Show **Client design approval recorded** only after the linked Client signs off on the current render revision. Designer signoff and Procurement release follow the existing authorization and sequencing rules.
4. Preserve recorded approvals, agreements, receipts, signoffs, and releases. Projects with layout-only approval that are still awaiting Client signoff must return to the Designer render task through normal workflow actions. Keep completed historical releases readable. A superseding render or estimate revision must follow existing reconciliation rules and require current evidence.

## Contract and risks

Use stable project, estimate, review round, revision, and actor IDs. Final render submission and its task transition must use the same committed review evidence. Layout history stays immutable when final renders are prepared. Support both execution choices and preserve existing selection prerequisites. Keep retries idempotent and retain publication delivery behavior. No live data rewrite is assumed.

## Acceptance

- An already approved layout with pending renders still allows the assigned Designer to upload and submit renders, and Client signoff is unavailable.
- Unsaved drafts, failed submissions, unauthorized actors, and stale or layout-only rounds cannot advance the current render milestone.
- After render submission, the Client can review the current renders. Change requests preserve the revision workflow and keep signoff gated.
- After review and the existing signoff prerequisites, Client signoff records the final approval. Designer signoff remains downstream.
- Verify the affected backend projections and mutations, historical compatibility, and the Designer and Client screens. The user controls application backend startup.
