# Selected-role award approvals implementation plan

Date: 2026-12-14
Status: Approved on 2026-12-14; Mode A implementation complete, final verification recorded below
Specification: [Selected-role award approvals](../specs/2026-12-14-selected-role-award-approvals-design.md), approved by the user on 2026-12-14.

## Boundaries

Implement only the approved non-PMC approval correction. Preserve PMC behavior, budget-exception authority, release checks, immutable approval history and issued orders. No live record changes, approvals, payments, migrations, deployment or commits are authorized. Existing pending awards require explicit revision/resubmission and fresh decisions from selected roles.

Keep one parent task in progress. Execution mode is selected after this plan is approved.

## 1. Capture baseline and settle contracts

Owner: primary agent. Dependencies: execution-mode selection.

- Capture current dirty paths and relevant per-target diffs before edits. Review earlier payment-row and Super Admin changes in each target; preserve unrelated work.
- Trace every caller of `requiredProcurementBasketApprovalSlots`, proposal calculation, assignment resolution, revision/update, submission, approval queue, decision and issue paths.
- Trace mobile award submission and its existing test harness. Confirm the existing revision operation supports recalculation when stored requirements differ from selected roles.
- Settle deterministic selected-role ordering, legacy-without-selection behavior, budget-exception handling and existing DTO usage before parallel writers begin. Prefer existing contracts; the primary agent owns any necessary shared contract changes.

Acceptance: specification AC1–6 have identified sources and verification targets; no new amount-based fallback is introduced for new non-PMC submissions.

## 2. Implement backend selected-role authority

Owner: backend slice. Depends on task 1.

Primary files: `backend/src/domain/procurement-basket-tender.ts`, `backend/src/services/procurement-basket-award.service.ts`, relevant existing backend award/domain tests including `backend/tests/procurement-basket-tender.replica-set.test.ts`.

- Derive ordinary internal approval requirements from the unique selected milestone roles, after structural validation. Preserve separate budget-exception requirements and Client/PMC routing.
- Apply consistent requirements to preview, proposal snapshots, submission, selected-actor resolution, queues, decisions and issue readiness. Do not require assignments for unselected roles.
- Retain nonempty-row submission validation, operation authorization, actor separation, CAS, idempotency and revision-bound approvals.
- Ensure explicit revision/resubmission recalculates old pending requirements without modifying historical snapshots or carrying decisions forward.
- Add direct service/API and replica-set regressions for selected subsets, unselected-slot rejection, missing unselected assignments, legacy resubmission, retries/stale decisions and unchanged PMC/budget gates.

Acceptance: AC1–6; focus on authoritative behavior independent of frontend controls.

## 3. Align web and mobile award review

Owner: frontend/mobile slice. Depends on task 1's contract; integration depends on task 2.

Primary files: `frontend/src/features/procurement/ProcurementBasketComparison.tsx` and its test; `mobile/src/features/procurement/ProcurementAwardPanel.tsx` and relevant existing procurement tests. Expand to adjacent consumers only if tracing shows a required dependency; report ownership changes before edits.

- Render backend-required and pending roles clearly; remove assumptions that all four ordinary roles are mandatory above the threshold.
- Preserve editable defaults and saved selections. Show missing-assignment errors only for selected required roles.
- Make the revision/resubmission action discoverable for unissued proposals whose frozen requirements differ from current selected-role requirements, even when the selections themselves are unchanged.
- Explain that resubmitting creates a new revision requiring fresh approvals; retain old approval history.
- Keep affected query invalidation coherent. Cover loading, errors, stale data, disabled actions and accessible role/status labels.
- Add rendered tests for Proc/Fin-only submission, optional PM/Designer, pending-role display and legacy resubmission. Check PMC continues through its existing UI path.

Acceptance: AC1–6; web/mobile agree with the authoritative preview and do not manufacture readiness.

## Parallel boundaries

After task 1, tasks 2 and 3 may proceed in parallel in Mode A because their file ownership does not overlap. Backend owns backend files; frontend/mobile owns frontend and mobile files; primary owns shared contracts and documentation. Writers must preserve existing changes and notify the primary agent of contract or scope changes. In Mode B, execute these tasks inline sequentially.

## 4. Integrate and review integrity

Owner: primary agent; in Mode A use `integrity_reviewer` after writers finish. Depends on tasks 2 and 3.

- Inspect the integrated diff against every acceptance criterion.
- Review asymmetric identities/projects, selected versus unselected authority, frozen approver identity, budget exception, stale versions, duplicate decisions and historical revision isolation.
- Confirm no issued artifacts or PMC routes are recalculated and no live data mutation occurred.
- Resolve review findings before final verification.

## 5. Verify and hand off

Owner: primary agent; in Mode A use `verification_runner` after integration/review. Depends on task 4.

- Run focused backend domain tests and `cd backend && npm test -- tests/procurement-basket-tender.replica-set.test.ts`, with repository-supported replica-set configuration and appropriate timeout if needed. Include adjacent approval and PMC regression suites identified in task 1.
- Run `cd frontend && npm test -- src/features/procurement/ProcurementBasketComparison.test.tsx` and affected mobile rendered tests using its package scripts.
- Run backend/frontend typecheck and build; run the mobile typecheck and relevant build/validation scripts available in its package manifest. Broaden testing if shared changes or failures warrant it.
- Exercise rendered award/revision states at desktop and narrow widths, using synthetic fixtures rather than real approval/issue actions. Verify keyboard-accessible actions and no unexpected console errors.
- Run `git diff --check` and `git status --short`. No lint claim: this repository has no lint script.
- Map results to AC1–7, report exact commands and failures, distinguish baseline failures using evidence, and list unrun checks and temporary outputs. Do not call partial verification complete.
- Explain the user's next step for the existing pending award: explicitly revise/resubmit, obtain only the selected roles' fresh approvals, then issue and proceed to the existing Procurement payment-request flow.

## Acceptance coverage

| Specification criterion | Tasks | Evidence |
| --- | --- | --- |
| AC1 selected Proc/Fin readiness | 2, 3, 5 | Service/replica-set approval sequence and rendered UI |
| AC2 selected-role union and row validation | 2, 3, 5 | Domain/service subset and invalid-input tests |
| AC3 threshold affects defaults only | 2, 3, 5 | Boundary and saved-selection tests |
| AC4 assignment and actor authorization | 2, 4, 5 | Asymmetric identity tests and queue/decision checks |
| AC5 legacy revision and immutable history | 2, 3, 4, 5 | Replica-set revision/retry tests and rendered resubmission |
| AC6 preserved financial/PMC/release gates | 2, 4, 5 | Existing regression suites plus focused assertions |
| AC7 verification and limitations | 5 | Exact commands/results and final diff review |


## Implementation and verification record

- Backend ordinary approval requirements now use the deterministic union of selected milestone roles. The independent issue validator follows saved selections and accepts authorized Super Admin Finance decisions. Legacy snapshots retain their frozen requirements until explicit revision. No shared DTO or dependency changes were needed.
- Web shows required/pending roles and an explicit **Revise and resubmit approvals** action when saved requirements differ. Mobile shows corresponding revision guidance and guards issue against a mismatched preview. Prior approval history is retained; new revisions require fresh decisions.
- Integrity review completed with no confirmed unresolved defects. Changed product areas are the backend tender domain, award service and basket issue service; web basket comparison; mobile award panel; and their focused tests.
- Final focused backend command: `cd backend && npm test -- tests/procurement-basket-domain.test.ts tests/procurement-basket-tender.replica-set.test.ts tests/project-purchase-order-basket-issue.replica-set.test.ts --maxWorkers=2 --hookTimeout=120000`. Result: 150 passed, 2 failed. Both failure names exactly match an isolated initial-source baseline: planning collaborative project active-status restriction and induction test inspector eligibility. The selected-role actual issuance and legacy revision regressions pass.
- Final web command: `cd frontend && npm test -- src/features/procurement/ProcurementBasketComparison.test.tsx`. Result: 35 passed, including accessibility and legacy resubmission coverage.
- Final mobile command: `cd mobile && npm test -- --runInBand src/features/procurement/ProcurementNativeFlows.test.tsx`. Result: 29 passed.
- Backend and frontend `npm run typecheck` and `npm run build` passed. Builds generated ignored `backend/dist`, `frontend/dist` and compiler caches; frontend retains its existing chunk-size warning above 500 kB. Mobile `npm run typecheck` reproduces the initial unrelated TS7053 at `src/features/design-plans/DesignSignoffPanel.tsx:62`, involving missing `awaiting_designer_renders` mapping.
- Synthetic browser verification used the real comparison component and mocked API data. At 390 px and 1440 px, document width matched viewport width and the dialog/action remained usable. Revision/resubmission advanced the fixture to revision 2 and showed only Procurement/Finance pending. Final browser console: zero errors and warnings. Temporary Vite harness, browser session and screenshots were removed.
- `git diff --check` passed. Initial dirty state/diff are saved in `/tmp/lisno-selected-role-initial-status.txt` and `/tmp/lisno-selected-role-initial.diff`. Detailed final logs are under `/tmp/lisno-selected-final*`; isolated baseline evidence is `/tmp/selected-backend-baseline.log`.
- Full repository suites, native device/E2E, OCR and live PMC end-to-end were not run. PMC Client routing and release/budget gates are covered by focused regressions; some source-resolution infrastructure is mocked. No lint script exists. No migration, live data mutation, external communication, deployment or commit was performed.
