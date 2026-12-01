# Allow Material activation without pack prices

[Approved specification](../specs/2026-12-01-material-activation-optional-price-design.md)

1. Make pack price optional in Material completeness. Preserve validation for supplied prices and every other existing blocker.
2. Trace revision and list reads that expose stored completeness. Refresh Material readiness from the saved rows on read where needed so existing drafts can activate without rewriting records. Preserve hybrid Work guards and authorization.
3. Verify activation of an otherwise complete price-free Material draft, stale saved readiness on read, other missing fields, invalid supplied price, and hybrid safeguards. Run focused backend and Configuration tests, typechecks, and `git diff --check`.

Backend implementation owns completeness, projections, and backend regressions. In parallel mode frontend contract verification may run independently. Review and final verification follow implementation. No deployment or data migration is in scope.
