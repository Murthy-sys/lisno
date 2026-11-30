# Complete existing furniture collection during Client kickoff

## Goal and current behavior

The Client should be able to finish the existing furniture step from the kickoff panel without waiting for the Designer to request dimensions. The previous change moved the controls. In workflow version 3, the service still offers `furniture_choice` only after a Designer creates a `furniture_request`. The panel therefore shows “No furniture collection has been requested.” The furniture stage also has later scheduling dependencies, so requiring its stage completion timestamp at kickoff would risk a circular dependency.

## Client kickoff

- When Client kickoff is active, show “Do you have existing furniture?” inside the existing expansion panel. The linked Client can answer directly. Remove the Designer request action from this flow.
- **No** records the Client’s confirmation and satisfies the furniture requirement immediately.
- **Yes** lets the Client select the applicable rooms from the approved project scope and use the existing self-entry or Designer assistance flow. Self-entered dimensions count when confirmed by the Client. Assisted dimensions count after Client approval. Each applicable room must be resolved.
- Show one concise reason beside kickoff completion while furniture is outstanding. This requirement applies to **completing** kickoff. Requesting or scheduling the meeting keeps its existing rules.

## Data, compatibility and safeguards

Use the same furniture readiness rule for the panel, project status and server-side kickoff completion, including representative completion attempts. Evaluate the recorded Client decision and current room approvals at kickoff, independently of later key collection or site measurement. Keep the current execution-choice and document-review prerequisites.

Record the actual Client action against the furniture stage and approved room IDs. Preserve version checks, retries, audit history and actor permissions. Keep existing requests, responses, uploaded measurements and approvals usable. A project with a completed kickoff retains its history and can finish outstanding furniture work prospectively. No synthetic Designer request or historical backfill.

Scope is the request-based furniture workflow shown in the screenshot. Older workflows with a different room-scope process retain their existing completion rules. Keep the existing panel and input patterns.

## Acceptance

Verify a fresh kickoff with zero Designer requests, a pre-existing request, partial or returned dimensions, assisted approval, and an already completed kickoff. Check that a direct completion call is blocked while furniture is outstanding and succeeds once furniture and the other kickoff prerequisites are satisfied. Verify permission boundaries, stale submissions and duplicate retries. Test both Client and Designer views.

Assumption for approval: completing the furniture step means confirming no furniture or finishing the required dimensions, including Client approval of Designer-assisted entries.
