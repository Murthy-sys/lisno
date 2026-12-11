# Milestone success effects: implementation plan

Source of truth: [approved specification](../specs/2026-12-10-milestone-celebrations-design.md), approved by the user in this conversation. Status: specification and task plan approved; Mode A selected. Implementation, integrity corrections and scoped verification complete; limitations recorded below.

## Scope and ownership
Four local, success-only effects: estimate approval, Client kickoff completion, Client design signoff and Finance/Admin receipt verification. Reuse application feedback with SVG/CSS motifs. Preserve existing approvals, permissions, finance, queries and vendor density work. No dependency, backend, migration or deployment changes.

Primary owns integration, shared feedback contract, provider placement/session lifecycle and final verification. Only one parent task is in progress at a time.

## 1. Baseline and settle the shared contract
Owner: primary, read-only investigation before writers.
- Capture git status and relevant target diffs, preserving all earlier dirty paths. Run focused existing feedback and four-action tests to identify baseline failures.
- Inspect success response identities and retry handling at each integration point. Define the event as a milestone kind, project/entity identity and stable operation/revision identity. No names or monetary values are required in deduplication keys.
- Inspect FeedbackProvider, ToastViewport, their CSS and AppProviders/AuthProvider nesting. Define an additive milestone API without breaking ordinary success callers or test wrappers.
- Establish how session changes clear active effects and deduplication memory without remounting application queries or weakening auth. Determine a bounded, session-local deduplication strategy with no persistent customer data.
- Capture existing feedback accessibility, dismissal and focus behavior as regression requirements. Inventory all four current action controls and tests.

Acceptance: specification AC1–3; explicit trigger, identity and ownership contract before parallel writers.

## 2. Shared milestone presentation and lifecycle
Depends on task 1. Owner: feedback writer.
Owned areas: `frontend/src/components/feedback/`, new narrowly scoped feedback CSS; primary alone owns any `frontend/src/app/providers.tsx` or auth bridge integration.
- Add the four local SVG motifs and a reusable compact presentation within existing feedback placement. Animate once for about 1.5 seconds; show text about 5 seconds with accessible dismissal.
- Keep illustrations decorative, messages announced once, keyboard focus undisturbed and controls usable. Bound concurrent feedback using existing limits, without overlapping independent toast surfaces.
- Pause dismissal while hovered/focused, resume safely and clean up timers. Use final static artwork under reduced motion, including preference changes during playback.
- Deduplicate confirmed operation events, clear session-owned feedback on identity changes and survive local action-form unmounts.
- Add tests for timers, pause/resume, dismissal, cleanup, event deduplication, ordinary-toast compatibility and session reset.

Acceptance: AC2–6; no business logic in presentation, no dependencies or new lucide icons.

## 3. Wire estimate, kickoff and signoff success events
Depends on task 1 contract; may proceed concurrently with task 2 in Mode A.
Owner: client workflow writer.
Owned files: `ClientPublishedEstimate.tsx`, `WorkflowStageActions.tsx`, `ClientDesignSignoffSection.tsx`, and directly associated feature tests. No shared feedback/provider edits.
- Emit for successful `approve`, `client_kickoff_complete` and Client signoff mutations only. Capture submitted variables and stable identities, rather than reading a selection that may have changed.
- Emit once on confirmed commit; preserve cache updates, all existing invalidations, confirmation guards, uncertain-result retry handling and idempotency.
- Ensure refresh failures do not create a false mutation-failure message or replay the effect. Keep refresh problems distinguishable from the saved decision, without hiding them.
- Keep generic unrelated workflow actions unchanged. Do not infer execution/design release or add unsupported next-stage claims.
- Test success versus failure, cancellation/change request, unrelated workflow action, historical mount/refetch, retry resolution and form unmount during refresh.

Acceptance: AC1–3 and AC5 for three Client milestones.

## 4. Wire verified receipt success
Depends on task 1 contract; may run alongside tasks 2–3 in Mode A.
Owner: receipt writer.
Owned files: `frontend/src/features/workflow/SignoffPaymentPanel.tsx` and `SignoffPaymentPanel.test.tsx`. No finance calculation, API or shared feedback edits.
- Capture the submitted receipt ID and `verify` decision; emit only after the verification request succeeds.
- Preserve rejection reasons, receipt upload/preview, permissions and every existing finance/payment invalidation. Reject, submit, vendor acknowledgement and initial-payment confirmation must not trigger this effect.
- Test verify/reject distinction, error/cancel, duplicate retry/refetch and confirmation closure. Use unequal synthetic receipt amounts to ensure the target identity remains correct; never change formatting or calculations.

Acceptance: AC1–3 and AC5 for receipt verification.

## 5. Integrate and review
Depends on tasks 2–4. Owner: primary; use integrity_reviewer in Mode A after writers finish.
- Integrate shared provider/session wiring and resolve contract discrepancies before final tests.
- Review emitted events against the four authoritative success paths, including refresh failures and replay boundaries.
- Inspect scoping, ordinary feedback regressions, permissions and unchanged mutation payloads. Preserve previous compact UI work.
- Resolve findings and repeat affected checks before verification.

## 6. Final verification and handoff
Depends on task 5. Owner: primary in Mode B; verification_runner in Mode A after integration.
- Run focused feedback tests, `ClientPublishedEstimate.visibility.test.tsx`, `ClientEstimateDrawings.test.tsx`, `estimateDrawingJourney.test.tsx`, `WorkflowStageActions.test.tsx`, `WorkflowStageActions.clientKickoff.test.tsx`, `DesignSignoffSection.test.tsx`, `SignoffPaymentPanel.test.tsx`, and any new dedicated milestone/signoff tests. Inspect actual test coverage and add the Client signoff suite if existing Designer signoff tests do not exercise that path.
- Run frontend `npm run typecheck`, `npm run build`, `git diff --check` and `git status --short`. Broaden testing only for shared feedback/session regressions or unexplained failures. No lint script exists.
- Browser QA with actual components and mocked API/auth: all four success flows, failed/rejected/cancelled actions, closed form after success, rapid events, desktop and 390px, reduced motion before/during playback, keyboard dismissal/focus, hover/focus timer pause and session switch.
- Inspect start/final screenshots for each motif, readable copy, controls, overflow and toast coexistence; check browser errors. Do not use live approvals, payment verification or real customer files.
- Keep temporary screenshots/harness output outside tracked source and close QA servers. Report exact results, artifacts and unrun checks; no commit, push or deployment.

Acceptance: AC1–6 reconciled with concrete evidence. Report any unresolved verification limits rather than claiming complete coverage.

## Execution mode boundary
After task-plan approval, ask the required A/B execution choice. In Mode A, tasks 2–4 have disjoint ownership after the primary establishes their contract; each writer must preserve others' changes and request primary help for shared paths. Use review then final verification sequentially. In Mode B, complete all tasks inline without implementation subagents. No product edits before the mode selection.

## Execution record
- Baselines: shared feedback15 tests, receipt13 tests, Client feature suites64 tests passed before corresponding edits. Initial dirty vendor/layout/style paths preserved; no milestone targets initially dirty.
- Ownership: milestone_feedback shared feedback/artwork/tests; milestone_client three Client actions/tests; milestone_receipt receipt action/tests. Primary owns AppProviders session bridge and its regression test. Final QA and review assigned separately after writing.
- Four motifs share the existing toast viewport; no new dependency or backend API. Mutation contexts capture the session-bound callback to suppress late effects from previous sessions. Session bridge clears effects on user/review-session changes without remounting application queries.
- Initial review found duplicate kickoff refresh warning and suppression of distinct same-title announcements; both assigned for correction before final verification.
- Shared visual browser evidence: `/tmp/lisno-milestone-qa/`. All four illustrations at1366/390px fit320px surfaces and do not capture focus. Reduced motion before load/during playback yields animation:none. Hover and keyboard focus pause dismissal; Enter dismisses. Primary inspected phone signoff and desktop receipt screenshots. Initial screenshot attempt exceeded auto-dismiss timing; repeated with pointer pause successfully.
- Primary AppProviders account-change integration regression passed (1 test).

## Final verification and handoff
- Both integrity findings corrected. Shared feedback regression verifies distinct same-copy milestones update the child of a stable live region, duplicate operations do not, and ordinary announcement deduplication is preserved. Kickoff refresh warning now renders once.
- Integrated command from `frontend/`: `npm test -- src/components/feedback/FeedbackProvider.test.tsx src/components/feedback/MilestoneFeedback.test.tsx src/app/providers.milestone.test.tsx src/features/estimates/ClientPublishedEstimate.visibility.test.tsx src/features/estimates/ClientEstimateDrawings.test.tsx src/features/estimates/estimateDrawingJourney.test.tsx src/features/workflow/WorkflowStageActions.test.tsx src/features/workflow/WorkflowStageActions.clientKickoff.test.tsx src/features/workflow/DesignSignoffSection.test.tsx src/features/workflow/SignoffPaymentPanel.test.tsx src/features/client/ClientProject.test.tsx`: 11 files / 152 tests passed.
- `npm run typecheck && npm run build` passed. Vite3555 modules; existing large-chunk warning (>500kB) remains. `git diff --check` passed; prior dirty paths preserved.
- Actual-component browser flows: all four mutations exercised with synthetic API/auth at1366px and390px, exactly one matching effect per success. Receipt confirmation closes; signoff form becomes recorded state. Failed receipt produces no effect. No browser page errors. Evidence: `/tmp/lisno-milestone-flows/results.json` and eight screenshots. All temporary browser/server runs closed.
- Shared presentation browser checks and screenshots establish all four motifs, static reduced motion before/during playback, keyboard dismissal, focus preservation and timer pause. Mutation tests establish failure/cancel/rejection, retry/deduplication and delayed previous-session suppression. Session bridge test establishes account change clears effects.
- Limits: actual-component browser harness includes common styles rather than every full-route stylesheet; full-route visual parity and manual screen-reader speech were not audited. Full frontend suite not rerun; no lint script exists. Backend/OCR checks unrelated and unrun. No external actions, real approvals, payment writes, dependencies, migration, commit, push or deployment.
- Generated outputs remain temporary under `/tmp/lisno-milestone-qa/`, `/tmp/lisno-milestone-flows/` and ignored `frontend/dist/`.
