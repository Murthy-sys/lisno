# Temporary checkbox-only Client signoff

Approved specification in [Temporary checkbox-only Client signoff](../specs/2026-12-04-temporary-checkbox-client-signoff-design.md).

1. **Backend.** Update the existing Client signoff transaction to record confirmed signoff without requiring agreement acceptance or a receipt. Preserve current render, identity, version and digest checks, idempotency, and audit. Leave prior evidence links intact and check downstream Designer signoff, agreement history, and payment consumers.
2. **Frontend.** Replace the pending agreement and receipt controls in Client design signoff with a checkbox and the existing submit button. Enable submission after confirmation and retain error and stale-version feedback. Keep existing signed agreement history and separate payment views. Frontend and backend can proceed in parallel using the existing signoff request contract.
3. **Verification.** Test an eligible Client signing without agreement or receipt evidence, unchecked and stale requests, unauthorized users, retries, and historical evidence access. Run focused frontend and Mongo transaction tests, both typechecks and builds, and git diff --check. The user controls backend startup.
