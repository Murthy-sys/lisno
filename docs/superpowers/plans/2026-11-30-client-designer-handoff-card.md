# Client "Your designer" card redesign — task plan

Follow the [approved specification](../specs/2026-11-30-client-designer-handoff-card-design.md). The open decisions use their defaults:
- include the four-step tracker;
- add no "Message your designer" link;
- show no countdown on the Client page, because `showTimer={false}` stays as it is.

Size: small to substantial, frontend only. No backend, contract, migration or dependency changes.

## Ownership and dirty-tree boundary

| Path | Status at start | Owner |
| --- | --- | --- |
| `frontend/src/features/workflow/keyCollectionClock.ts` | clean | Task 1 |
| `frontend/src/features/workflow/KeyCollectionTimer.tsx` | clean | Task 1 |
| `frontend/src/features/workflow/KeyCollectionTimer.test.tsx` | clean | Task 1 |
| `frontend/src/features/workflow/ClientDesignerCard.tsx` | new | Task 2 |
| `frontend/src/features/workflow/clientDesignerCard.css` | new | Task 2 |
| `frontend/src/features/workflow/DesignerHandoff.tsx` | clean | Task 2 (client branch delegation only) |
| `frontend/src/features/workflow/DesignerHandoff.test.tsx` | clean | Task 3 |
| `frontend/src/features/designer/designerHandoff.css` | clean | Not edited; the designer and full presentations keep it |

Do not edit these files: `ProjectWorkflowPanel.tsx`, `ClientProject.tsx`, `clientWorkflow.css`, `KeyCollectionHeader.tsx`, `KeyCollectionHeader.test.tsx` and `ProjectWorkflowPanel.test.tsx`. Some of them have uncommitted changes and none of them need to change. Before any writes, record the current `git status --short` baseline.

## Tasks (in dependency order)

### Task 1 — Shared key-collection status helper

Area: `keyCollectionClock.ts`, `KeyCollectionTimer.tsx` and `KeyCollectionTimer.test.tsx`.

- Add `collectionStatus(appointment, now)`.
  - It returns `{ zone, label }`, or `null` when timing is unavailable.
  - Labels follow the existing rules: Overdue when now is past the deadline, Due now at the deadline, otherwise Urgent, Attention or On track for the red, orange and green zones. The zone comes from `collectionZone`.
- Refactor `KeyCollectionTimer` to use the helper. Its markup, text and accessible names must not change.
- Add unit cases for each label and for missing timing.

Done when: the existing `KeyCollectionTimer` tests pass unchanged, and the new helper cases pass. This traces to acceptance criterion 1 (the pill matches the header chip).

### Task 2 — Client card component (depends on Task 1's helper signature)

Area: the new `ClientDesignerCard.tsx`, the new `clientDesignerCard.css`, and `DesignerHandoff.tsx`.

- In `DesignerHandoff`, when `presentation === "client"`, render `<ClientDesignerCard …/>`.
  - Pass `handoff`, `now`, `showTimer`, `estimateApprovalStatus` and a `schedule` slot.
  - The slot holds the existing `KeyCollectionSchedule` element, which stays in `DesignerHandoff.tsx` with its logic unchanged.
  - Keep the `designer` and `full` branches byte-for-byte unchanged.
- Card structure:
  - `<section aria-label="Designer handoff" className="client-designer-card">`.
  - Identity row: an initials monogram with `aria-hidden`, an `h3` holding the designer's name (or "We're assigning your designer"), the subtitle "Your interior designer", and a status pill.
    - In the `scheduled` state, the pill uses `collectionStatus`.
    - In other states, it uses the spec's state labels.
    - The pill shows text and exposes `data-zone`.
  - Key collection block:
    - The label "Key collection".
    - The due line "Keys due by <time dateTime>… IST". It uses an `en-IN` formatter set to Asia/Kolkata that includes the weekday.
    - The optional timer markup, identical to today's (`role="timer"`, `aria-live="off"`, the same accessible names).
    - The four-step `<ol aria-label="Key collection progress">`. The current step has `aria-current="step"`, and every step has visually hidden text for its state: completed, current step or upcoming.
  - Blockers section: shown only when `blockers.length`. It has the heading "Before key collection", a checklist `<ul>`, and the note "The deadline keeps running while these are open.", which appears only in the `scheduled` state.
  - Status messages: keep the existing `role="status"` messages, with the same wording, for these cases:
    - no handoff;
    - `source_issue`;
    - a missing deadline;
    - the received-but-handover-pending case.
  - Do not render anything for `awaiting_approval`.
- CSS:
  - Use only existing tokens and reuse the zone colours from `keyCollection.css`.
  - The container query at 40rem switches between the horizontal and stacked identity row and tracker.
  - Long names wrap (`overflow-wrap: anywhere`), the form keeps 44px targets, and focus is visible.

Done when: typecheck passes, and the card renders every state in the spec's state matrix. This traces to acceptance criteria 1–4, 6 and 7.

### Task 3 — Client presentation tests (can run in parallel with Task 2 against the contract above)

Area: `DesignerHandoff.test.tsx`.

- Replace the assertion on "Your designer, Ananya, is assigned" with a check for an `h3` named Ananya plus the "Action needed" pill. Keep every scheduling, idempotency, validation, CAS and timer assertion unchanged.
- Add a test for each state:
  - `awaiting_designer`;
  - `awaiting_client_schedule`, where the form sits inside the card;
  - `scheduled` with blockers: the pill matches `collectionStatus`, the due line has the correct `dateTime`, steps 1–2 are completed, step 3 has `aria-current="step"`, and the checklist and note render;
  - `scheduled` without blockers: no checklist and no note;
  - `scheduled` with an invalid deadline;
  - `received`, with and without `handedOverAt`;
  - `completed`, where all steps are completed;
  - `source_issue`;
  - no handoff with an approved estimate;
  - `awaiting_approval`, which renders nothing.
- Render with `showTimer={false}` and assert that no `timer` role exists.
- Add a regression test: the `designer` presentation still renders "Assigned Designer: …" and the "Key collection appointment" heading.

Done when: the focused tests pass. This traces to acceptance criteria 1–6.

### Task 4 — Integration, integrity review and verification (depends on Tasks 1–3)

1. Review the integrated diff against the spec. Check that only owned files changed and the designer and full branches are unchanged. Check that no progress is invented and that the scheduling mutation is untouched.
2. Run focused tests:
   `cd frontend && npm test -- src/features/workflow/DesignerHandoff.test.tsx src/features/workflow/KeyCollectionTimer.test.tsx src/features/workflow/KeyCollectionHeader.test.tsx src/features/workflow/ProjectWorkflowPanel.test.tsx src/features/client/ClientProject.test.tsx`
3. Run the full frontend suite: `cd frontend && npm run typecheck && npm test && npm run build`
4. Rendered check (acceptance criterion 7):
   - Run the local Vite dev server against the local backend, signed in as the loopback demo Client, on a project in the `scheduled` state.
   - Inspect the card at 320px, 768px and 1280px. Check that nothing overflows horizontally, the layout stacks, the tracker is readable, and keyboard focus is visible in the form state.
   - Save any screenshots only in the session scratchpad, and delete them after review.
   - If no local backend or project in a suitable state is available, report the rendered check as unrun and do not claim it passed.
5. Run the hygiene checks: `git diff --check`, then `git status --short`, compared with the baseline.

Done when: every acceptance criterion has a recorded check result or is explicitly reported as unrun.

## Parallelism

- Task 1 comes first and is small.
- Tasks 2 and 3 can run in parallel once Task 1's helper signature is fixed. Their files don't overlap: the component and CSS files versus the test file.
- Task 4 runs alone on the integrated result.

## Acceptance traceability

| Spec acceptance criterion | Tasks |
| --- | --- |
| 1 — scheduled card content and pill parity | 1, 2, 3 |
| 2 — no blockers means no checklist and no note | 2, 3 |
| 3 — schedule state and unchanged form behavior | 2, 3 |
| 4 — other states | 2, 3 |
| 5 — designer and full presentations unchanged | 2, 3, 4 |
| 6 — timer only when `showTimer` | 2, 3 |
| 7 — accessible names, keyboard and widths | 2, 3, 4 |
| 8 — typecheck, tests, build and diff check | 4 |

## Not in this plan

Commits, pushes, deployment, backend or contract changes, and edits to files that already have uncommitted changes.
