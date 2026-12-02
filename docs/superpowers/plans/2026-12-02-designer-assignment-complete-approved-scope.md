# Show all approved items in Designer assignment requests

[Approved specification](../specs/2026-12-02-designer-assignment-complete-approved-scope-design.md)

1. Remove the Temporary-item exclusion from the existing approved scope projection and retain the existing inclusion, visibility and recipient checks.
2. Recover scope on read for invitations with partial saved previews through verified approved-source lineage. Preserve the stored workdays and fall back to saved safe scope if the original source cannot be verified. Cover both new invitations and existing previews.
3. Update the disclosure count and accessible list label to say approved items. Preserve expansion, scrolling after five rows, and the existing actions. Frontend and backend edits can run in parallel using the same response contract.
4. Verify mixed approved rows, draft isolation, exclusions, existing requests and the displayed count. Run focused replica-set and frontend tests, typechecks and `git diff --check`. No data migration or deployment is in scope.
