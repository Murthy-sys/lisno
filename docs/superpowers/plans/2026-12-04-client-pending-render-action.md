# Client access to pending render approval

Approved specification in [Client access to pending render approval](../specs/2026-12-04-client-pending-render-action-design.md).

1. Trace the pending render task through ProjectClientActions, ClientProject, and ClientEstimateDesignReview. Verify estimate and round identifiers, query keys, and conditions controlling the render descriptor and document actions.
2. Connect pending render navigation to the project review region. Refresh the render descriptor with the estimate and design data there. Render the document-level controls for the current reviewable version and a specific message or existing recovery action when the review is blocked. Preserve current query scoping, authorization, layout review and signoff gates.
3. Add focused rendered regression coverage for v3 navigation, cached absent or stale data, and reviewable, resend-required and lookup failure states. Run frontend typecheck, build and git diff --check. Verify any backend contract changes with focused tests. Keep application backend startup under the user's control.

The frontend owner handles navigation and query changes. A separate read-only trace of backend response states can run in parallel. The primary agent resolves contract questions and integrates and verifies the fix.
