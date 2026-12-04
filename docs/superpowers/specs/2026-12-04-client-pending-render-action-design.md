# Client access to pending render approval

## Evidence and goal

The Client project shows Awaiting Client render review and a pending generic attachment card. The render decision lives separately in the project review region, gated by a matching estimate, quotation state, and a current render descriptor. The Review renders link opens that region, but its refresh invalidates drawing and plan queries only. Open Client Task expands attachments. The screenshot does not establish whether the current v3 descriptor is stale, missing, or requires resend.

## Required behavior

- Resolve the current linked render review for the Client project when the pending task is opened. Refresh the render descriptor together with the estimate and drawing queries. Keep the review bound to the current project and submitted round.
- Place the document preview and whole-PDF Approve and Request changes actions at the Review renders destination when the current submission is pending and reviewable. Ensure the pending render task links to that destination.
- If a prerequisite, stale source, unavailable original, or lookup error prevents a decision, show the specific available status or recovery action at that destination. The pending attachment card alone must not leave the Client without an explanation.
- Preserve layout review, signoff prerequisites, authorization and version checks. No new approval is inferred from attachment visibility or workflow labels.

## Acceptance

Test navigation from a pending version 3 render card, a cached missing or stale render descriptor refreshed on entry, and pending, resend-required, and inaccessible states. Confirm current review shows one document-level decision pair and non-reviewable states explain the blocker. Keep backend startup under user control. Verify the exact reported record only if its live data is available.
