# Whole-document review for existing renders

## Goal and evidence

Render review uses a single original PDF and a single document decision, including renders already sent through the extracted drawing workflow. The current Client screen uses the document viewer only when the API returns an original-render descriptor. Its fallback sends older extracted render rounds into the 2D/3D drawing viewer, which accounts for the separate page approvals and the page-strip overflow in the screenshots. The affected project's stored file has not been inspected.

## Requirements

- Identify a render round from persisted review evidence and classified source uploads using stable IDs. Never infer classification from a title, appearance, or filename.
- For a current submitted render whose exact original PDF can be established and retrieved, show one responsive PDF viewer with a download action and one pair of actions, **Approve** and **Request changes**, for the entire document. The document preview uses the original bytes and has no extracted sheet navigation or controls. Where a round contains both layouts and renders, keep layout drawing review separate and preserve its own decisions.
- If the original render source is missing, ambiguous, or cannot be verified, show that the Designer needs to resend the original PDF. Keep the Client's render approval unavailable until the replacement is sent, and provide a safe Designer recovery path. Never show a generated drawing PDF as the original.
- Reject sheet-level decisions for render sheets on the server as well as in the UI. Preserve previously recorded sheet decisions as history. An explicit current document decision is required to advance pending render review, without synthesizing approval from sheet decisions. Existing signed-off records remain readable.
- Preserve current Client/Designer access, round and version fencing, retry behavior, and signoff requirements. Prefer read-time compatibility with no bulk migration.

## Acceptance

An already-sent, multi-page render with a verifiable original opens at phone and desktop widths with readable controls and exactly one document decision. Mixed 2D/3D layouts retain their own review controls. Missing evidence shows a resend state. Stale rounds and render sheet mutation requests are rejected. Verify the reported UI path with a representative older round and test original PDF integrity and signoff gating. The user controls application backend startup.
