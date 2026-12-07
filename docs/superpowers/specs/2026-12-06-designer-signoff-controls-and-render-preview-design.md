# Designer sign-off controls and render preview

## Goal

Let the assigned Designer open the render submitted for Client review and complete design sign-off as soon as the approved workflow allows it.

## Current behavior and evidence

- The screenshot shows recorded Client design approval, an unchecked and disabled Designer confirmation, and a completed render review whose PDF appears as plain text.
- `DesignSignoffSection` disables the confirmation and submit controls unless its separate Material sign-off query succeeds, reports readiness, and is idle. The parent also locks during a background refresh. The release card still says it is awaiting Designer sign-off and gives no actionable reason for those locks. The screenshot does not establish which lookup or requirement is blocking this particular project.
- `DesignerRenderPdfUpload` offers a preview only for the current draft. A submitted review is displayed as a filename and status. The existing round reader already resolves the submitted PDF for the linked Client using the pinned attachment or validated legacy render lineage. The Designer's existing upload route reads the draft by upload ID.

## Requirements

- Show the current release blocker next to the Designer sign-off controls. When materials still need action, link to Material sign-off and show the next step. Surface unavailable source, assignment, and refresh issues with the available reason and a retry where appropriate.
- Allow the assigned Designer to confirm and submit when the current Client approval and applicable material decisions are ready, including projects with no applicable material review. A routine background refresh should not lock a previously verified, available form. A known error or a change in project, actor, approved source, or readiness must be reflected promptly. If the backend detects a concurrent change, refresh the affected statuses and allow retry once the issue clears.
- Add **View render PDF** to the submitted render entry in the Designer workspace, including after Client approval. Open the exact submitted revision using the existing PDF viewer. Use the review round identity so a later draft cannot replace the reviewed PDF in the preview. Keep draft preview and the existing unavailable-file recovery available where applicable.
- Limit the submitted PDF read to the authorized Designer for the round's estimate and project. Reuse the current authenticated rendering and storage checks, including verified legacy lineage where applicable. Handle a missing or unavailable file with an explicit message.

## Scope and constraints

The existing Client signature, assigned Designer, current source, and applicable Material sign-off checks remain authoritative on the server. Preserve immutable approval history, idempotency, and existing Procurement release rules. This change does not require a migration or edits to saved files. The PDF read exposes the document only through the existing authenticated workspace and exposes no storage references.

## Acceptance criteria

1. With current Client approval and material readiness, the assigned Designer can check the confirmation and submit. With material work outstanding, the control explains the blocker and directs the Designer to the corresponding action. Loading, refresh failure, and stale responses are recoverable.
2. In the read-only reviewed-render state, **View render PDF** opens the exact approved PDF. Pending and changes-requested reviews can also open the version they submitted. Draft preview still works. Missing originals retain their recovery state.
3. Automated checks cover ready and blocked sign-off, a background refresh, and stale-source recovery. PDF verification covers the submitted version, unrelated Designers and projects, unavailable files, and the rendered preview control.

## Assumption and open decisions

The request is to restore the usable Designer controls while retaining the approved Designer and Procurement workflow. The exact blocker on the screenshot's project is unverified. Any change to the release criteria would require a separate decision.
