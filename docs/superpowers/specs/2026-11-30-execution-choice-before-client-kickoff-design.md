# Choose the execution sequence before Client kickoff

## Current behavior

The execution choice projection waits for key handover, key receipt and key collection completion. The save handler checks that projection, and the Client screen repeats the key collection prerequisite. Client kickoff request, scheduling and completion currently use separate eligibility checks.

## Proposed workflow

Once the initial estimate is approved, the linked Client can review the existing execution sequences, select one and confirm the permanent choice. Show the choice ahead of Client kickoff actions. Until it is saved, show “Choose an execution option before Client kickoff” to the Client and “Awaiting the Client’s execution choice” to the Designer. The proposed interpretation of “before kickoff” includes requesting, scheduling and completing it.

After a successful save, refresh workflow actions and apply the existing kickoff prerequisites, including document review where required. Internal kickoff can proceed independently. This changes when the Client chooses the sequence; each option keeps its existing phases.

## Backend and compatibility

Use the same authoritative eligibility rule for the execution-choice read and write. Enforce the saved choice for each new Client kickoff transition on the server, including representative action paths. Update the frontend status contract, API documentation and copy to reflect the earlier choice. Preserve linked-Client authorization, irreversible confirmation, version checks, retry semantics and the immutable decision and audit history. Retain the existing stage reference for stored decisions without treating it as evidence of key handover.

For an existing project with a saved choice, use that choice. For a requested or scheduled kickoff without a choice, keep the appointment and require the choice before its next kickoff action. For completed kickoff, preserve completion and allow a missing choice to be recorded prospectively. No historical rewrite or backfill.

## Acceptance

- With an approved estimate and no key confirmations, the Client can save either existing option before kickoff. Other actors cannot save on the Client’s behalf.
- With no saved choice, kickoff requests, scheduling and completion are blocked through both UI and direct API calls. Saving the choice enables whichever kickoff action is otherwise eligible.
- Verify pre-approval, partial key collection, historical choices, completed kickoff, invalid history, stale concurrent writes and idempotent retries. Verify Designer visibility and Client confirmation, error recovery and refresh.
