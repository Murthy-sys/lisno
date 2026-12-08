# Designer-to-Procurement handover implementation

[Approved specification](../specs/2026-12-06-designer-procurement-handover-acknowledgment-design.md)

## 1. Settle the existing workflow contract

The primary agent will capture existing changes and trace the existing material batch and project assignment, Design sign-off, Procurement queue, and template controls. Pin the handover to the current Client signature, approved estimate, project, and exact submitted version. Define the candidate, version, and acknowledgment fields and their error states before independent implementation. Use submitted handover versions and item questions already supported by the material workflow. Preserve existing Material sign-off history and the draft visibility rules. Record acknowledgment as a separate action from Procurement feasibility.

## 2. Extend the backend workflow

Backend ownership covers the material sign-off source, batch, commands and route contract, related audit and notification code, and the Designer sign-off gate. Resolve eligible existing materials on approved estimate lines using stable IDs. Keep mapped materials available, and allow a Designer-entered quantity and unit for eligible materials with no automatic calculation. Verify that source and selection on the server when saving or submitting. Keep quantity, unit, and answers in the version relied on by Procurement. Preserve existing D01–D14, P01–P19, and A01–A07 template rules.

Add assigned Procurement acknowledgment of the exact version. Preserve past receipts and versions on resubmission. Fence scope and assignment through the existing transaction patterns, deduplicate audit and notifications, and keep established release and ordering checks separate. Require acknowledgment for a new Designer signature and allow already signed-off projects to record the handover without reopening their signature. Keep manually selected material separate from any automatically derived purchasing quantity or order authority.

## 3. Expose the checklist in both workspaces

Frontend ownership covers the existing Designer sign-off card and Procurement checklist and queue. Show **Handover checklist** on both sides. On Designer, offer selection from the approved scope when automatic mapping has no results, show the attached role-specific questions using the current renderer, and provide **Submit checklist**. On Procurement, show **Awaiting Designer submission** or the exact submitted checklist with **Acknowledge checklist** and the separate feasibility questions. Show the actors and dates, invalidate the affected queries, and keep the PDF action available. Render missing eligibility, assignment, stale-version, and loading states explicitly.

Steps 2 and 3 can run in parallel after Step 1. Keep backend and frontend edits in separately owned paths. The primary agent owns integration and any shared contracts.

## 4. Verify the integrated workflow

Run role-scoped replica-set tests for a project with no automatic material mapping, a mapped project, and an already signed-off project. Cover quantity and unit lineage, unauthorized and stale acknowledgment, duplicate commands, version history, unchanged existing signatures, and the new-signature gate. Confirm that the handover cannot bypass Procurement proposal and order requirements. Verify on both rendered screens that the Designer chooses an eligible material and sees the attached questions, submits, and the assigned Procurement user reads and acknowledges the same version. Check empty and error states, keyboard and mobile use, notification deduplication, typechecks, production builds, and `git diff --check`. Use isolated test data.
