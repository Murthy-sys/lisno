# Final renders and Client design signoff

Approved specification is in [Final renders and Client design signoff](../specs/2026-12-03-final-renders-and-client-signoff-design.md).

## Tasks

1. **Backend render upload and publication.** Trace the estimate freeze, upload classification, and review-round write path. Extend the existing contracts and publication flow to identify final renders and let the assigned Designer prepare and submit them after layout review. Preserve the layout round as immutable review history. Bind the current submission to the estimate, review round, render revisions, and actor. Preserve existing selection prerequisites, authorization, transaction boundaries, and retry behavior.
2. **Backend status and signoff.** Derive the Designer render task, Client render review, and Client signoff states from current evidence. Require the current render round to have satisfied review requirements before enabling the existing agreement, receipt, and signoff flow. Use current Client signoff as the final approval signal. Preserve historical signoffs and releases, and let eligible layout-only projects prepare renders without a data migration. Review OpenAPI and authorization inventory for any contract changes.
3. **Frontend Designer and Client workflow.** In Design Approval, expose render upload and submission to the assigned Designer, including after layout review. Show the current pending action on both screens. Identify drawing decisions as review progress and show final Client approval after signoff. Reuse existing upload, review, and signoff controls. Keep the UI and query refresh behavior consistent across the Designer workspace and Client project views.
4. **Integrated verification.** Run regression coverage for layout-only approval, draft render uploads, successful render submission, rejected or superseded revisions, Client review, and final signoff. Exercise unauthorized users, retries, and historical releases. Use an isolated Mongo replica set for transactional checks. Run focused rendered frontend checks, typechecks, builds, and git diff --check. The user controls application backend startup.

## Ownership and dependencies

The backend owner handles state, persistence, and API contracts. The frontend owner can work in parallel after the shared render and status contract is agreed. The primary agent reconciles shared behavior and verifies the integrated result before handoff.
