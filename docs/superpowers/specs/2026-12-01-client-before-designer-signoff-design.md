# Client signoff before Designer signoff

The current Designer signoff service accepts signoff for an eligible approved design and uses the recorded Designer signoff for procurement release. Add an explicit Client signoff between design approval and Designer signoff.

After approving the current design, the linked Client sees a Sign off on design action in Client Design Flow. Approval and signoff are distinct recorded actions. Show the approved design version and scope before confirmation. Record the project, approval source and revision, Client actor and server timestamp. Preserve historical signoffs and make retries idempotent. Only the linked Client may record the signoff.

The Designer view shows Awaiting Client signoff until the current approved design has a matching Client signoff. Enforce this prerequisite server-side. Reuse the existing Designer signoff and procurement release rules after Client signoff. A revised design requiring approval also requires fresh Client and Designer signoffs. Historical signoffs remain readable.

Designs already approved and awaiting Designer signoff should show the Client action immediately. Honor a valid Designer signoff already recorded before rollout for its existing approved scope. Apply the new sequence to any subsequent revision requiring signoff. Verify stale submissions, concurrent retries and review changes, cross-project and role authorization, and a project already awaiting Designer signoff.

Client design signoff records confirmation of the approved designs. Commercial agreement acceptance and payment submission are separate pending work, with their previously specified availability after Client design approval.
