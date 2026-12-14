A# Super Admin handling Finance work-order approvals

Date: 2026-12-14
Status: Approved by user on 2026-12-14
Classification: High-risk authorization/workflow change.

## Goal

Allow active Super Admins to see and decide the Finance slot of submitted internal work-order awards in Work order approvals. The user reports an empty queue while signed in as Super Admin and confirms Super Admin also handles Finance.

## Current behavior and evidence

- `backend/src/services/procurement-basket-award.service.ts`, `reviewerSlot` and `actorSlot`, map Super Admin exclusively to `budget_override`, Finance Head to `finance_head`.
- `approvalQueue` filters pending awards by that single required slot and excludes decided slots. Ordinary Finance approvals are therefore absent from the Super Admin queue unless an unrelated budget override is required.
- `approvalDetail` and `decide` enforce the same single-role mapping. Merely exposing a frontend row would leave decisions forbidden.
- Route operations already allow Super Admin read/admin override on the three work-order approval endpoints. The remaining restriction is service-level slot authorization.
- Web queue/detail already use `item.slot` to display payment rows and send decisions, allowing explicit Finance and Budget override entries.
- `decide` rejects duplicate role decisions and an actor deciding twice on one proposal. Preserve this separation-of-duties rule.
- Submission currently requires a Finance workflow task and an active Finance Head when Finance is selected; Super Admin handling must be considered here too so absence of a dedicated Finance Head does not block this supported route.
- This is code evidence, not verification of the screenshot's live award state. Draft, already-decided, inactive-project and stale-route filtering can independently hide an award.
- Worktree contains approved reviewer and onboarding changes. Preserve all existing diffs, particularly the award service and frontend comparison files.

## Proposed behavior and scope

1. Active Super Admins may act on pending `finance_head` and `budget_override` slots required by an internal proposal. Finance Head retains existing Finance access. Do not grant PM, Designer, Procurement or Client slot authority through this change.
2. Queue returns explicit slot-specific items; an award requiring both slots can have two entries. Each decision applies only to the selected slot. Clearly label Finance versus Budget override on web and mobile.
3. Use the same operation-specific slot authorization in queue, detail and decision paths. Keep active-actor checks, supported project scope, current internal route and non-disclosing rejection behavior.
4. Record decisions as `slot: finance_head` with the actual Super Admin actor ID. Never impersonate a Finance Head or modify the actor's role.
5. Keep one actor per proposal decision. If a Super Admin decides Finance, a different eligible Super Admin must handle its Budget override (or a Finance Head can handle Finance while the first Super Admin handles Budget override). Explain this limitation and avoid presenting an unusable second decision as actionable for the same actor.
6. Submission preflight must recognize an active Super Admin as an eligible Finance decision actor. Preserve established project workflow/task eligibility; do not fabricate or reassign Finance tasks.
7. Pending existing proposals become accessible without rewriting snapshots or resubmitting. Completed decisions remain immutable; concurrent Finance Head/Super Admin attempts cannot create duplicate slot decisions.

## Non-goals and assumptions

- Scope is the reported work-order approval queue and its submission prerequisites. This does not expand all Finance operations, payment disbursement, milestone certification, banking or ledger permissions.
- No change to required award slots, payment reviewer choices/defaults, monetary amounts, GST, budget override reasons, design/Client/induction gates or issuance conditions.
- All active Super Admins share the same workspace authority; eligibility is not tied to the first administrator.
- Preserve distinct-actor rules rather than silently allowing one person to satisfy Finance and Budget override.
- No new role, public API field, dependency or database migration is expected.

## Data/API/UX impacts

- Existing queue item slot and decision input slot represent the chosen authority. Update all single-slot service assumptions consistently; return one item per eligible undecided slot.
- Detail remains the existing award response. Web/mobile must retain the selected queue slot for the decision and show actor-separation constraints when necessary.
- Use current actor ID in approval persistence and audit. Preserve proposal revision, digest, expectedVersion, idempotency and authorization checks before replay disclosure.
- Keep query invalidation for queue/detail and downstream award/Finance views.

## Risks and failure handling

- Broad role impersonation could accidentally grant unrelated authority: use explicit allowed slot sets.
- Finance plus override on one award can duplicate rows or bypass separation: test both slots and two distinct admins.
- Concurrent actors must retain transactional uniqueness and CAS; a losing request reloads current status without overwriting history.
- Missing project Finance workflow eligibility remains explicit rather than bypassed. No live data/task repair is part of this change.
- Existing pending proposals need runtime authorization only; rollback reverts code while retaining immutable approval records.

## Acceptance criteria

1. A submitted active-project internal award requiring Finance and no Budget override appears in Super Admin Work order approvals and can receive a Finance decision.
2. Two active Super Admin identities can independently see eligible Finance work; inactive admins and unrelated roles cannot decide it. Finance Head continues to work.
3. An award requiring Finance and Budget override exposes distinct slot entries. One decision never satisfies both, and one actor cannot decide twice on a proposal.
4. Stored Finance decision and audit identify the real Super Admin; all historical approvals remain intact.
5. Direct detail/decision requests cannot bypass required slots, project eligibility, Client-only route, current version, design/induction or issuance checks.
6. Finance submission preflight supports active Super Admin handling without requiring an active Finance Head, while preserving project workflow prerequisites.
7. Existing pending awards work without migration/resubmission. Duplicate/concurrent Finance decisions, stale versions and idempotent retries are covered by replica-set tests.
8. Rendered web/mobile tests cover Finance selection under Super Admin and separate override behavior; relevant authorization tests, typechecks/builds and hygiene checks run with unrelated baseline failures reported separately.

## Approval boundary

The user approved this specification and the separate task plan, then selected Mode A. Local implementation and verification are complete; results are recorded in the task plan. Deployment, production mutations and external communication remain outside scope.
