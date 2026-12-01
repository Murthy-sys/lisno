# Designer estimate changes in a side panel

## Goal and current behavior

Keep the Designer on the project screen when adding or editing estimate items. DesignerDesignPlanTasksPage currently links eligible users to LeadEstimateWorkspace. That workspace already owns configured line pricing, draft saves and quotation publication. Reuse those rules and the existing publication, delivery and Client approval paths.

## Designer interaction

Open a right-side panel at 80% viewport width on desktop and full available width on narrow screens. Use the Designer theme, buttons, cards and expansion panels. Ask whether the Designer wants to add a new item or edit an existing item using radio buttons. Add new item shows Main Basket, Sub Basket and Main Line choices from the existing eligible catalogue for the selected room. Parent changes clear dependent choices. Edit existing item selects a line already in the quotation by its stable identity and loads it for editing. Require a reason for the proposed change and keep it with the submitted revision. Reuse the same Main Line controls, configuration validation, quantity, calculated amounts and pricing rules as Estimation. Use the existing focus and unsaved-change patterns.

## Publication and approval

Save proposed edits to the existing quotation draft and provide an explicit Send to Client action. Publish the complete revised quotation for review and email the PDF using the same rendition and delivery path as Estimation. Preserve the stored PDF and review round across retries. Display a delivery failure separately from publication and offer the existing retry path where authorized.

Keep the project’s approved estimate value sourced from the current approved quotation while a revision is drafted, pending or changes-requested. Update the approved project value from the full revised quotation only when the Client's existing approval flow accepts that exact revision. Preserve prior approvals, PDF evidence and project isolation. Keep the existing edit and view permissions, source version checks, pricing freshness, custom costing requirements, audit events and publication gates.

## Acceptance

Verify both radio paths, hierarchical choices, applicable room and saved line identity, validation, close and reopen behavior, and responsive keyboard operation. Compare prices and the PDF with the ordinary estimate path. Confirm reason persistence, one revision per send, retry after email failure, approval versus changes requested, and unchanged totals before approval. Use two projects to verify isolation and approved value reconciliation. Existing Client review and other estimate entry points continue to use their established workflow. No open decisions. This spec assumes “existing item” means editing a line already in the current quotation and the PDF is the full revised quotation.
