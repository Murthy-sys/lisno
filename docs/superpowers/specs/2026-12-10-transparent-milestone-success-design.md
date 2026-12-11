# Transparent, automatically closing milestone success

Status: approved and implemented in Mode A; verification evidence and limits recorded in the task plan. Follow-up to the centered supplied-GIF implementation.

## Goal
Show the existing centered GIF, green tick and success message with no visible popup background, then automatically close after displaying the static tick.

## Evidence
- `milestoneFeedback.css` adds a #f5f8fa surface, border and a matching solid tick badge background. These create the visible box even though the supplied GIF declares transparency in all41 graphic-control blocks.
- `MilestoneViewport` pauses provider dismissal on pointer hover and keyboard focus, which can keep success visible indefinitely.
- The existing GIF stops1650ms after load and becomes a static green tick. Provider dismissal currently starts independently at activation with a5000ms timer.

## Requirements and proposed behavior
- Remove milestone surface background, border and shadow, plus the tick's solid background. Preserve the original transparent GIF unchanged, centered placement, square image proportions and readable success text.
- Keep the same four confirmed-success actions and acting-session visibility. Ordinary notifications retain their current style and timing.
- After GIF load, play for the existing1650ms window; show the static green tick and success message for2000ms, then dismiss automatically. Neither hover nor focus pauses this milestone sequence.
- Reduced motion and image failure immediately show the static tick/message and dismiss after2000ms. Bound image loading to3000ms, then fall back to the same static success state so loading cannot keep feedback open indefinitely.
- Start each queued milestone's sequence only when it becomes visible. Preserve the bounded queue, deduplication, session reset and stale-callback protection.
- Preserve labelled manual dismissal and Escape behavior. If automatic dismissal owns keyboard focus, restore a valid non-inert origin or the existing accessible fallback. Do not capture focus or dim/block the underlying page.
- Clean up playback/loading/dismissal timers on session reset, replacement, manual close and unmount. No late timer may close a newer event.

## Scope and non-goals
Feedback presentation/lifecycle only: MilestoneArtwork, MilestoneViewport, scoped CSS, provider milestone timing and focused tests. No API, permissions, financial values, action payloads, data changes, new assets/dependencies or deployment. Preserve previous dirty work.

## Acceptance and verification
1. Desktop/390px/short-viewport screenshots show no colored card, tick background, border or shadow, while animation and green tick remain centered and unclipped.
2. Normal flow displays GIF then static tick for2000ms before closing, including with pointer/focus over the effect. Reduced motion, load error and stalled load follow bounded fallback timing.
3. Verify manual dismissal, active/pending queue behavior, session reset, late load events and unmount cleanup; no duplicate replay or newer-event dismissal.
4. Check keyboard focus restoration with a real dialog still mounted, transparent pointer behavior and readable text over representative existing screens. The unchanged GIF hash must match the original.
5. Run focused feedback/session/overlay tests, relevant four-action integration tests, frontend typecheck/build and diff hygiene. Mock actions; no live approvals or payment writes.

## Risks and assumptions
Transparent text may have less contrast over varied content; use the established dark foreground and inspect representative application backgrounds without reintroducing a filled box. User explicitly requests automatic closure, superseding the former hover/focus pause requirement for milestones only. Proposed2000ms tick display is the default for approval; no other open decision.

## Approval boundary
Create a separate compact task plan after spec approval, then request execution mode before code changes.
