# Independent Add and Edit estimate drafts

## Goal and current behavior

The Designer can open **Edit existing item** and select an approved item even if they previously started or privately saved an addition in **Add new item**.

The drawer currently blocks Continue whenever it finds a private draft in either mode. The draft store uses one record per estimate and author, so saving an Edit draft can also conflict with an existing Add draft. Separately, the Edit picker uses estimate-wide dirty state and can disable selection before a Designer edits anything when the loaded values differ from the editor's normalized values.

## Requirements

- Start **Add new item** with its own editor state and **Edit existing item** from approved estimate items. An unsaved addition, a saved Add draft, or an Add draft reason must never disable the Edit picker or appear in its items, reason, or preview. The reciprocal rule applies when opening Add from Edit.
- Keep one private draft per mode for the same assigned Designer and estimate. Resume, save, and discard affect the selected mode only. An author can save in both modes and return to either later. Existing private drafts open under their recorded mode.
- Let a Designer with no local edits select an eligible existing item after the estimate loads. Loading and normalizing estimate data must not create a false unsaved-changes lock. Preserve the close or discard prompt for actual unsaved input. Explain the reason when there are no eligible items or the current quotation is locked.

## Data and workflow

Include the mode in draft lookup, version checks, cache identity, and submission validation. Accept previously saved draft records only under their recorded author, estimate, and mode. A stale source still requires review before submission. Keep private Add content out of Edit pricing and the shared estimate. Submitted changes continue through the existing shared quotation, authorization, pricing, and approval rules. No live migration is in scope.

## Acceptance criteria

- On a fresh Edit open, a Designer can select and edit an approved item without clicking Discard first.
- With an unsaved addition or a saved private Add draft, the Designer can open Edit, select an approved item, enter its reason, and preview its change. Returning to Add restores its saved draft and reason.
- Saving or discarding one mode leaves the other mode's draft intact. Both drafts remain visible only to their author while assigned.
- Existing quotation locks, missing approved items, and stale versions still receive clear feedback. Verify the two modes using the same estimate, including a load that previously set a false dirty state.

The requirement covers unsubmitted additions. A change already submitted follows its existing shared workflow.
