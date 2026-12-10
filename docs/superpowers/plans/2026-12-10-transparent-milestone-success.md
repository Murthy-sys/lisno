# Transparent milestone success: task plan

Source of truth: [approved specification](../specs/2026-12-10-transparent-milestone-success-design.md). Specification approved in conversation. Task plan approved and Mode A selected; implementation and scoped verification complete.

## 1. Capture baseline and settle timing ownership
Owner: primary. Capture dirty paths and current feedback diffs/snapshot, preserving earlier approved work. Run feedback/session tests and record the GIF hash.

Use a single active presentation sequence: loading (maximum3000ms), playing (1650ms after load), static tick (2000ms), dismissal. Reduced motion or image failure enters static immediately. A reduced-motion change during loading/playback enters static once and cannot restart playback. Each active milestone is keyed by event ID; queued items have no sequence timers until activated.

Keep provider ownership of queue, deduplication, session epoch and focus restoration. Move milestone dismissal timing to the active presentation's completion lifecycle; remove the competing five-second milestone timer and pause behavior, preserving ordinary-toast timing. Completion carries the active event ID so stale callbacks cannot dismiss the next item. Choose one owner for each timer and make transitions idempotent under repeated load/error events and StrictMode effects.

Acceptance: AC2–3; no workflow integration changes.

## 2. Implement transparent presentation and automatic completion
Depends on task1. Owner: one implementation writer, because artwork, viewport and provider timing are tightly coupled.

Owned files: `MilestoneArtwork.tsx`, `MilestoneViewport.tsx`, `milestoneFeedback.css`, `FeedbackProvider.tsx` and associated feedback tests. Extend `MilestoneOverlay.test.tsx` only for automatic-dismiss focus coverage. Primary owns any other required test adjustment.

- Remove filled surface/tick backgrounds, border and shadow without altering the original GIF or centered responsive geometry.
- Implement the agreed loading/playback/static sequence. Clear loading timer when the GIF loads; clear playback timer when falling back; start the2000ms static timer only once.
- Remove milestone hover/focus pause handlers and obsolete milestone pause-clock code. Retain manual close/Escape, focus restoration, queue promotion and ordinary notifications.
- Clean up all timers/listeners on manual dismissal, queue transition, session reset and unmount. Ignore late load/error/completion callbacks from removed events.
- Keep text and tick readable on representative application backgrounds without reintroducing a filled box. Preserve the dedicated non-inert feedback portal integration above dialogs.

Acceptance: AC1–4; no action payload, permission, API, asset or dependency changes.

## 3. Focused regression tests and review
Depends on task2. Owner: primary; integrity_reviewer in Mode A after writer finishes.

- Test normal1650ms playback then2000ms static display; pointer hover and keyboard focus must not delay dismissal.
- Test reduced motion initially/during playback, image error,3000ms stalled loading, repeated/late image events, manual dismissal and unmount cleanup.
- Test queued milestone timing begins on activation, deduplicated events do not replay, session reset clears active/pending sequences, and old completion callbacks cannot dismiss newer events.
- Test automatic dismissal restores focus safely with a real Dialog still open and leaves its background isolation intact. Preserve ordinary-toast lifecycle regression tests.
- Review final diff against the baseline and resolve findings before final verification.

## 4. Final automated and browser verification
Depends on task3. Owner: primary in Mode B; verification_runner in Mode A after integration. A separate temporary QA owner may prepare browser fixtures alongside task2 but must measure final sources.

- Run from frontend: `npm test -- src/components/feedback/FeedbackProvider.test.tsx src/components/feedback/MilestoneFeedback.test.tsx src/components/feedback/MilestoneViewport.test.tsx src/components/feedback/MilestoneOverlay.test.tsx src/app/providers.milestone.test.tsx src/features/estimates/ClientPublishedEstimate.visibility.test.tsx src/features/workflow/WorkflowStageActions.clientKickoff.test.tsx src/features/client/ClientProject.test.tsx src/features/workflow/SignoffPaymentPanel.test.tsx`.
- Run `npm run typecheck`, `npm run build`, `git diff --check` and `git status --short`. No lint script exists. Broaden only for changed shared behavior or unexpected failures.
- Browser checks at desktop1366×900,phone390×844 and short740×320: transparent computed backgrounds/borders/shadows, centered unclipped GIF/tick/text, visible mid-animation frame, static tick and automatic disappearance even with pointer/focus inside.
- Exercise image failure/stalled request and reduced motion; check rapid queued events, session reset, real Dialog focus restoration, outside pointer behavior and browser errors. Use existing actual-component mocked fixtures for four action success messages and representative failure suppression.
- Compare source/served GIF hashes. Inspect screenshots directly, including text over representative page content. Keep temporary evidence outside tracked source and close QA servers.
- Report exact results and verification limits. No live approvals/payment writes, migration, commit, push or deployment.

## Execution mode and ownership boundaries
After task-plan approval, ask the required A/B choice before implementation. In Mode A, use one bounded writer for coupled lifecycle/presentation changes and a separate temporary browser-QA owner; do not split shared timing files between writers. Review follows completed edits, then final verification. In Mode B, perform all stages inline. Keep one parent task in progress and preserve others' changes.

## Execution record
- Current feedback source snapshot and initial dirty status/diff captured under `/tmp/lisno-transparent-success/`. Prior approved vendor/milestone edits retained.
- Baseline feedback/provider-session/overlay verification:5files31tests passed. GIF SHA-256 remains `72a818826aeaa91256880f56ba507f3507b2e48ff6ea891cf426595d6fb6302e`.
- One coupled implementation owner: `transparent_impl`; temporary browser evidence owner: `transparent_qa`. Primary owns integration/documents; review follows completed source changes.

- Shared browser checks passed transparent computed surface/tick backgrounds, border0/shadow none; exact center at1366×900,390×844 and740×320. Sequence automatically closes under hover/focus; reduced motion/error/stalled loading, queue/session reset and real-dialog automatic focus restoration passed. All four actual mocked success actions emitted once; failed receipt emitted none. No browser errors; GIF unchanged.
- Visual inspection identified success-label overlap with underlying estimate body text at390px; resolving with a narrow glyph outline while keeping surface/tick backgrounds transparent and shadow-free. Browser clocks include polling overhead; exact phase durations are tested with fake timers.

## Review and final browser evidence
- Integrity review found no blocking defect after cached-image startup was hardened with layout-effect initialization. Independent3suites20tests passed; writer focused5suites36tests and typecheck passed. Single sequence owns all milestone timing; ordinary success timers unchanged.
- Narrow text glyph outline added (3px,paint-order stroke fill) after screenshot review; no surface/tick fill,border or shadow restored. Updated actual-flow screenshots show readable success lettering; underlying page text remains visible adjacent, an inherent transparency limitation. Primary inspected final estimate390 screenshot.
- Browser checks completed on final sources: all four actual mocked action flows at1366/390, no browser errors, failure suppression preserved. Desktop/phone/short viewport centering, reduced motion before/during playback, error/stalled loading, hovered/focused automatic closure, queue/session reset and real-dialog focus restoration passed. Timings measured with browser polling include overhead; fake-timer tests verify precise phase boundaries.
- Evidence `/tmp/lisno-transparent-success/qa/{shared,flows}/`; no live writes. Source GIF SHA-256 unchanged. Temporary browser/server runs closed.
- Browser harness uses actual components/common styles with synthetic auth/API, not complete production route styling. Manual screen-reader speech and full frontend suite untested; no lint script exists. Backend/OCR/migrations unaffected and unrun. No dependency, external communication, commit,push or deployment.

- Final integrated command: exact9-suite command in task4 passed120tests. `npm run typecheck && npm run build` passed (Vite3556 modules,12.47s); existing >500kB chunk warning remains. `git diff --check` passed. Build output ignored at `frontend/dist/`.
