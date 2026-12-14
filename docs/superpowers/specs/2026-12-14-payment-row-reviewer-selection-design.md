# Flexible payment-row reviewers

Date: 2026-12-14
Status: Approved by user on 2026-12-14
Classification: Substantial, high-risk approval/workflow validation across backend, web and mobile.

## Goal and confirmed decisions

Allow an internal vendor award to be submitted when every payment row has at least one selected reviewer, without requiring any particular role to appear across the schedule.

The user explicitly confirmed:

- At least one reviewer is required on **every payment row**.
- The default-selection threshold is the **vendor work-order gross total including GST**, not the whole project value.
- Above ₹50,000, Procurement and Finance are selected by default on all rows.

## Current behavior and evidence

- `frontend/src/features/procurement/ProcurementBasketComparison.tsx` computes `missingReviewers` by checking whether all four roles occur somewhere in the schedule. It shows “Select Designer on at least one payment row before submitting” when Designer is absent. This is the reported blocker.
- The same file's `defaultReviewers` chooses Procurement for orders up to ₹50,000 and an empty selection for larger orders. Reviewer controls are currently disabled for orders up to ₹50,000.
- `backend/src/services/procurement-basket-award.service.ts`, `assertSubmittedMilestoneReviewerCoverage`, independently requires all four roles somewhere for larger internal awards. A frontend-only fix would still fail submission.
- `backend/src/domain/procurement-basket-tender.ts`, `withProcurementBasketMilestoneReviewers`, currently mandates Procurement alone on every row for orders up to ₹50,000. Larger-order rows can currently be empty if the schedule collectively covers all four roles.
- The backend computes a separate `requiredSlots` list for overall award approval. This is distinct from each milestone's `reviewerSlots` and also feeds assigned-approver resolution.
- `mobile/src/features/procurement/ProcurementAwardPanel.tsx` owns another reviewer-selection interface and must follow the same defaults and validation.
- Existing payment schedule amounts use integer paise and basis points; the threshold constant is 5,000,000 paise.
- The worktree contains the prior KPI/induction implementation. Those edits are preserved. The four principal target files listed above have no pre-existing diff at discovery; no implementation changes were made for this request.

## Proposed behavior

1. Every internal payment row must contain at least one supported role: Project Manager, Designer, Procurement or Finance. Any single supported role satisfies that row; multiple roles remain allowed.
2. Remove schedule-wide requirements to select Designer, Project Manager, Procurement or Finance at least once. A schedule containing Procurement and Finance on every row with no Designer is valid.
3. New schedules above ₹50,000 default every row to Procurement and Finance. These are defaults, not mandatory roles: they may be changed, provided each row retains at least one reviewer.
4. At or below ₹50,000, retain Procurement as the initial default, but allow reviewer edits under the same any-role, nonempty-row rule. Exactly ₹50,000 is not “above” the threshold.
5. Preserve saved selections when loading or editing a proposal, including intentional non-default choices. Apply defaults only to new/uninitialized schedules. Changes to a bid/amount must not silently replace already edited reviewer choices.
6. Allow incomplete reviewer selection while editing or saving a draft, so removing a final reviewer does not prevent the user from choosing another. Block submission while any row is empty. Keep structural validation of allowed roles, duplicate roles, unique milestone IDs and the complete five-row schedule authoritative on the backend.
7. Replace role-specific warnings with a row-specific message, for example “Select at least one reviewer for Progress 85%.” Identify every empty row and associate the warning with the submission control. Once every row has a reviewer, this reviewer-related blocker clears; other valid blockers remain in force.
8. Match web, mobile and backend semantics. Backend direct submissions must reject empty rows even if the UI is bypassed. Newly defaulted schedules should preview and submit without requiring extra role clicks.

## Scope and non-goals

Scope: payment-row defaults, editability, draft-versus-submission validation, explanatory copy, web/mobile state handling and regression tests.

Non-goals: changing payment amounts, percentage allocation, GST or financial units; altering vendor induction/activation; changing BOQ freshness; changing project assignments, user roles or permissions; adding dependencies; migration, deployment, external delivery or live data edits.

**Separate approval authority is preserved.** Overall award `requiredSlots`, budget overrides, Client-only PMC approvals, existing approver identity resolution and issue conditions are not inferred from payment-row selections or relaxed by this change. This specification changes milestone reviewer selection only. If the entire award approval route should instead derive from selected milestone roles, that is a separate material scope change.

## Data/API and compatibility

- Reuse existing `milestoneReviewers` input and stored milestone `reviewerSlots`. No new schema field or database migration is expected.
- The backend remains the source of truth. Keep preview, create/update and submission coherent: drafts may be incomplete; internal submission requires every row populated.
- Client-only PMC awards remain exempt from internal payment-row reviewer requirements and retain their existing route.
- Preserve immutable submitted/approved/issued proposal snapshots and approval history. Apply the new submission rule to editable drafts and revisions, without silently rewriting historical records.
- Proposals predating stored reviewer chips retain the existing legacy compatibility route. New proposals must not use that compatibility path to bypass reviewer validation. Existing drafts with recorded empty rows must be corrected before submission.
- Preserve CAS/version checks, idempotency, current-user authorization, assigned actor identity, audit behavior and query invalidation. Reviewer edits must invalidate outdated previews and retain unsaved selections through recoverable errors.

## Assumptions and constraints

- “Default” permits deselection; it does not make Procurement/Finance permanently mandatory.
- The clarified “every row” applies to all five rows, including a row whose computed amount is zero. There is no amount-based exception requested.
- Existing Procurement-only defaults below the threshold remain convenient defaults, while the user's no-specific-role rule governs valid selections.
- Existing global approval requirements are a separate control, as described above.
- Prior KPI/induction changes, their tests and documents are outside this implementation's ownership.

## Risks and mitigations

- Merely removing the frontend warning leaves backend rejection: change both layers and test direct API/service submission.
- Default-reset effects can overwrite saved decisions: test saved non-default selections, asynchronous preview refresh and amount changes.
- Conflating milestone reviewers with whole-award approvals can weaken authorization: explicitly test that `requiredSlots`, actor restrictions and immutable approvals remain unchanged.
- The current rule permits an empty row when other rows cover all roles: add the inverse regression so this invalid schedule cannot pass the new rule.
- Existing broad repository checks have unrelated failures documented in the earlier onboarding plan. Run focused tests first and classify failures using current evidence; never weaken checks to obtain a green run.

## Acceptance criteria

1. The screenshot's selection (Procurement and Finance on every row, PM on some, no Designer) has no reviewer-related submission blocker and passes backend submission validation.
2. A schedule with only PM, only Designer, only Procurement, only Finance, or mixed roles is valid when every row has at least one reviewer. No specific role must appear globally.
3. Any empty row blocks submission with its row name, even when all four roles appear elsewhere. Draft editing remains possible and unsupported/duplicate roles remain rejected.
4. Test totals of ₹49,999.99, ₹50,000.00 and ₹50,000.01: the first two default Procurement; the last defaults Procurement plus Finance on every row. All use exact integer-paise boundaries.
5. Saved and user-edited selections survive preview refresh, loading and subsequent edits; defaults do not silently add/remove reviewers.
6. Web and mobile use matching controls, defaults, disabled states, accessible names and row-specific errors. Rendered interaction tests cover toggling the last reviewer, selecting an alternative and successful submission without Designer.
7. Legacy proposals, Client-only PMC routes, whole-award required approvals, audit/CAS/idempotency, existing financial totals and issued artifacts retain their existing behavior.
8. Focused backend domain and replica-set workflow tests, web/mobile rendered tests, applicable typechecks/builds and `git diff --check` are run. Report unrelated failures and any unrun checks explicitly.

## Approval boundary

The user approved this specification and the separate task plan, then selected Mode A. Implementation and proportionate local verification are authorized. Deployment, production mutation, commits and external communication remain outside scope.
