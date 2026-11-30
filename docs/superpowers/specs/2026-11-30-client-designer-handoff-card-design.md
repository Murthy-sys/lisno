# Redesign the Client "Your designer" card in Design flow

## Goal

On the Client project page, redesign the card at the top of the **Design flow** panel. It should show at a glance who the designer is, the current key-collection step, when the keys are due and what must happen first. This change affects only the frontend presentation. Workflow data, actions and the scheduling contract stay as they are.

## Current behavior and evidence

- `ClientProject.tsx` renders `ProjectWorkflowPanel` inside the "Design flow" phase panel with `presentation="client"` and `showAppointmentTimer={false}`. `ProjectWorkflowPanel.tsx:121` renders `DesignerHandoff` first.
- `DesignerHandoff.tsx` uses one branchy component for the `client`, `designer` and `full` presentations. In the client view it renders a grey box (`.designer-handoff` in `features/designer/designerHandoff.css`) that contains:
  - an `h3` reading "Your designer";
  - the sentence "Your designer, {name}, is assigned.", where the name is buried in prose;
  - "Key collection by {date} (Asia/Kolkata)", with a raw IANA zone name and no status;
  - "This appointment deadline continues while kickoff tasks are pending.", which sounds internal and appears even when nothing is pending;
  - "Before key collection:" followed by a bulleted list of backend blocker strings, which looks like body text rather than a checklist.
- The page header already shows the live countdown and the zone status (`KeyCollectionHeader` → `KeyCollectionTimer`, for example "Key collection · On track 35:25:03"). The card therefore repeats the deadline without its status and gives no sense of progress.
- Data available from `DesignerHandoffView` (`backend/src/contracts/designer-assignment.ts`):
  - `state`: `awaiting_approval`, `awaiting_designer`, `awaiting_client_schedule`, `scheduled`, `received`, `completed` or `source_issue`;
  - `designer` (`{ id, name }` only);
  - `appointment` (`mode`, `confirmedAt`, `deadlineAt`, `receivedAt`, `handedOverAt`, `completedAt`, `timing.zone`/boundaries);
  - `canSchedule`;
  - `blockers: string[]`, free text from `designer-handoff.service.ts:138-143`.
- In-scope files have no uncommitted changes: `DesignerHandoff.tsx`, `designerHandoff.css`, `DesignerHandoff.test.tsx`, `KeyCollectionTimer.tsx` and `keyCollectionClock.ts`. `ProjectWorkflowPanel.tsx`, `ClientProject.tsx` and `clientWorkflow.css` do have uncommitted changes, and this work does not need to touch them.

## Proposed design

The client view gets a dedicated card component. The `designer` and `full` presentations keep their current markup.

```
┌───────────────────────────────────────────────────────────────────────────┐
│  ┌────┐  Ananya Rao                                    ● On track        │
│  │ AR │  Your interior designer                                          │
│  └────┘                                                                   │
├───────────────────────────────────────────────────────────────────────────┤
│  KEY COLLECTION                                                           │
│  Keys due by  Wed, 2 Dec 2026 · 12:53 am IST                              │
│                                                                           │
│  (✓) Designer assigned ─ (✓) Time confirmed ─ ( ) Keys collected ─ ( ) Handover confirmed │
├───────────────────────────────────────────────────────────────────────────┤
│  BEFORE KEY COLLECTION                                                    │
│  ○ Complete Client Kick off before collecting keys.                       │
│  The deadline keeps running while these are open.                         │
└───────────────────────────────────────────────────────────────────────────┘
```

Narrow layout (below about 40rem): the identity row stacks, the status pill moves under the name, and the tracker becomes a vertical list.

### Card regions

1. **Identity row**
   - An initials monogram derived from `designer.name`. It is decorative, so it uses `aria-hidden`.
   - The designer's name as the card heading, with the subtitle "Your interior designer".
   - A key-collection status pill on the right.
   - The section keeps `aria-label="Designer handoff"`.
2. **Key collection block**
   - The due line, formatted as "Keys due by {date} IST" inside a `<time dateTime>`. The countdown appears only when `showTimer` is true; the Client page keeps it off because the header already shows it.
   - A four-step tracker built only from backend facts:
     - Designer assigned: `designer` is present.
     - Time confirmed: `appointment.confirmedAt` is set.
     - Keys collected: `receivedAt` is set, or the state is `received` or `completed`.
     - Handover confirmed: `handedOverAt` or `completedAt` is set, or the state is `completed`.
   - The tracker is an ordered list. The current step has `aria-current="step"`, and each step's state is written in text, not shown by colour alone.
3. **Before key collection**
   - Shown only when `blockers.length > 0`.
   - Blocker strings are shown verbatim as an open checklist.
   - A single note under the list reads "The deadline keeps running while these are open." It replaces the always-on "deadline continues" sentence.

### Status pill

Labels come from the existing `KeyCollectionTimer` rules: On track, Attention, Urgent, Due now and Overdue, using `collectionZone` and the backend-issued timing boundaries. Extract that label logic into a shared helper so the header and the card can't disagree. The pill is text plus a colour that meets WCAG AA contrast, using the existing green, orange and red zone palette. Other states use these labels:

| State | Pill |
| --- | --- |
| `awaiting_designer` | Assigning designer |
| `awaiting_client_schedule` | Action needed |
| `received` | Keys collected |
| `completed` | Completed |
| `source_issue`, or timing unavailable | Needs attention or Timing unavailable (neutral) |

### State matrix (client presentation)

| State | Identity row | Key collection block | Extra |
| --- | --- | --- | --- |
| No handoff, estimate approved | Existing "Designer assignment details are unavailable. Refresh…" status | — | Unchanged |
| `awaiting_approval` | Not rendered (unchanged) | — | — |
| `awaiting_designer` | Placeholder monogram; "We're assigning your designer"; pill "Assigning designer" | Tracker, step 1 current | — |
| `awaiting_client_schedule` | Name; pill "Action needed" | Tracker, step 2 current; prompt "Confirm key collection within 48 hours or choose a date and time." | Existing `KeyCollectionSchedule` form, restyled inside the card, same behavior and copy |
| `scheduled` with a valid deadline | Name; zone pill | Due line and tracker, step 3 current | Blockers checklist |
| `scheduled` without a valid deadline | Name; neutral pill | Existing "The collection deadline is unavailable. Refresh…" status | — |
| `received` | Name; pill "Keys collected" | Tracker, step 4 current; "Your designer has the keys." plus the existing handover-required note when `handedOverAt` is null | — |
| `completed` | Name; pill "Completed" | Tracker with all steps done; "Key collection completed." | Card stays compact |
| `source_issue` | Neutral pill | Existing "Designer assignment details need attention…" status | — |

## Scope and non-goals

**In scope**
- The client presentation of `DesignerHandoff`, extracted into a dedicated component.
- Its CSS.
- A shared zone-label helper.
- Updates to client-presentation tests.

**Non-goals**
- Backend, contract, OpenAPI or route changes.
- Designer contact details or a photo. The contract has only `id` and `name`, and adding more raises privacy questions.
- Per-blocker deep links. Blockers are free text, and labels must never be used as join keys.
- Changes to `KeyCollectionHeader`, to the designer and full presentations, to the scheduling mutation or to the `ClientProjectPhasePanel` chrome.

## Requirements

1. The designer's name is the most prominent text in the card when a designer is assigned.
2. Key-collection status uses the same label and zone logic as the header chip, from one shared helper.
3. The tracker reflects only backend-provided facts and never invents progress.
4. Blockers appear as a checklist only when there are any. The "deadline keeps running" note appears only alongside blockers in the `scheduled` state.
5. All existing client-state messages for errors, source issues and unavailable data are kept with equivalent meaning.
6. Scheduling-form behavior is unchanged: idempotency key reuse, CAS on `expectedVersion` and `expectedAssignmentRevision`, stale and conflict refresh, validation and permission gating.
7. The timer appears only when `showTimer` is true. Its timer semantics are unchanged: `role="timer"`, `aria-live="off"` and the existing accessible names.
8. Accessibility:
   - one heading for the card;
   - status conveyed in text;
   - tracker as an ordered list with `aria-current="step"`;
   - a monogram that screen readers ignore;
   - visible focus on all controls;
   - 44px minimum targets in the form.
9. Responsive: no horizontal overflow from 320px up to desktop, long designer names wrap, and the tracker stacks vertically on narrow widths.

## Assumptions

- "This part" means the "Your designer" card only. The rest of the Design flow content (stage actions, material selections, design review, documents) is out of scope.
- "IST" is acceptable shorthand for Asia/Kolkata in Client-facing copy. The scheduling-form label keeps "Asia/Kolkata" because the existing validation copy and tests use it.
- The subtitle "Your interior designer" fits Lisno's Client vocabulary.

## Constraints

- Reuse existing tokens and `Button`/`Field` primitives. No new dependencies.
- Keep the existing zone palette from `keyCollection.css`.
- Don't edit files with uncommitted changes (`ProjectWorkflowPanel.tsx`, `ClientProject.tsx`, `clientWorkflow.css`).

## Risks

- **Status disagreement between the header chip and the card.** Mitigation: one shared label helper.
- **Over-promising progress.** Mitigation: tracker steps derive strictly from appointment timestamps and state.
- **Test churn.** `DesignerHandoff.test.tsx` asserts "Your designer, Ananya, is assigned". Update these assertions deliberately, keep every timer and scheduling assertion, and leave the designer-presentation assertions untouched.
- **Internal blocker wording.** Blocker strings such as "Complete Internal Kick off…" are shown to the Client today and remain verbatim. Rewording them is a backend copy change and out of scope.

## Acceptance criteria

1. In the `scheduled` state, the client card shows the designer name as its heading, a status pill matching the header chip label, "Keys due by … IST" with the correct `dateTime`, a tracker with steps 1–2 done and step 3 current, and the blockers checklist with the "deadline keeps running" note.
2. With no blockers, neither the checklist nor the note renders.
3. In the `awaiting_client_schedule` state, the "Action needed" pill and the existing scheduling form appear inside the card. All existing scheduling tests pass unchanged apart from the replaced assigned-sentence assertion.
4. The `awaiting_designer`, `received`, `completed`, `source_issue`, missing-deadline and no-handoff states each render as the state matrix specifies.
5. The designer and full presentations render exactly as before. Their existing tests pass unchanged.
6. When `showTimer` is true, the existing timer tests pass, covering ticking, server anchoring, due now, overdue and suppression after receipt or completion. On the Client page (`showTimer={false}`), the card renders no countdown.
7. Rendered checks:
   - accessible names for the section, the heading, the tracker (`aria-current`) and the status text;
   - keyboard reachability of the form controls;
   - no horizontal overflow at 320px, 768px and 1280px.
8. `frontend` typecheck, tests and build pass, and `git diff --check` is clean.

## Data / API / UX impact

- **Data and API:** none. The change reads the existing `DesignWorkflowView.designerHandoff`.
- **UX:** Client-only visual and copy change in the Design flow panel. Internal roles see no change.

## Open decisions

The recommended option is listed first for each. None of these blocks the work; each recommendation is the default unless you say otherwise.

1. **Progress tracker.** Include the four-step key-collection tracker, or show the identity and the due line only.
2. **"Message your designer" link.** Leave it out of this change, since the header already has Messages, or add a link in the identity row that goes to the existing Messages route.
3. **Countdown in the card.** Keep it off on the Client page because the header chip already shows it, or show it in the card as well.
