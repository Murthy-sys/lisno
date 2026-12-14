# Flexible payment-row reviewers: task plan

Date: 2026-12-14
Status: Implemented and verified with the known unrelated mobile typecheck limitation
Approved specification: [Payment-row reviewer selection](../specs/2026-12-14-payment-row-reviewer-selection-design.md)

The specification is approved. The user approved this plan and selected Mode A. Keep only one parent task in progress; parallel slices below apply only if Mode A is selected.

## Contract and ownership

Keep the existing milestone IDs, role values, `milestoneReviewers` API input and stored `reviewerSlots`. No new public fields, dependencies, lockfile changes or migration are expected.

The invariant is at least one supported reviewer per internal payment row at submission. Drafts may contain empty rows. New schedules use Procurement at or below 5,000,000 paise and Procurement plus Finance above it. Both defaults remain editable. Saved selections take precedence over defaults.

Overall award approval slots, budget-override requirements, actor resolution, Client-only PMC routing, financial amounts, induction and issuance safeguards remain unchanged. Reviewers on payment rows must not be used to replace those separate authorities.

The primary agent owns interpretation, cross-layer consistency, this plan, integration and any discovered shared-contract change. Writers must not edit outside their assigned paths or revert other work.

## Task 1: Confirm baseline and freeze behavior

Owner: Primary agent. Dependency: execution authorized.

- Capture current dirty paths and per-target diffs. Preserve the prior KPI/induction implementation. At planning time, the principal reviewer target files are clean, while unrelated onboarding files remain dirty.
- Trace defaults, draft save, preview, submission, saved-proposal hydration, legacy compatibility and downstream reviewer consumers. Confirm empty drafts can be saved without weakening structural validation.
- Confirm the backend submission guard is the authoritative enforcement point for nonempty rows. Keep allowed-role, unique-role, unique-milestone and complete-five-row structural checks.
- Freeze consistent warning behavior: identify each empty row by its display name, never require a role globally. All five rows count, including zero-value milestones.
- Confirm existing saved empty selections are preserved and shown as incomplete, not replaced by defaults. A historical proposal with no recorded reviewer metadata retains its established compatibility route until an explicit new revision is created.

Acceptance mapping: AC1–AC7. Evidence: traced paths and focused baseline tests, with unrelated failures separated from this task.

## Task 2: Implement backend, web and mobile slices

Dependency: Task 1. These three slices can run concurrently in Mode A because their ownership does not overlap. In Mode B the primary agent implements them sequentially.

### 2A. Backend reviewer rules

Owner: Backend implementer in Mode A; primary agent in Mode B.

Owned sources:

- `backend/src/domain/procurement-basket-tender.ts`
- `backend/src/services/procurement-basket-award.service.ts`

Owned tests: relevant cases in `backend/tests/procurement-basket-domain.test.ts`, `procurement-basket-tender.replica-set.test.ts`, and narrowly related approver/route tests if needed. Do not change the earlier onboarding test files.

Work:

- Change default milestone selections above the threshold to Procurement and Finance, while retaining Procurement below/equal.
- Remove the low-value Procurement-only restriction from row-selection normalization. Preserve explicit empty arrays while saving drafts and preserve structural validation.
- Replace `assertSubmittedMilestoneReviewerCoverage`'s schedule-wide role coverage with per-row nonempty validation for current internal proposals at all values.
- Return a safe row-specific error when submission contains empty rows. Retain existing conflict/version behavior and use a compatible error code where feasible.
- Do not change `requiredProcurementBasketApprovalSlots`, global `requiredSlots`, financial calculations, authorization, budget overrides or historical approval snapshots.
- Adjust old fixtures that intentionally left some rows empty to valid new fixtures when testing unrelated behavior. Retain separate explicit tests for empty-row rejection; do not simply delete failing assertions.

Verification: defaults at 4,999,999 / 5,000,000 / 5,000,001 paise; each single-role schedule; mixed selections; empty row despite all roles being represented elsewhere; incomplete draft save and rejected submission; current-user/version/idempotency protections; unchanged overall approval slots and Client-only routes. Use the real replica-set harness for transactional submissions.

Acceptance mapping: AC1–AC5, AC7–AC8.

### 2B. Web award modal

Owner: Frontend implementer in Mode A; primary agent in Mode B.

Owned paths: `frontend/src/features/procurement/ProcurementBasketComparison.tsx` and `ProcurementBasketComparison.test.tsx`; narrowly scoped adjacent presentation helper/test only if justified. No shared/backend/mobile writes.

- Apply the confirmed defaults to new schedules and enable supported reviewer toggles at all internal-order values.
- Replace `missingReviewers` with empty-row detection. Remove the Designer/all-role coverage warning and disable submission only for empty rows plus existing independent blockers.
- Associate row-specific feedback with the submission button and preserve accessible toggle names/pressed state and keyboard focus.
- Preserve saved selections and touched form state across asynchronous preview responses, loading and bid/amount changes. Do not silently repopulate intentionally emptied rows.
- Keep incomplete editing/draft persistence possible while ensuring the combined save-and-submit UI does not submit an invalid schedule.
- Preserve Client-only presentation, legacy-proposal behavior, approval queues and existing separate issue gates.

Verification: reproduce the screenshot selection without Designer; default selections above/below/equal threshold; remove a last reviewer, observe row-specific blocker, select any alternative and proceed; preserve a saved non-default schedule; stale preview/error states; keyboard interaction and narrow/desktop rendering.

Acceptance mapping: AC1–AC6, AC7–AC8.

### 2C. Mobile award panel

Owner: Separate mobile-scoped implementer in Mode A; primary agent in Mode B.

Owned paths: `mobile/src/features/procurement/ProcurementAwardPanel.tsx` and relevant cases in `ProcurementNativeFlows.test.tsx`, or a focused award-panel test file. No shared/backend/frontend writes.

- Match backend/web default and editable-reviewer rules.
- Permit incomplete draft editing, but block submission with the names of empty rows.
- Respect stored legacy selections, current proposals, unsaved changes and existing permissions. Do not overwrite saved choices with new defaults.
- Retain separate award approval and issue controls; keep the Client-only exemption consistent with the API.

Verification: rendered toggles, defaults at the threshold, no-Designer valid schedule, last-reviewer removal/replacement, draft persistence and submission state. Preserve accessible names and disabled/loading/error handling.

Acceptance mapping: AC1–AC8, limited to mobile consumers.

## Task 3: Integrate and review

Owner: Primary agent. Dependency: all Task 2 writers finished.

- Inspect the combined diff and reconcile any disagreement between backend, web and mobile semantics.
- Audit downstream payment certification/reviewer consumers so valid non-Procurement selections below ₹50,000 are not blocked by assumptions elsewhere. Any required bounded fix is assigned explicitly; material changes to approval authority require updating the specification first.
- Confirm arbitrary roles, duplicate roles and omitted/repeated milestones remain rejected. Confirm every selected role maps to established identity/permission handling.
- Confirm default initialization never rewrites an approved or issued proposal, and final approval/issuance still requires the existing `requiredSlots` and other safeguards.
- In Mode A, run an independent `integrity_reviewer` after writers finish; in Mode B, perform the equivalent inline review. Resolve confirmed defects before final verification.

Acceptance mapping: especially AC3, AC5 and AC7.

## Task 4: Verify and hand off

Owner: Primary agent; `verification_runner` after review and writer completion in Mode A, equivalent inline checks in Mode B.

Run focused checks first, using bounded workers to avoid the resource contention observed in the previous task:

- Backend: `cd backend && npm test -- tests/procurement-basket-domain.test.ts tests/procurement-basket-routes.test.ts --maxWorkers=2`
- Backend integration: `cd backend && npm test -- tests/procurement-basket-tender.replica-set.test.ts tests/procurement-basket-approvers.replica-set.test.ts --maxWorkers=1`
- Web: `cd frontend && npm test -- src/features/procurement/ProcurementBasketComparison.test.tsx src/features/procurement/ProcurementBasketApprovalQueue.test.tsx --maxWorkers=2`
- Mobile: `cd mobile && npm test -- --runInBand src/features/procurement/ProcurementNativeFlows.test.tsx` plus any new focused award test.

Then run relevant typechecks/builds independently so a known unrelated type failure does not hide another result:

- Backend: `npm run typecheck`, `npm run build`.
- Frontend: `npm run typecheck`, `npm run build`.
- Mobile: `npm run typecheck`, `CI=1 EXPO_OFFLINE=1 npm run export:android`.
- Broaden to affected payment-review/issuance tests based on the consumer trace. Full suites are appropriate only if shared-contract changes or unresolved risk justify them; run workspaces sequentially with bounded workers rather than repeating the previous unconstrained full-suite attempt.
- Render desktop and narrow web interactions with synthetic fixtures/mocked APIs; inspect warnings, submission control, focus and overflow. Mobile rendered tests are required; report device/emulator availability separately.
- Finish with `git diff --check`, `git status --short`, and an ownership review preserving all prior dirty paths.

Coverage checklist:

| Acceptance criterion | Evidence |
| --- | --- |
| AC1 | Screenshot-equivalent schedule submits without Designer coverage warning |
| AC2 | Each supported single-role schedule and mixed-role schedule accepted |
| AC3 | Empty row rejected even with global role coverage; invalid/duplicate structures rejected; drafts editable |
| AC4 | Exact three integer-paise boundary cases on backend and clients |
| AC5 | Saved/touched choices retained through hydration and preview refresh |
| AC6 | Web/mobile rendered toggles, row errors, keyboard/accessibility and submission checks |
| AC7 | Legacy/Client-only routing, whole-award approvals, CAS/idempotency and immutable amounts preserved |
| AC8 | Exact commands/results, rendered checks and repository hygiene recorded |

Do not claim historical test results as current evidence. Existing unrelated mobile design-signoff type errors and broad repository failures from the prior task may recur; identify the actual failing path and report them without altering unrelated features or weakening assertions.

Build/browser checks may create ignored `backend/dist`, `frontend/dist`, `mobile/dist/android` and temporary visual outputs. Report actual artifact paths, remove newly created disposable screenshots/harnesses and restore only generated tracked logs proven changed by these checks. Do not stage or commit artifacts.

Final handoff: behavior implemented, principal affected files, unchanged overall approval authority, exact checks/results, unrun checks, remaining limitations and artifact paths. No dependencies are planned. No commit, push, deployment, migration, backfill, production mutation or external communication is authorized by this plan.


## Execution ledger

- Task 1 complete. Principal reviewer targets had no pre-existing diff. Prior KPI/induction dirty paths remain outside this task's ownership.
- Task 2 complete: backend, web and mobile writers used separate file ownership; existing public request/response shapes remain unchanged.
- Consumer trace found that small-order optional PM/Designer selections also need their assigned IDs frozen in the proposal. The backend slice includes this bounded compatibility change and freshness checks while retaining the original whole-award `requiredSlots`. Approval queues already filter those slots before actor identity.
- Task 3: independent integrity review found a web background-refresh/recovery version issue; both paths were corrected and rendered regressions added. Final re-review cleared both paths. Task 4 complete; results below.
- Browser QA: synthetic mocked APIs, production styles, 1440×1000 and 390×844. Procurement/Finance defaults, no-Designer enabled submission, empty Final blocker and PM replacement verified. Narrow document width 390px, no horizontal overflow; final browser console had zero errors/warnings. Screenshots and temporary harness removed; QA browser and Vite stopped.
- No external actions, dependency changes or migrations performed.

### Final verification evidence

- Backend `npm test -- tests/procurement-basket-domain.test.ts tests/procurement-basket-routes.test.ts --maxWorkers=2`: 27 passed. Initial sandbox loopback denial was resolved with the authorized local-test escalation.
- Backend `npm test -- tests/procurement-basket-tender.replica-set.test.ts tests/procurement-basket-approvers.replica-set.test.ts tests/procurement-payments.replica-set.test.ts --maxWorkers=1`: 109 passed.
- Backend `npm run typecheck`: passed.
- Backend `npm run build`: passed.
- Frontend `npm test -- src/features/procurement/ProcurementBasketComparison.test.tsx src/features/procurement/ProcurementBasketApprovalQueue.test.tsx --maxWorkers=2`: 43 passed.
- Frontend `npm run typecheck` and `npm run build`: passed; existing chunk-size advisory remains.
- Mobile `npm test -- --runInBand src/features/procurement/ProcurementNativeFlows.test.tsx`: 28 passed.
- All targeted tests total **207 passed**.
- Mobile `npm run typecheck`: failed only at `src/features/design-plans/DesignSignoffPanel.tsx:62`, TS7053, missing `awaiting_designer_renders` mapping. This is the existing unrelated baseline failure; reviewer files have no reported type errors.
- Mobile `CI=1 EXPO_OFFLINE=1 npm run export:android`: passed.
- Final `git diff --check`: passed. Verification before/after dirty-path sets matched; prior onboarding work preserved. Generated tracked mobile export log restored to captured pre-export bytes.

### Handoff and limitations

- Main source changes: backend `procurement-basket-tender.ts` and `procurement-basket-award.service.ts`; web `ProcurementBasketComparison.tsx`; mobile `ProcurementAwardPanel.tsx`, with focused regression tests beside their existing suites.
- Independent integrity review cleared the final implementation, including web concurrent-refresh and failed-submit recovery safeguards.
- No dependencies, schema migrations, commits, pushes, deployment, live data mutations or customer communication performed.
- Full repository suites were not rerun; targeted domain, routes, transaction, approvals, payment-review and rendered UI coverage was used. No physical mobile device/emulator QA was performed; mobile rendered interaction tests and Android export passed.
- Existing Finance availability preflight checks a finance task plus an active Finance user; exact unique assigned-actor validation remains downstream in certification. This policy was not changed.
- Ignored build outputs: `backend/dist`, `frontend/dist`, `mobile/dist/android`. Verification logs: `/tmp/lisno-reviewer-final-*.log`. Temporary browser harness/screenshots were removed; browser/dev server stopped.


