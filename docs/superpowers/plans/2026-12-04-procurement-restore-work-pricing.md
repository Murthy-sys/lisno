# Restore Procurement Work pricing for saved Material revisions

Implements the [approved specification](../specs/2026-12-04-procurement-restore-work-pricing-design.md).

1. **Resolver.** Remove the category-only rejection in `backend/src/services/project-purchase-order-mode.service.ts`. Keep the current revision selection, Work validation, digest, and activation checks. Capture the existing local diff before editing.
2. **Replica-set regression.** Replace the old category rejection expectation in `backend/tests/project-purchase-order-mode.replica-set.test.ts`. Cover an active Material revision with its valid digest, a newer Material draft with a different saved Work rate, and a draft without usable Work pricing where an older active rate exists. Exercise the existing Sub-vendor preview and save path and confirm the dispatch gate, revision lineage and approved estimate protection.
3. **Integrated verification.** Run the full purchase-order mode replica-set file and backend typecheck/build. Check the integrated diff for unchanged Configuration behavior and preserved BOQ and pricing safeguards. Finish with `git diff --check`.

In Mode A, the resolver and regression test owners can make their non-overlapping edits in parallel after agreeing on current-revision pricing. The primary thread integrates and verifies the result after review.
