# Super Admin authority for non-PMC purchase approval and payment

Date: 2026-12-14
Status: Implemented; verification results and baseline limitations recorded in the task plan

## Goal and user clarification

Super Admin can approve non-PMC purchase requests/orders and record their payments without requiring a separate Finance user. The user confirmed Reject and Return enable correctly; the remaining problem affects positive approval/payment actions. Super Admin is authorized to act above internal reviewer roles for this workflow.

Make that authority consistent across milestone reviewer resolution, certification, Finance authorization and purchase payment controls. Provide explicit Admin actions in the purchase-request panel, rather than requiring another staff account or leaving unexplained disabled controls.

## Evidence

- The screenshot shows: required milestone reviewer missing/inactive; Finance net balance unavailable; milestone certification/authorization required. Uploaded receipt and transaction reference do not resolve those separate checks.
- `procurement-basket-award.service.ts` recognizes Super Admin for the Finance approval slot. `procurement-payments.service.ts` allows Super Admin authorization and recording.
- `project-manager/vendors.ts` certification resolution instead requires exactly one matching Procurement/Finance task and an active user with the exact reviewer role. `allowedCertificationSlot` requires actor role and ID to match the frozen reviewer. This excludes Super Admin from satisfying Finance or other internal certification slots.
- `procurement-payments/source.ts` calls that resolver for each payable milestone. Its failure becomes the reviewer/certification blocker shown in payment readiness.
- Purchase-request decisions apply financial blockers only to Approve. Reject/Return remain independent of Finance readiness. No change to negative-action enablement is needed.
- These findings establish a code-path inconsistency. No live database mutation or claim about the specific missing task/assignee in the user's project has been made.

## Scope

Non-PMC purchase-request approval, internal milestone certification and payment setup/recording in the existing Admin detail panel. Super Admin may explicitly act for required internal reviewer slots in this flow, including Finance, with the actual Admin actor recorded.

This implements the user's superior-user authority for the purchase/payment workflow; it does not rewrite unrelated application permissions. Preserve PMC/client-payment behavior, issued order amounts, selected milestone shares, bank snapshot checks, payment history and vendor acknowledgement. Do not add PM/Designer slots that were not selected.

## Required behavior

1. An active Super Admin with the existing purchase/payment management operation can approve and record non-PMC payments. A missing dedicated Finance account or unassigned internal reviewer must not make Admin's override action unavailable.
2. Show required selected internal slots, their current decisions and the precise unmet requirement. Replace generic missing-reviewer text with slot-specific guidance for ordinary assigned reviewers and an actionable Admin override option.
3. Super Admin may explicitly complete an outstanding internal certification slot with a reason, under its own identity, without impersonating the missing reviewer. Existing completed decisions remain history. Do not automatically write certification when a page loads, a receipt uploads or a user selects Approve.
4. Expose required certification/override actions and current Finance authorization/opening reconciliation within the purchase-request panel, or direct scoped controls that preserve the selected request. The Admin must be able to finish this sequence without logging in as another role.
5. Reviewer assignment checks still apply to ordinary staff. Super Admin override must not require choosing an arbitrary first Admin as a fake assignee. Up to three active Super Admins share the same permitted workspace authority; whichever acts is the audited actor.
6. Approval/payment remain based on the current issued milestone, reviewed vendor/bank snapshot and valid financial state. Super Admin can explicitly confirm opening history and authorize available cash using existing advance/invoice rules. Do not invent zero opening payments, invoice assessments, withholding or completed certification.
7. Once applicable internal reviews and Finance setup are completed, Approve and Approve and record payment become available subject to their required inputs. The exact requested amount, receipt, method/reference and current available cash checks remain authoritative. Existing legitimate net differences retain the reviewed settlement path.
8. Reject/Return stay available for a current pending request without financial readiness. Preserve the existing unsaved-change confirmation when switching decision modes.
9. Payment recording remains an external-payment record, followed by acknowledgement by the assigned vendor under the project/Main Line. Admin override must not fabricate vendor acknowledgement or duplicate an order/ledger entry.

## Authority and state design

Use explicit, operation-scoped Super Admin override authority alongside ordinary reviewer assignments. Do not solve this by deleting all readiness blockers or granting a generic certification bypass to every role.

- Resolve the selected issued reviewer policy and identify outstanding slots independently of whether a dedicated assignee currently exists. For non-PMC Admin certification, validate active Admin authority and record the slot, actual actor, reason, source revision and timestamp.
- If an additive reviewer-authority representation is needed, distinguish explicit role-level Admin authority from person-bound reviewer IDs. Do not store placeholder IDs as people or dynamically bind to the first Admin returned by a query.
- Preserve valid existing certification tokens/decisions and their financial authorizations where the source has not materially changed. Legacy person-bound records retain their meaning. Historical decisions are not rewritten to appear Admin-approved.
- Existing stale certificates must present an explicit reconciliation path. The current unique key on order revision/milestone and immutable source token must be respected: do not delete/overwrite history to force a new certificate. Settle a compatible approach before implementation; no backfill or live migration is authorized.
- Approval/certification/payment operations must serialize using existing transaction, version/CAS and authorization fences. Concurrent Admins must not produce duplicate slot decisions or payments. Idempotent retries return the existing result.
- Keep permission registry, runtime validators, OpenAPI, DTO actions and UI availability synchronized. Existing shared PM/certification services must branch by authoritative order routing so PMC retains its current rules.

## UI and error handling

Keep the Lisno-themed list/detail panel. In its readiness section, show the required slot, whether it is completed, and the Admin action available. Do not require users to infer what a generic disabled button means.

Preserve entered transaction/reference/reason/receipt fields while setup or certification refreshes. Require explicit review of changed source/balances; do not reset transaction IDs or silently discard a draft. Show current status after each successful action and refresh request detail, list, payment balances and certification views.

Invalid or inactive Admin access, changed issued scope, stale bank data, invalid evidence, insufficient available cash or an already completed action produce explicit errors. No partial success should be presented as a completed payment.

## Invariants and compatibility

- Non-PMC only; no new Client approval at vendor level.
- Only issued selected reviewer slots; no automatic PM/Designer additions.
- Actual actor identity and immutable history, including Admin override reasons.
- Integer-paise reconciliation, authorized cash limits, deductions/retention, reservations, receipt ownership and bank snapshot checks.
- No fake vendor acknowledgement, extra expense or duplicate PO.
- No dependencies expected. No live financial action, data correction, migration, deployment, commit or external communication in this implementation scope.

## Acceptance criteria

1. A non-PMC request with selected Procurement/Finance slots and no dedicated Finance user can progress through explicit Admin internal review, Finance authorization, approval/payment and vendor acknowledgement.
2. Two active Super Admins have equal applicable authority; concurrent decisions serialize and audit the actual winner. Inactive Admins and unrelated roles/projects cannot bypass checks.
3. Missing ordinary reviewer assignments give precise diagnostics and do not strand the authorized Admin override. Ordinary staff cannot exercise Admin overrides.
4. PM/Designer slots remain absent when unselected; selected slots and existing decisions remain visible and auditable. PMC behavior is unchanged.
5. Existing valid certificates/authorizations and approved-unpaid requests remain usable; stale historical sources require explicit reconciliation without erasing history.
6. Positive buttons enable after their actual prerequisites are fulfilled. Reject/Return remain independent; setup transitions retain unsaved payment fields and receipts.
7. Focused authorization/certification/payment replica-set regressions, rendered decision/readiness tests, synthetic browser workflow, affected typechecks/builds and hygiene checks pass or have explicit baseline/coverage limitations recorded. No real project payment is used for tests.

## Risks and open decisions

The principal risk is changing immutable certification-source identity while adding Admin authority. The task-plan stage must settle the additive/legacy representation and reconciliation mechanism before writers begin. Implementation must not downgrade authority checks simply to enable a button. No additional product clarification is required: the user explicitly authorized Super Admin to act for this workflow.

## Approval boundary

Only this specification is created now. After approval, prepare a separate dependency-ordered task plan and obtain execution-mode selection. No product sources or live records have been changed for this fix.
