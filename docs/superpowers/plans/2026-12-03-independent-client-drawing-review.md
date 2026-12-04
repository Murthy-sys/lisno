# Independent Client drawing review

[Approved specification](../specs/2026-12-03-independent-client-drawing-review-design.md)

1. Trace the per-drawing review and annotation guards, transaction status updates and published review lineage. Capture the initial worktree and target diffs.
2. Update the backend drawing review guard to allow an individually submitted drawing while its plan has changes requested. Verify the transaction can still advance safely and siblings keep their current states. Preserve existing authorization, revision checks, frozen state, idempotency and whole-plan readiness conditions.
3. Add regression coverage for mixed decisions in both orders, further change requests and corrected drawings. Verify frozen and unauthorized cases. Backend guard changes and independent regression fixture work can proceed in parallel.
4. Run focused backend tests including replica-set coverage for the transaction, Client drawing UI tests, backend typecheck/build and git diff --check. Leave the application backend under the user's control.
