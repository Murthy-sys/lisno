# Private drafts in Add / edit estimate items

## Goal and current behavior

Only the Designer who saves an estimate draft can see and resume it while assigned to the project. This applies when adding a new item and when editing an existing item in the Designer’s **Add / edit estimate items** screen.

The current Add flow's **Save draft** writes item values to the shared working estimate. The saved draft context records the author, but the items themselves can enter shared staff reads. The existing-item approval flow already keeps preview values separate from the shared estimate until submission. It needs a private save and resume path for unsubmitted edits.

## Requirements

1. **Save draft** persists the selected item changes, draft reason, and any pricing input as a private Designer draft. The author can reopen, update, and discard it across sessions while assigned to that estimate. Enforce project, estimate, author, and current assignment on the server. A replacement Designer cannot see the former Designer’s draft.
2. Shared estimate screens and APIs continue to show their own saved working or approved data. Private draft values, notes, totals, and file references stay out of Sales, Super Admin, other Designers, and Client views, including exports and notifications. The draft also stays outside approval queues and project totals until the appropriate submission.
3. On submission, validate the private draft against its current estimate and approval versions. Hand the existing-item edit to the approved Sales or Super Admin workflow. Hand a new item to the current add-item submission workflow. The authorized recipients can see the submitted change at that point. Client review, when required, follows the corresponding publication path.
4. Keep separate draft and shared estimate versions. Reject stale tabs and stale source revisions with a recovery action that retains the Designer’s draft for comparison. Make submission retry safe and preserve the draft if a submission fails before it is recorded.

## Data and compatibility

Use private persistence separate from the shared estimate lines. Keeping the values private at the source covers current and future consumers without requiring each endpoint to remove unpublished items. No other role receives a draft copy through the draft API. Existing audit events should identify the action and scope without exposing private draft content.

For previously saved unpublished Designer drafts, use recorded author, version, and confirmed baseline evidence to preserve recoverable drafts. Ambiguous records require explicit recovery and must not be shown as another user’s draft. Population of private storage from existing data, if needed, requires a separate authorized migration and dry run. Preserve immutable published and approved snapshots and existing non-Designer estimate workflows.

## Acceptance criteria

- The primary Designer saves and resumes both a new item and an existing-item edit. The shared estimate values and approved baseline are identical before and after each private save or discard.
- Other Designers, Sales, Super Admin, and Client sessions cannot read a private draft directly or through shared lists, detail, exports, or totals. A Designer from another project and a replacement assignee also receive no draft content.
- Submitting once exposes only the relevant change to the correct recipient. Duplicate submissions, concurrent edits, stale estimate versions, and changed assignments cannot publish a different proposal or duplicate the review task.
- The drawer gives clear saved, resumed, discarded, stale, and failed states. The existing approval flow continues to require Client approval where applicable.

The specification assumes that private draft access belongs to the original Designer while they remain assigned. There is no shared Designer draft inbox.
