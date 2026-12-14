# Super Admin Finance work-order approval: task plan

Date: 2026-12-14
Status: Implemented and verified; known unrelated mobile typecheck limitation
Approved specification: [Super Admin Finance approval](../specs/2026-12-14-super-admin-finance-award-approval-design.md)

The user approved the specification and this plan, then selected Mode A. Keep one parent task in progress.

## Contract and ownership

Retain existing queue items, decision input slots and immutable approval records. Super Admin may handle Finance and Budget override as separate required slots, under the actual actor ID. Preserve one decision per actor per proposal, Finance project workflow eligibility, Client-only routing, all other role boundaries, version checks and issuance gates. Do not broaden milestone certification or other Finance operations.

Primary owns interpretation, shared contracts, integration and this plan. Capture dirty paths and relevant diffs before writers; previous onboarding and payment-reviewer edits must remain intact. No dependencies, migrations or production mutations planned.

## Task 1: Freeze authorization and baseline

Owner: Primary. Dependency: implementation authorized.

- Reconcile current service, authorization registry, approval schema/indexes, Finance project access helper and web/mobile consumers with the approved specification.
- Capture existing diffs for the award service, tender tests and mobile native-flow tests. These contain previous approved work and must be extended, not replaced.
- Define eligible slot sets: Super Admin Finance plus Budget override; other actors retain their established slot and project/assignment restrictions. Intersect with the proposal's required slots and internal approval route.
- Define actor-separation handling: omit un-actionable remaining slots from an actor's queue after their decision; direct detail may show history but must clearly disable further decisions. A second eligible administrator remains able to decide the other slot.
- Preserve exact idempotent replay for an already-authorized decision, while preventing a different slot or payload from reusing its key.
- Confirm missing Finance workflow task remains a blocker, while an active Super Admin can satisfy the Finance actor-availability preflight.

Acceptance: AC1–AC7. No live data inspection or repair required.

## Task 2: Implement bounded slices

Dependency: Task 1. These slices may run concurrently only in approved Mode A after contract freeze. In Mode B implement sequentially.

### 2A. Backend authorization and queue

Owner: Backend writer.

Owned: `backend/src/services/procurement-basket-award.service.ts`; focused tests in `backend/tests/procurement-basket-tender.replica-set.test.ts`, `procurement-basket-approvers.replica-set.test.ts`, and `procurement-basket-routes.test.ts` as needed. Request primary ownership explicitly before modifying shared helpers or registry files.

- Replace single-slot assumptions with explicit eligible slot membership used consistently by list/detail/decision paths.
- Produce one queue item per eligible, required, undecided slot. Preserve deterministic ordering, bounded pagination and active-project/current-route filtering. Do not let filtering or the result limit starve Finance entries or duplicate items.
- Retain Finance workflow eligibility for Finance entries even when the actor is Super Admin. Do not impersonate a Finance Head to invoke access helpers.
- Exclude remaining decisions for an actor who already decided that proposal, retaining existing duplicate-actor enforcement on direct mutations.
- Allow Finance submission preflight to recognize active Super Admins in addition to active Finance Heads, without fabricating workflow tasks.
- Persist/audit the actual Super Admin ID and selected Finance slot. Keep transactions, proposal digest, CAS, deduplication, reasons and safe idempotency unchanged.
- Existing pending proposals work without resubmission or history rewriting.

Tests: two active admins, inactive admin, Finance Head and unrelated identity; two asymmetric projects (eligible Finance workflow versus missing/ineligible workflow); Finance-only required slot, combined Finance/override, both decision orders, same-actor second-slot rejection, different-admin completion, absent required slot, Client-only denial, old pending proposal, exact retry, conflicting retry, stale version and concurrent Finance Head/admin decisions. Confirm no unrelated role or issuance authority is granted.

Acceptance: AC1–AC7.

### 2B. Web approval queue/detail

Owner: Web writer.

Owned: `frontend/src/features/procurement/ProcurementBasketApprovalQueue.tsx` and its test file. No backend/mobile/shared edits.

- Use the queue item's slot throughout selection, payment-row filtering and decision requests. Distinguish Finance and Budget override entries for the same award.
- Explain the distinct-actor requirement when applicable and disable a second decision on a stale open detail after that actor has already decided another slot.
- Preserve required override/rejection reasons, stale/error/loading/empty states, existing permissions, keyboard access and affected-query invalidation.
- Render tests as Super Admin: Finance entry without override, both entries, exact submitted slot, real actor separation, refreshed decision state and conflict recovery.

Acceptance: AC1, AC3–AC5, AC8.

### 2C. Mobile approval queue/detail

Owner: Mobile writer.

Owned: `mobile/src/features/procurement/ProcurementApprovalScreen.tsx`; focused new approval test or relevant `ProcurementNativeFlows.test.tsx` cases. Prior reviewer-panel edits are preserved. No shared helper/API changes without primary coordination.

- Match web slot-specific labeling, selected-slot decisions and distinct-actor blocking.
- Retain context scoping, navigation/form guards, loading/error/access-loss behavior and refreshes.
- Add rendered tests for Super Admin Finance decisions, separate override selection and stale second-decision prevention.

Acceptance: AC1, AC3–AC5, AC8.

## Task 3: Integrate and review

Owner: Primary; independent integrity reviewer in Mode A. Dependency: all writers complete.

- Inspect integrated diff and authorization matrix across queue, detail, mutation and preflight. Confirm no role impersonation or broader Finance access.
- Confirm all active admins have equal workspace authority, while pending decisions and actual actor IDs remain distinct.
- Verify list/detail consistency, absence of unauthorized disclosure, one actor per proposal, concurrent decision uniqueness, and exact-replay behavior.
- Confirm immutable past decisions, payment amounts, reviewer defaults, global required slots, task eligibility, induction/design/Client gates and issuance checks remain intact.
- Resolve findings before final verification; do not reopen specification approval for fixes within its accepted scope.

Acceptance: AC1–AC7.

## Task 4: Final integrated verification and handoff

Owner: Primary; verification runner after integrity review in Mode A. In Mode B perform equivalent review and verification inline.

Run bounded focused suites first:

- Backend: `npm test -- tests/procurement-basket-routes.test.ts --maxWorkers=2`.
- Backend replica: `npm test -- tests/procurement-basket-tender.replica-set.test.ts tests/procurement-basket-approvers.replica-set.test.ts --maxWorkers=1`.
- Frontend: `npm test -- src/features/procurement/ProcurementBasketApprovalQueue.test.tsx src/features/procurement/ProcurementBasketComparison.test.tsx --maxWorkers=2`.
- Mobile: `npm test -- --runInBand src/features/procurement/ProcurementNativeFlows.test.tsx` plus any new focused approval test.
- Run operation-registry/authorization tests if implementation changes their sources; otherwise verify existing endpoint permissions by inspection and route tests. Expand downstream tests only for affected paths or unresolved risks.

Then run backend/frontend `npm run typecheck` and `npm run build`; mobile `npm run typecheck` and `CI=1 EXPO_OFFLINE=1 npm run export:android`. Avoid concurrent heavy suites. Report the known unrelated mobile `DesignSignoffPanel.tsx:62` baseline error if it persists, without altering unrelated code.

Use synthetic mocked browser data to inspect web queue/detail at desktop and narrow width, Finance versus override labeling, selected-slot payload, keyboard interaction and stale-decision controls. Mobile rendered tests are required; report absence of device/emulator testing explicitly.

Finish with `git diff --check`, `git status --short`, and dirty-path/ownership reconciliation. Remove temporary QA harnesses/screenshots and stop local servers. Preserve prior runtime artifacts; restore only generated tracked log changes to captured pre-check bytes. Report ignored build output paths and exact commands/results.

Acceptance mapping:

| Criteria | Evidence |
| --- | --- |
| AC1–AC2 | Queue/detail/decision authorization matrix with asymmetric actors/projects |
| AC3 | Two-slot queue and both decision orders; same-actor denied, second admin accepted |
| AC4 | Approval persistence and audit assertions with real actor ID |
| AC5 | Direct API/service negative cases and unchanged issuance safeguards |
| AC6 | No active Finance Head plus active admin accepted; missing workflow task rejected |
| AC7 | Existing pending proposal, concurrency, CAS and retry replica tests |
| AC8 | Rendered web/mobile checks, responsive browser QA, builds/typechecks and hygiene |

No commits, pushes, deployment, live data changes, migration, task reassignment or external communication are included. Final handoff must distinguish implemented behavior from any unverified or baseline-blocked checks.

## Execution ledger

- Task 1 complete: initial dirty paths and relevant prior diffs captured in `/tmp/lisno-admin-finance-initial-status.txt` and `/tmp/lisno-admin-finance-initial-targets.diff`. Previous reviewer/onboarding changes remain owned by their completed tasks and will be preserved.
- Finance access helper accepts Super Admin but returns immediately for that role. Finance slot eligibility therefore needs an explicit workflow-task check, while Budget override remains independently available. No impersonation or helper-wide access expansion.
- Task 2 source changes complete with separate backend, web and mobile writers. Web focused tests 13/13 passed; mobile combined approval/native tests 33/33 passed; backend focused replica tests 7/7 selected passed after correcting a second-admin seat fixture.
- Task 3 complete: independent integrity review found no confirmed defects. Task 4 complete; evidence below.
- Browser QA with synthetic mocked APIs and production styles: desktop 1440×1000 and narrow 390×844; distinct Finance/Budget override entries, Finance-specific detail, separate-person notice, successful `finance_head` payload, refreshed decision state. Narrow document width matched 390px; zero console errors/warnings. Temporary QA harness/screenshots removed; browser and Vite stopped.


## Final integrated verification

- Backend `npm test -- tests/procurement-basket-routes.test.ts --maxWorkers=2`: 8 passed. Initial sandbox loopback denial resolved by authorized local-test escalation.
- Backend `npm test -- tests/procurement-basket-tender.replica-set.test.ts tests/procurement-basket-approvers.replica-set.test.ts --maxWorkers=1`: 102 passed.
- Frontend `npm test -- src/features/procurement/ProcurementBasketApprovalQueue.test.tsx src/features/procurement/ProcurementBasketComparison.test.tsx --maxWorkers=2`: 47 passed.
- Mobile `npm test -- --runInBand src/features/procurement/ProcurementNativeFlows.test.tsx src/features/procurement/ProcurementApprovalScreen.test.tsx`: 33 passed, with non-failing React act warning.
- Total: **190 tests passed**.
- Backend `npm run typecheck` and `npm run build`: passed.
- Frontend `npm run typecheck` and `npm run build`: passed; existing chunk-size advisory remains.
- Mobile `npm run typecheck`: fails only at `src/features/design-plans/DesignSignoffPanel.tsx:62`, TS7053 missing `awaiting_designer_renders` mapping, the known unrelated baseline error.
- Mobile `CI=1 EXPO_OFFLINE=1 npm run export:android`: passed.
- `git diff --check`: passed. Verification before/after dirty-path lists identical. Generated tracked export log restored byte-for-byte to pre-check contents.

## Handoff

- Changed backend award service and tender regression tests; web approval queue/detail and tests; mobile approval screen plus a new focused approval test. Earlier onboarding and payment-reviewer changes preserved.
- Active Super Admins can review pending Finance slots without needing a dedicated active Finance Head. Finance workflow eligibility remains required. Actual actor IDs remain in records/audit; Finance and Budget override decisions remain separate and require distinct people.
- Existing pending awards require no resubmission or migration. No broader Finance or payment-certification authority added.
- Independent integrity review found no confirmed defects. Existing broad Finance task-existence policy remains; large-queue pagination was inspected but has no dedicated new regression.
- Full repository suites and native device/emulator tests were not run; scoped transaction, route, rendered UI, browser, typecheck/build and Android export checks were used.
- No dependencies, migrations, commits, pushes, deployments, live data edits or external communication performed.
- Ignored generated outputs: `backend/dist`, `frontend/dist`, `mobile/dist/android`. Logs: `/tmp/lisno-admin-finance-final-*.log`. Browser artifacts/harness removed and local QA processes stopped.

