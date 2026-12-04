# Space planning before Client render review

Approved specification: [Designer space planning before Client render review](../specs/2026-12-03-space-planning-before-render-review-design.md).

## Tasks and ownership

1. **Backend workflow and review submission.** Trace the current render publication transaction and its retry behavior. Record Designer space-planning completion at successful submission, tied to the assigned Designer, estimate, design version, and immutable review round. Keep the stage transition and review publication consistent under retries and concurrent requests. Preserve existing submission validation, authorization, delivery behavior, and historical completion records. Cover first submit, no advancement on failure, retry, stale or unauthorized submission, and revised render submission.
2. **Backend workflow and signoff projections.** Derive the pending Client task from the current review round. Verify that changes requested or incomplete render decisions leave signoff unavailable and approval of the current round exposes Client signoff. Preserve the Client-then-Designer signoff sequence and existing agreement, receipt, and release checks. The backend owner handles shared API/OpenAPI effects with the primary agent.
3. **Designer and Client UI.** Use the existing Designer render submission controls to complete space planning. Reflect the backend's current state as Awaiting Client render approval or Awaiting Client signoff in the relevant views. Remove any obsolete post-approval completion prompt. Keep existing render review and signoff controls. The frontend owner can proceed in parallel with backend implementation once the state contract and fixtures are agreed.
4. **Integration and verification.** The primary agent reconciles the shared contract. Review the integrated diff for authorization, stale revision handling, historical compatibility, and signoff order. Run focused backend and replica-set tests, focused rendered frontend tests for submission and pending states, both typechecks and builds, and git diff --check. Use an isolated test database for transactional checks. The user controls application backend startup.

## Acceptance trace

- Successful, authorized Designer submission completes space planning before the Client reviews the renders. Drafts and failed submissions do not advance it.
- The Client reviews the current submitted renders. A change request or superseding revision cannot unlock signoff.
- Current render approval exposes Client signoff, followed by Designer signoff through the existing workflow.
- Retries do not duplicate completion, and historical decisions and completions remain readable.
