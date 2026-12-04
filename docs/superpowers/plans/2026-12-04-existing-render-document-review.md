# Whole-document review for existing renders

Approved specification in [Whole-document review for existing renders](../specs/2026-12-04-existing-render-document-review-design.md).

## Tasks and ownership

1. **Backend evidence and original PDF access.** Trace legacy review-round attachments and revision IDs to their classified source uploads. Extend the current render descriptor to distinguish a verified original PDF from a render requiring resend and a layout-only review. Use stable IDs and trusted immutable evidence to bind the exact original bytes to the current round. Keep access scoped to the linked Client and authorized project participants. Return a resend state when evidence is missing, ambiguous, or fails verification.
2. **Backend decisions and Designer recovery.** Reuse the versioned document decision path for eligible legacy renders. Reject sheet-level render decisions and retain historical records. For mixed rounds, keep layout decisions independent and advance signoff only when current document and layout requirements are met. Provide a version-checked recovery action for the assigned Designer to resend when the original cannot be verified. Keep decisions and recovery auditable and safe to retry. Update contracts and route inventory as needed.
3. **Frontend render and layout review.** Show one responsive original PDF viewer, download, and whole-document decision in Client Design Flow. Filter render pages out of the drawing viewer and preserve applicable layout controls. Show the resend state and Designer recovery control when the backend requires it. Reuse current viewer, upload, and feedback components. Start this slice in parallel once the response and recovery contract is settled.
4. **Integrated verification.** Test an already-sent multi-page render, mixed review, missing original, stale round, denied sheet decision, Designer resend, and Client signoff gating. Verify original byte identity and authorization in isolated Mongo tests. Check responsive controls at narrow and wide widths, run focused tests, typechecks, builds, and git diff --check. Application backend startup stays under the user's control.

## Acceptance trace

- A verifiable older render opens as one original PDF with one approval and change request pair.
- Render sheets expose no individual decisions, while 2D and 3D layout decisions remain usable.
- A missing original gives the Designer a recovery path and keeps pending approval unavailable until a valid PDF is sent.
- Prior decisions stay readable, and current signoff depends on the correct versioned evidence.
