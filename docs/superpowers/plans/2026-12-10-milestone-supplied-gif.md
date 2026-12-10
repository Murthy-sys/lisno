# Centered congratulations GIF: task plan

Specification: [approved centered GIF and green tick design](../specs/2026-12-10-milestone-supplied-gif-design.md). Approved in conversation. Status: specification and task plan approved; Mode A selected. Implementation and scoped verification complete; limitations recorded below.

## Scope and preservation
Replace the milestone illustration presentation with the supplied GIF, centered success surface and green tick. Preserve the four confirmed-success integrations, operation deduplication, account/session isolation, ordinary notifications and unrelated vendor density edits. No dependencies, backend changes, financial changes or deployment.

Primary owns integration, documents and shared contracts. Keep one parent task in progress. Capture initial dirty paths and per-target diffs before writers; feedback files already contain approved earlier work and must be extended without reverting it.

## 1. Baseline and presentation contract
Owner: primary. Read source, existing tests and asset metadata before edits.
- Run current feedback and session tests; record pre-existing failures separately.
- Confirm original GIF hash, dimensions and duration; copy only after execution authorization. The original source file must remain unchanged.
- Define active/pending milestone ownership in FeedbackProvider and a dedicated centered viewport contract. Keep public milestone API and all four callers unchanged.
- Set maximum milestone capacity to three total: one active plus two pending. Preserve active feedback when capacity is reached; retain earliest pending and newest incoming by replacing the last pending entry. Release discarded timers and do not replay discarded duplicate event keys. Ordinary toast capacity remains independent.
- Announce each milestone when it becomes visible, once per unique event; queued items must not be announced early. Start dismissal clocks on activation, not enqueue. Preserve ordinary announcement deduplication.

Acceptance: AC1–3 contract settled before parallel writers.

## 2. Local GIF and centered presentation
Depends on task 1. Owner: presentation writer.
Owned paths: new local asset under `frontend/public/`, `MilestoneArtwork.tsx`, `milestoneFeedback.css`, a new dedicated milestone viewport component and its focused tests under `frontend/src/components/feedback/` if needed. No provider or existing ToastViewport edits.
- Copy the GIF byte-for-byte, verify hash equality and serve locally. No editing, conversion or regeneration.
- Render one centered surface, max320px wide, complete144px square image, visible green SVG tick, distinct success message and accessible close button. Keep square image geometry stable through fallback to prevent jumps.
- Place above existing panels; scope CSS to milestones. No backdrop, focus trap or pointer interception outside the surface. Adapt to390px and short viewports/safe areas.
- Bound GIF mounting to approximately1650ms after load. Stop it independently of paused toast dismissal. Keep green tick/message present throughout, and use them alone for reduced motion or image failure.
- Respond to reduced-motion changes during playback; never restart animation when preference returns to normal for the same event. Clean up load/error handlers, matchMedia listeners and timers on removal.
- Test loaded/error states, bounded removal, preference changes, unmount and labelled dismissal.

Acceptance: AC1–4 presentation behavior, without changing mutation logic.

## 3. Provider queue and ordinary-toast separation
Depends on task 1; may run alongside task 2 in Mode A after component props are agreed.
Owner: lifecycle writer. Owned files: `FeedbackProvider.tsx`, `ToastViewport.tsx`, `FeedbackProvider.test.tsx`, `MilestoneFeedback.test.tsx`. No presentation-writer paths.
- Separate ordinary toast rendering from the centered milestone presentation using the settled contract.
- Implement bounded active/pending milestone lifecycle, activation-only announcement/dismissal timing and deduplication across active, queued, dismissed and discarded events.
- Retain hover/focus pause semantics for the active surface, timer cleanup, session epoch guards and existing operation callbacks. Session reset must clear active and pending entries without briefly promoting an old queued item.
- Keep focus where the user left it. When dismissal owns focus, restore the existing origin/fallback safely; no autofocus when queued items activate.
- Test queue activation and capacity, duplicate events, timer pause/resume, ordinary-toast coexistence, session switch during active/pending events, late previous-session callbacks and live-region updates.

Acceptance: AC2–4 and existing ordinary-feedback regressions.

## 4. Integrate and review
Depends on tasks 2–3. Owner: primary; integrity_reviewer in Mode A after writers finish.
- Connect the new presentation to provider lifecycle. Inspect final target diffs against the captured baseline.
- Confirm the GIF is unchanged and the four action integrations retain their existing trigger conditions/payloads.
- Review simultaneous events, session reset, image loading after dismissal, reduced-motion preference changes, focus behavior and overlay stacking with dialogs.
- Resolve confirmed findings before final verification. No API, auth or finance edits are expected.

## 5. Final automated and rendered verification
Depends on task 4. Owner: primary in Mode B; verification_runner in Mode A after integration.
- Run `cd frontend && npm test -- src/components/feedback/FeedbackProvider.test.tsx src/components/feedback/MilestoneFeedback.test.tsx src/app/providers.milestone.test.tsx src/features/estimates/ClientPublishedEstimate.visibility.test.tsx src/features/workflow/WorkflowStageActions.clientKickoff.test.tsx src/features/client/ClientProject.test.tsx src/features/workflow/SignoffPaymentPanel.test.tsx`, plus new presentation tests.
- Run frontend `npm run typecheck` and `npm run build`, then `git diff --check` and `git status --short`. No lint script exists; do not claim lint verification.
- Browser QA using actual feedback and mocked action components: all four success messages, center coordinates at desktop/390px/short viewport, image mid-playback and removed state, green tick contrast, unchanged square aspect ratio, close button and outside pointer interaction.
- Exercise reduced motion before/during playback, synthetic image load failure, paused dismissal while GIF stops, rapid queued effects, ordinary-toast coexistence, keyboard focus restoration and session reset. Inspect screenshots as images; check browser errors and page overflow.
- Reuse temporary previous milestone harnesses where useful, keeping evidence outside tracked source. Verify all four success integrations still emit after confirmed success; failed/rejected/cancelled actions remain covered by focused tests and representative browser failure checks.
- Report exact checks/results and any unrun cases. Close local QA servers. Asset is an intentional deliverable; screenshots/build caches remain temporary/ignored. No real approvals, payments, commits, pushes or deployment.

## Execution choice boundary
After task-plan approval, ask A/B mode. Mode A permits non-overlapping tasks 2–3 after primary fixes their props/lifecycle contract; writers must preserve others' edits and request shared changes through primary. Read-only review follows writers, then final verification. Mode B performs these tasks inline. Do not begin copying assets or modifying code until mode is selected.

## Execution record
- Current-source feedback snapshot and initial diff/status captured under `/tmp/lisno-centered-gif/`; earlier milestone/vendor edits preserved.
- Focused baseline: FeedbackProvider, MilestoneFeedback and provider-session suites,3files22tests passed.
- Original GIF SHA-256: `72a818826aeaa91256880f56ba507f3507b2e48ff6ea891cf426595d6fb6302e`.
- Presentation owner `gif_presentation`; lifecycle owner `gif_lifecycle`; temporary browser QA owner `gif_qa`. Primary owns integration/documents. Agreed component API: `MilestoneViewport({toast, onDismiss, onPause})`; presentation keyed by active toast ID, provider owns queue/timers/announcements.

- Browser presentation checks: exact center at1366×900,390×844 and740×320; GIF-to-static-tick geometry stable; tick contrast5.54:1. Reduced motion, failure fallback, queue capacity, pointer/focus dismissal pause and all four actual mocked success flows passed. Primary inspected GIF/static phone screenshots.
- Integrity review identified actual Dialog/Drawer background isolation making a body-portaled milestone inert while a dialog remains open. Scoped overlay integration correction and real-dialog regression checks added to integration task; ordinary modal background isolation must remain intact.
- Receipt integration regression updated to expect sequential distinct-receipt effects (active then queued), preserving duplicate receipt suppression. No receipt product logic changed.

## Integrated verification
- Original GIF copied unchanged to `frontend/public/media/milestone-congratulations.gif`; source/destination SHA-256 match.
- Presentation uses a144px image with green tick badge, then an80px static tick in the same region. Reduced motion/error fallback never depends on the GIF. One centered milestone displays at a time, two pending maximum, ordinary notifications remain separate.
- Overlay integration fix exempts only dedicated direct-body feedback portals from background isolation. Top-dialog Tab navigation includes the milestone dismiss control; focused milestone Escape dismisses only that feedback. Live announcements use a dedicated non-inert portal, and focus restoration avoids inert origins.
- Real Dialog/nested-Dialog regression tests passed. Actual browser Dialog check confirms no milestone inert ancestor, background remains inert, initial focus stays on action trigger, Tab reaches dismiss, click/Escape preserve underlying Dialog.
- Actual four action components passed at1366/390 with one matching effect each; failed receipt verification produced no effect. No real API writes. Shared viewport tests passed desktop1366×900,phone390×844,short740×320; no overflow and no focus capture. Green tick contrast5.54:1. Image failure, reduced motion before/during playback, no restart, GIF stops during dismissal pause, keyboard dismissal, queue limits, ordinary coexistence and session clear passed.
- Evidence: `/tmp/lisno-centered-gif/qa/shared/` and `/tmp/lisno-centered-gif/qa/flows/`; primary visually inspected updated GIF/static phone screenshots. All QA servers/browser processes closed.
- Limits: browser fixtures use actual components with mocked API/auth and common styles, not complete production route styling; manual screen-reader speech untested. Full frontend suite omitted; no lint script. Backend/OCR/migrations unrelated and unrun. No dependencies, external actions, live approvals, commits, pushes or deployment.

- Final integrated command from frontend: `npm test -- src/components/feedback/FeedbackProvider.test.tsx src/components/feedback/MilestoneFeedback.test.tsx src/components/feedback/MilestoneViewport.test.tsx src/components/feedback/MilestoneOverlay.test.tsx src/app/providers.milestone.test.tsx src/features/estimates/ClientPublishedEstimate.visibility.test.tsx src/features/workflow/WorkflowStageActions.clientKickoff.test.tsx src/features/client/ClientProject.test.tsx src/features/workflow/SignoffPaymentPanel.test.tsx src/components/ui/Dialog.test.tsx src/components/ui/Drawer.test.tsx src/components/ui/ContextPanel.test.tsx`:12files176tests passed.
- `npm run typecheck && npm run build` passed; Vite3556 modules,12.77s. Existing >500kB chunk warning remains. `git diff --check` passed. Generated build output is ignored `frontend/dist/`.
