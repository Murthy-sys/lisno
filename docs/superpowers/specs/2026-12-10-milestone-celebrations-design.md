# Milestone success effects

Status: approved by user; implemented and verified in Mode A. See the separate task plan for evidence and verification limits.

## Goal and audience
Show a distinctive, brief animated success effect for four important actions. The user clarified that only the person performing the action sees it, immediately after confirmed success. No remote-user celebration, notification delivery or historical replay is requested.

## Current behavior and evidence
- `ClientPublishedEstimate.tsx`, `ClientEstimateDecision`: the decision mutation records approval/change request, closes the dialog and refreshes related queries.
- `WorkflowStageActions.tsx`: the workflow mutation handles `client_kickoff_complete` alongside many unrelated actions, then refreshes and calls `onSaved`.
- `ClientDesignSignoffSection.tsx`: the signoff mutation calls `onRecorded`; the parent updates the returned view and refreshes collaboration data. Client signoff is distinct from Designer signoff and downstream release checks.
- `SignoffPaymentPanel.tsx`, `ReceiptRow`: `decideSignoffReceipt` supports `verify` and `reject`; success refreshes payment/finance queries and closes the confirmation.
- `FeedbackProvider` already owns application-level success feedback, announcements and dismissal. Reuse this architecture so a form unmount during refresh does not erase the effect.
- Existing vendor density edits are dirty and unrelated; preserve them.

## Scope and trigger mapping
| Action | Confirmed trigger | Message | Visual motif |
| --- | --- | --- | --- |
| Client approves estimation | Successful estimate decision with `approve`, including supported review phases | Estimate approved | Document lines settle into an approval seal |
| Client kick off completes | Successful `client_kickoff_complete` action | Client kick off completed | A floor-plan outline draws into place |
| Client signs off | Successful Client design signoff response | Client sign-off completed | Approved plan resolves into a building outline |
| Payment receipt approved | Successful receipt decision with `verify` | Payment receipt verified | Receipt folds into a confirmation seal |

Payment interpretation: use Finance/Admin receipt verification in `SignoffPaymentPanel`, not payment-request approval, receipt upload, initial-payment attestation or vendor acknowledgement. This is an explicit assumption based on the existing receipt approval control. Approval of this specification accepts this mapping.

## Visual and interaction requirements
- Provide GIF-style animated illustrations, implemented as local SVG/CSS motion rather than looping GIF files. This permits crisp rendering, bounded playback and reduced-motion support without external assets or dependencies. Actual raster GIF assets are an alternative only if specifically required; they add asset weight and playback-control limitations.
- Use a shared compact success surface with four motifs, existing typography and brand teal/navy. Avoid rainbow confetti, flashing, sound, gradients or full-screen effects.
- Illustration approximately 80–96px within a surface no wider than 320px; adapt to narrow screens and safe areas without changing page layout.
- Play once for approximately 1.5 seconds; retain the success text for approximately 5 seconds. Provide a labelled dismiss control. Pause automatic dismissal while keyboard focus or pointer is inside the surface.
- Do not capture focus, block navigation, cover the entire page or require acknowledgement. Reconcile placement with existing toasts so feedback does not overlap or duplicate announcements.
- Under reduced motion, including preference changes while visible, show the static final illustration with the same text and dismissal controls.
- Announce the success message once through existing accessible feedback; decorative SVG is hidden from assistive technology.
- Do not claim that design/execution has started solely from a client decision. Stage-transition subtitles may appear only if supported by authoritative returned workflow state; otherwise use the milestone message above.

## State and implementation constraints
- Trigger from successful mutations, never clicks, optimistic changes, query loads or already-approved records.
- Capture the submitted action/decision identity; a closing form or changing selection must not change which event is celebrated.
- Emit once per successful operation, including retry resolution. Deduplicate by stable entity and approval/revision/event identity when available; do not persist customer data in browser storage just for effects.
- A refresh failure after a committed mutation must not misrepresent the mutation as failed or produce another celebration on refresh. Preserve current data invalidations and error behavior.
- Clear pending effects on logout/account changes. Bound concurrent effects using existing feedback limits. Clean up timers and motion on dismissal/unmount.
- Do not alter authorization, approval proofs, version checks, idempotency keys, financial values, upload handling, backend state transitions or audit history.

## Non-goals and data/API impacts
Frontend feedback only. No new backend contracts, persistence, migrations, real payments, external communications, deployment or dependencies. No effects on rejection, change requests, checklist saves, receipt submission, vendor acknowledgement or initial page load. Existing success/error information remains available.

## Risks and acceptance criteria
1. Each of the four confirmed success actions produces its matching effect for the acting session only.
2. Failure, cancel, rejection, unrelated actions, historical records and refetches produce no effect. Retry/double-submit tests demonstrate no duplicate success effect.
3. Form closure and query refresh do not truncate the effect; query invalidation and workflow behavior remain intact.
4. Verify rendered start/final/dismissed states at desktop and 390px, keyboard dismissal/focus preservation, reduced motion before load and during playback, and rapid successive actions.
5. Focused tests cover the shared feedback lifecycle and all four integration points, including approved versus rejected receipt decisions. Run frontend typecheck/build and diff hygiene; use mocked APIs only.
6. Visually inspect all four motifs and ensure readable text, no clipping or page overflow, no unintended focus capture and no console errors.

## Open decisions and approval boundary
No blocking architecture choice remains. The receipt mapping and code-rendered GIF-style medium are explicit proposed assumptions for approval. Create the separate task plan only after specification approval, then obtain the execution-mode choice before implementation.
