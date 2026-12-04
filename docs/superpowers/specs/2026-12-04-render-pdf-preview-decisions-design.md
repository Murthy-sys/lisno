# Client decisions in the render PDF preview

## Evidence and goal

Review render PDF currently navigates to the Client project's design review region. The Render PDF section uses the shared DocumentPdfAction to open a document viewer, while Approve and Request changes are rendered outside it. A Client opening the actual preview therefore has to leave it to act. This explains the missing controls inside the viewer. The live project's eligibility has not been verified.

## Scope

- Make Review render PDF land on the current render review with a clear preview action. Inside the preview, show Approve and Request changes alongside the original PDF for the current, reviewable round. Keep one pair of decision controls visible at a time.
- Use the existing versioned decision mutation and layout prerequisites. Keep controls unavailable until the PDF has loaded and the current round is verified. Show the reason and any applicable recovery action for pending layouts, missing original, stale review, or fetch failure.
- Keep requested-change notes and mutation feedback in context. Refresh the review after a decision and prevent duplicate submission. Preserve the shared viewer's existing behavior for other documents.
- No authorization, PDF source, or signoff rule changes are needed for this UI correction.

## Acceptance

Opening a valid pending render displays the original PDF and the whole-document action pair in the preview. Test approval, request changes, pending layouts, stale or failed loads, and read-only outcomes. Verify keyboard operation and that the PDF and controls fit narrow and wide screens. The user controls backend startup.
