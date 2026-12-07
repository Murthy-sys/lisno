# Project-wide Designer material checklist

## Goal

Under **Designer sign-off**, show one expansion panel titled **Designer handover**, containing the checklist questions in the first screenshot. Remove the material-type panels, selection instructions, and selection count shown in the second screenshot.

## Scope

- Use the existing checklist questions, conditional options, upload control, and styling. The panel starts collapsed. Opening it shows one set of questions with **Save draft** and **Submit checklist**.
- The assigned Designer answers once for the whole project. No material selection, quantity, or unit input is needed to save or submit. The quantity-verification question in the supplied checklist remains a Yes/No answer.
- The assigned Procurement user views and acknowledges the exact submitted checklist version. Reuse the existing handover, role permissions, notifications, and version history. Preserve old material records and signatures. Existing item-level Procurement reviews and Designer proposal decisions still apply when work requires them. Project acknowledgment does not approve a substitution, set a price or quantity, or authorize a purchase.

## Acceptance criteria

1. The Designer sees one collapsed **Designer handover** panel. Opening it shows the questions once, with no rows or selection controls for material types.
2. The Designer can save and submit without selecting a material or providing quantity or unit data. Procurement can read and acknowledge the same answers once.
3. Existing approvals and ordering rules remain enforceable. Another user or a stale request cannot acknowledge a different version.

Use the current checklist and handover record wherever possible. Keep configuration, estimation, material ordering, and other project screens outside this change.
