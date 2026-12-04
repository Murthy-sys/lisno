# Designer completes space planning after Client design approval

## Current behavior

The Designer uploads and submits the space-planning design for Client review. The workflow currently assigns the separate `space_planning_complete` action to the Client and validates Client-authored completion evidence. This leaves stage completion with the Client even after the design has already been approved.

## Requested workflow

- The assigned Designer continues to upload and submit the plans for review. Once the Client approves the current design, the assigned Designer can complete **Designer Uploading Space planning with Tentative look and Feel** in the Designer workspace.
- Use the current approved design as completion evidence. Assume no second upload is required to complete the stage. Show the Designer’s completion action only when the approved source is current and existing stage prerequisites are met.
- The Client sees the stage status and retains the existing design review, agreement, receipt, and signoff actions. The Client’s design approval and the Designer’s stage completion remain two distinct recorded events.
- Preserve valid historical completions, current role and project authorization, timers, recorded approvals, and the separate Client-then-Designer signoff sequence. Reject duplicate or stale completion attempts according to existing command semantics. If the approved source changes, follow existing reconciliation rules.

## Acceptance

Verify that the Designer can still upload before Client approval, cannot complete the stage before approval, and can complete it once the current approval is recorded. Verify that the Client and an unrelated Designer cannot perform new stage completions, and that historical completions remain visible. Confirm the stage can be completed without a second approval or a second file upload.
