# PM project inspection form: corrected visual reference

## Goal
Restyle Project Manager → project → Quality → Scheduled inspection to match image 1 in the user's latest clarification. Image 2 is the current UI, not the intended design. This specification supersedes the earlier plain/borderless layout direction.

## Current behavior and evidence
The embedded `InspectionForm` in `frontend/src/features/procurement/lifecycle/InspectionsPanel.tsx` already supports actual inspection time, inspected items, notes, delay details, optional evidence and corrective findings. The PM-specific block in `lifecycle.css` currently makes control borders and backgrounds transparent and stacks the notes below the items. That was based on the incorrectly interpreted reference and explains the current appearance.

`PMScheduledInspection.tsx` imports this stylesheet and renders the shared form with `embedded` and the PM audience. Its close callback resets the local form. `DelayFields.tsx` currently accepts free-text reason and responsible party. `EvidenceField` currently accepts JPEG, PNG, WebP, MP4, WebM and PDF.

## Scope and requirements
1. Use a Project Inspection heading, an established project icon and the existing explanatory text. Show contextual item/vendor information only from real project data; handle multiple selected items without presenting one vendor as the owner of every item.
2. Place actual inspection time in a compact bordered horizontal section with a visible date/time control.
3. Show Items physically inspected and Inspection notes in two aligned desktop columns. Retain item checkboxes and metadata. Give notes a visible bordered textarea and placeholder.
4. Present Delay or blocked work as a bordered section with an accessible switch. Display the existing four required delay fields in one desktop row when enabled. Preserve entered values when toggling visibility.
5. Match the reference's visible controls and section hierarchy. Keep reason and responsible party editable as free text unless an existing supported option source is available; do not invent restricted choices or change the API validation for this styling task.
6. Put optional inspection evidence in its own bordered section with a styled browse/drop area. Both browsing and dropping use the existing upload path. Retain upload progress, errors, removal and authenticated downloads.
7. Display supported-file help using actual accepted types and verified limits, not the mockup's unverified HEIC/MOV/200 MB claims. Images remain optional.
8. Put Add corrective finding at the bottom left; Cancel and Submit inspection at the bottom right. Cancel resets only the local unsent form through the existing reset callback and does not submit an inspection or delete saved records. Disable reset while a write/upload is pending.
9. Use existing Lisno olive/green tokens, typography and icon system. Keep spacing compact, control boundaries visible and sections aligned. Adapt columns to tablet/mobile without horizontal overflow.

## Constraints and non-goals
No backend, API, permissions, recurrence, task-routing, financial, validation or upload-limit changes. Preserve inspected-item requirements, stale-source guards, version checks, evidence IDs, corrective findings and submission payloads. Do not hardcode the example date, vendor or item. Do not restyle Procurement or other consumers of shared components. Preserve all unrelated dirty work. No dependencies, deployment or service restart are needed.

## UX and accessibility
Scope new presentation to the embedded PM form. Use semantic headings, associated labels, keyboard-operable controls, visible focus and an accessible name/state on the delay switch. Browse must remain usable without drag/drop. Do not rely on colour alone. Keep required indicators aligned with actual existing validation.

## Risks and mitigation
- Shared form components: use explicit PM presentation hooks and verify unaffected consumers.
- Upload restyling: reuse the existing mutation, validation and pending-state handling.
- Multiple items/vendors: derive context from selection and avoid misleading single-item labels.
- Reference dropdowns differ from existing free-text data: preserve arbitrary existing values and avoid new mandatory enums.
- Prior screenshot misunderstanding: compare the rendered result against image 1, including the expanded delay state.

## Acceptance criteria
1. The PM form has the structured header, time band, two-column items/notes area, delay section, upload area and action alignment shown in image 1.
2. Inputs and textareas have visible boundaries; no old transparent-control override remains for this form.
3. Existing selection, notes, delay, corrective findings and submission work with unchanged payload semantics.
4. Optional evidence supports browse/drop through the same upload path, retains errors/progress, and prevents submission while uploading.
5. Cancel resets the unsent local form without a server mutation.
6. Desktop and mobile layouts are readable, keyboard accessible and free of horizontal overflow.
7. Other shared inspection form consumers retain their existing behavior and styling.

## Assumptions and open decisions
Image 1 defines the visual layout. Backend-supported data and upload constraints remain authoritative. No new business-rule decision is needed.

## Verification
Focused rendered PM inspection and shared lifecycle tests; frontend typecheck and production build; git diff whitespace check. Check desktop and narrow browser renders, delay toggle, upload interaction and keyboard focus where tooling allows. Report any browser-verification limitation explicitly; do not claim exact visual matching based only on compilation or JSDOM.
