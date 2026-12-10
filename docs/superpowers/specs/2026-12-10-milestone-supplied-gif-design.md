# Supplied congratulations GIF for milestone actions

Status: approved and implemented in Mode A; verification evidence is in the separate task plan. Incorporates the user's centered placement and green success tick. Supersedes the SVG-only visual choice in the approved milestone celebrations specification; trigger and session rules remain unchanged.

## Goal
Use the user-supplied `/Users/murthy/Downloads/grabill54-congratulations-13773.gif` for the four previously requested successful actions. Only the person performing the action sees it.

## Evidence and current behavior
- Existing milestone feedback uses four SVG/CSS illustrations in a compact, dismissible toast and confirmed mutation success callbacks.
- Supplied file is GIF89a, 1080×1080, 644680 bytes, 41 frames, 1650ms per cycle, with infinite looping configured. The attached initial frame is a pale background; rendered QA must inspect later frames rather than treat that initial frame as the complete artwork.
- Existing feedback already provides deduplication, session reset, stale-session suppression and paused dismissal on hover/focus. Preserve these behaviors and prior dirty work.

## Scope and presentation
- Copy the supplied GIF unchanged into a locally served frontend asset. No remote hosting, regeneration, recoloring or new dependency.
- Use the same supplied animation for estimate approval, Client kickoff completion, Client design signoff and Finance/Admin receipt verification. Retain their distinct success labels.
- Place milestone feedback horizontally and vertically at the center of the viewport, above the page and existing action panels. Use a dedicated milestone presentation within the existing feedback lifecycle; ordinary notifications retain their current placement. No backdrop, page dimming or focus trap. The overlay outside the success surface must not intercept pointer input.
- Display the complete square image without cropping or distortion. Use an approximately 144px square illustration above the message within a maximum 320px success surface. Preserve responsive safe-area spacing, short-viewport containment and labelled dismissal.
- Always show a clearly visible green tick with the action-specific success message, including while the GIF plays. Use an accessible-contrast green SVG tick, not an emoji; the written message communicates success independently of color.
- Show the GIF for approximately one 1.65-second playback window after it loads, then remove it and retain the green tick and message. Keep the surface centered without an abrupt size change. GIF browser decoding/restart timing is not frame-exact; do not promise exact frame synchronisation. The surface remains for approximately five seconds, with hover/focus pausing dismissal but not restarting animation.
- Reduced-motion users receive only the static green tick and message. A preference change during playback immediately removes the GIF. Image load failure also falls back to the tick and message; success text must never depend on image loading.
- Show one centered milestone at a time. Bound pending milestones using the existing feedback limit; queued effects start their playback/dismissal clocks when displayed. Preserve operation deduplication and clear active/pending milestones on session change. Do not stack multiple surfaces over the center.
- Use empty alternative text for decorative artwork and preserve the existing accessible success announcement. No sound, focus capture or blocking modal.

## Invariants and non-goals
No changes to action eligibility, backend responses, financial values, approval history, query invalidation or mutation payloads. No playback for click alone, failed/cancelled/rejected actions, historical page loads or duplicate success events. No new action types, customer notifications, deployment or production writes.

## Acceptance criteria and verification
1. All four existing success kinds display the supplied locally served GIF, a green tick and their correct messages at the screen center; original asset bytes remain unchanged.
2. The GIF is removed after its bounded playback window even while dismissal is paused. New legitimate events can display the animation; duplicate operations do not replay.
3. Reduced motion before load and during playback, image failure, dismissal, unmount and session reset leave no continuing animation or timers.
4. Actual rendered desktop/390px and short-viewport checks inspect centered placement, green tick, a visible mid-animation frame, static fallback and dismissal; no clipping, image distortion or page overflow. Verify rapid queued milestones, ordinary feedback coexistence, and that keyboard focus and outside pointer interaction remain usable.
5. Run focused feedback/session tests and four existing trigger integration suites, frontend typecheck/build and diff hygiene. No full-suite or live mutation requirement for an asset/presentation-only change.

## Risks and decisions
The original GIF adds about630KB and cannot be paused with CSS. Bounded mounting and static fallback address looping and reduced motion without modifying the source file. Centered feedback temporarily covers underlying content, so automatic dismissal, a close button, bounded queuing and short-viewport checks are required. No unresolved product decisions beyond approval of this presentation update.

## Approval boundary
Create the separate task plan after approval, then obtain execution mode before copying the asset or changing product code.
