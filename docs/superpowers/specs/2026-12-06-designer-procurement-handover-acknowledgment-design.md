# Designer-to-Procurement handover checklist

## Goal and current behavior

The assigned Designer submits a project checklist to Procurement, and the assigned Procurement user acknowledges receipt. The current screens show questions only for mapped material items. On a project with no mapped items, Procurement sees an empty material card and the Designer sees no checklist. The existing Procurement delivery and closeout checklist applies later in the project.

## Workflow

- After Client design sign-off, show **Handover checklist** inside **Designer sign-off** and on the Procurement project page. The checklist is available whether or not there are mapped material items.
- Use the questions from the attached *Lisno – Designer ↔ Procurement Signoff Workflow*. Show D01–D14 to the Designer, P01–P19 to Procurement during feasibility review, and A01–A07 to the Designer when a proposal requires approval. Reuse the existing question templates, conditional fields, allowed options, and validation. The attachment is the source for question text and answer controls.
- The Designer submits one project checklist with answers for each selected material. Keep automatically mapped materials available. When the list is empty, let the Designer select from existing materials configured for the approved project scope without requiring a consumption rule. Bind the choice to the approved estimate line and existing material identity. Where a calculated demand is absent, capture the actual material quantity and unit for review without treating the work-line quantity as the material quantity or changing the approved estimate. Show the checklist and explain any unavailable choices. The Designer selects **Submit checklist**.
- Before submission, Procurement sees **Awaiting Designer submission**. After submission, the assigned Procurement user can read the exact submitted answers and references, then select **Acknowledge checklist**. Both screens show who submitted and acknowledged it, with the dates. Acknowledgment confirms receipt. Procurement feasibility and Designer proposal decisions use the attached questions and their existing gates.
- For a new Designer sign-off, acknowledgment is required before the Designer can complete **Sign off design**. Existing signed-off projects can record a handover for their current approved design without reopening their signature or changing existing release status. Keep the existing material proposal and ordering checks for mapped items.

## Scope and integrity

Use the existing project and approval identifiers and project staff permissions. Save the submitted version against the current Client-signed design and approved estimate. The backend checks who can submit and acknowledge, prevents duplicate acknowledgments, and rejects attempts against a superseded version. A revised handover requires a fresh acknowledgment and retains the previous record. Reuse the existing in-app notification and audit mechanisms. Keep Configuration, material consumption rules, and the Procurement closeout checklist outside this change. A manually selected material does not gain ordering authority from handover acknowledgment. Existing order validation still requires its approved source and material decisions.

## Acceptance criteria

1. In a project with zero automatically mapped materials and an eligible existing material, the assigned Designer can select it and submit the attached checklist. Procurement can open the same checklist and acknowledge it from the Procurement project page. Projects with mapped material items continue to use the same attached questions.
2. Both users see the same submitted version and acknowledgment status. An unrelated user cannot view or act on the checklist. Stale actions cannot acknowledge a newer version.
3. A new Designer sign-off becomes available once Procurement acknowledges and existing release requirements are met. Projects already signed off can record the checklist without altering their signature or ordering status.

The proposed default is to treat Procurement acknowledgment as a prerequisite for new Designer signatures. The existing signed-off project in the screenshots can use the checklist without having to sign off again.
