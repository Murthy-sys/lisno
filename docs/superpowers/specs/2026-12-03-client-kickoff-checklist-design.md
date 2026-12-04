# Client Kick off checklist

## Goal and entry points

Add the checklist from the supplied Client Kick-off Form Specification to the Designer’s existing Client Kick off stage, following the Sales-to-Design handoff. Give the Client an acknowledgement in the portal. The current stage uses a simple digital confirmation or a legacy document review.

## Form and presentation

- Use Lisno theme colors, existing form controls, and the compact grouping used in Sales sign-off. Use two columns where space permits and one column on mobile.
- Show read-only project ID, Client, Designer, handoff signed time, and kickoff time from the workflow. Show a clear pending state when a timestamp has yet to be recorded.
- Render all five sections in PDF order: Call details, Design process explained, Client portal, Mandatory uploads, and Timeline explained. Use the document’s choices, including attendee multiselect dropdowns, radio buttons, Yes/No, single-select dropdowns, and date inputs. Include one optional remarks text area per section.
- Apply required-field validation and show feedback near the relevant control. Require Yes for decision-maker attendance, stages explained, change impact explained, portal activation, and timeline shared. Require a due date when any upload status is Pending.
- The Designer can save a draft and sign the completed checklist. The Client sees the acknowledgement statement once the Designer signs. Persist sign-offs against the same checklist version with server timestamps. Keep Designer remarks internal and preserve completed kickoff history and legacy document review.

## Scope assumptions

The request covers the checklist UI and the save and sign-off behavior needed to use it. The PDF also proposes automatic reminders, timeline clock changes, portal unlocking, and calendar creation. Those automations are outside this change. Existing kickoff prerequisites and timing stay in effect. Upload status inputs record the Designer’s checklist answers and do not create or replace uploaded files.

## Acceptance

Verify all PDF fields and choices, accessible dropdowns and labels, responsive layout, required and conditional validation, draft reload, Designer sign-off, and Client acknowledgement. Verify wrong-role and stale submissions are rejected and previously completed kickoffs remain readable.
