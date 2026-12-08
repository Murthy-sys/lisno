# Single Designer handover checklist

## Goal

Show the attached Designer questions once under **Designer sign-off** for the whole handover. Remove quantity and unit inputs and values from the checklist.

## Current behavior

The workspace renders a separate Designer requirements fieldset for each selected material. Manually selected materials also have inline quantity and unit inputs inside that fieldset. The existing workflow already submits the selected materials as one versioned batch, with item-level Procurement reviews and Designer decisions.

## Requested change

- Show **Designer requirements** once under **Designer sign-off**. Answer the attached Designer questions once for the selected materials and submit them as one handover checklist. Use the existing configurable templates and conditional questions. Show the selected materials so the Designer can see what the answers cover.
- Validate the shared answers against the materials being submitted. For a material-specific option such as an alternative brand, show choices compatible with the selected materials. Identify any incompatible selection. Preserve existing submitted answers and version history. If an older draft has conflicting answers, let the Designer resolve the conflict before submitting the shared checklist.
- Place quantity and unit only in **Material details**, outside the checklist. For manually selected materials, use the Designer side panel to edit these values. Display approved estimate values read-only in material details. In the checklist, identify selected materials by name and show the questions. The attached quantity-verification question is an attestation and does not collect a quantity or unit.
- Procurement opens the single submitted checklist, reads its answers and the selected materials, and acknowledges that exact version. Procurement feasibility questions and Designer decisions on proposals remain tied to the individual material.

Reuse the existing checklist, release, and approval workflow. Use stable material and version identifiers, preserve authorization and audit records, and keep quantity/unit changes within the handover draft. No approved estimate or ordering values change through this work.

## Acceptance criteria

- With multiple selected materials, each Designer question appears once. The Designer can save or submit one checklist and Procurement can review and acknowledge the same version.
- No quantity or unit values or inputs appear in the checklist body or its selected-material labels. Cancelling a material-details edit preserves the previous values and returns focus to the edit action. Applying a valid edit updates that material only.
- Tests cover different material quantities, shared conditional questions, incompatible options, legacy draft/history compatibility, and the existing Procurement response and proposal actions.
