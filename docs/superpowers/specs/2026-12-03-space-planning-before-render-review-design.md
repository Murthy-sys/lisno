# Designer space planning before Client render review

## Goal and current behavior

The Designer completes **Designer Uploading Space planning with Tentative look and Feel** before the Client is asked to review the renders. The current workflow ties completion to `readyForCompletion`, which requires all current images and the design review round to be approved. The workflow service also uses that approval-backed evidence to recognize stored completions. Client signoff is a separate action on the approved design in the design signoff service.

## Required sequence

1. In Design Approval, the assigned Designer prepares the renders using the existing upload and review preparation flow. Once the current renders meet the existing submission requirements, the Designer completes the space-planning stage and submits them for Client review. Use the existing submission as the completion point so the Designer completes the stage before the Client is presented with approval actions.
2. After successful submission, show **Awaiting Client render approval**. A draft or failed submission does not advance the stage. Track changes requested through the existing revision flow, with Client approval tied to the current submitted revision.
3. After the current renders are approved, show **Awaiting Client signoff** and use the existing signoff prerequisites and actions. Designer signoff follows Client signoff.

## Scope and compatibility

Use the assigned Designer and the current submitted render revision as completion evidence. Keep that evidence separate from Client decisions, preserving existing project authorization, version checks, immutable history, and delivery retry behavior. Treat prior valid stage completions as historical records and keep in-flight review decisions usable. Where a revised render set is required, the successful resubmission establishes the current review target. Existing layout prerequisites, agreement, payment receipt, and execution-release rules stay in force. No new upload or production data change is required.

The main risk is advancing the display before a successful submission or permitting signoff against stale renders. Derive both states from backend evidence, with the UI reflecting the current pending task.

## Acceptance

- The assigned Designer can submit valid renders and complete space planning before Client approval. Drafts, stale revisions, unauthorized actors, and failed submissions cannot advance it.
- A successful submission presents the current renders for Client review. Requesting changes leaves signoff unavailable until the revised renders are approved.
- Client render approval unlocks the existing Client signoff flow. An earlier approval cannot authorize signoff on a newer revision.
- Historical approvals and completions remain visible. Submission retries avoid duplicate completion events.
- Verify the workflow in focused frontend and backend tests, including transactional persistence. Keep application backend startup under the user's control.
