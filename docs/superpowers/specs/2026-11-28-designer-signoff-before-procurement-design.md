# Designer signoff before Procurement

Date: 2026-11-28
Status: Approved by the user on 2026-11-28. The separate task plan is approved and Mode A implementation is authorized.

## Goal and confirmed decisions

Require the responsible designer to sign off in the Design section after the Client approves the required 2D/3D designs and before Procurement can proceed.

The intended sequence is **Client design approval → Designer signoff → Procurement**, subject to the existing quotation and source-readiness requirements.

The user explicitly selected this compatibility policy on 2026-11-28: **“Require signoff before their next Procurement action; preserve all existing orders and history.”** This applies to projects already in Procurement, including projects with issued work orders. Existing handoff records do not count as a designer signature.

The earlier removal of the initial-payment confirmation requirement remains effective. This change must not restore that prerequisite.

## Current behavior and evidence

The worktree was clean during investigation. Baseline status and relevant diff are captured in `/tmp/lisno-designer-signoff/initial-status.txt` and `/tmp/lisno-designer-signoff/initial-relevant.diff`. Historical specifications are background; the following findings come from current code.

| Area | Current behavior and source |
| --- | --- |
| Client approval | `backend/src/services/project-workflow.service.ts`, `finalizeDesignApproval`, stores Client approval and immediately calls quotation handoff for workflow V3. The legacy path generates downstream tasks, opens finance when provided, and activates the project. |
| Quotation handoff | `recordQuotationDesignHandoff` in the same service creates `QuotationDesignHandoff` and calls `activateCollaborativeProjectWorkflow`. Its actor can be the Client or approval operator; it is not proof of designer signoff. |
| Alternate activation | `backend/src/services/estimate-decision.service.ts` also invokes handoff/activation after final quotation approval for V3/V2. Both approval entry points must honor the new gate without rolling back valid approvals merely because a signature is pending. |
| Early preparation | `ensureCollaborativePreparationTask` creates Procurement preparation tasks before final release. Gating only work-order issuance would leave other Procurement mutations available. |
| Work-order readiness | `backend/src/services/project-work-order-eligibility.service.ts` checks current quotation/design lineage for V2/V3, but has no designer-signoff requirement. Its legacy branch currently returns unrestricted readiness. |
| Procurement mutations | Basket operations use `procurement-basket-tender-support.service.ts` and individual services; lifecycle commands use `procurement-lifecycle/transaction.ts` and `access.ts`. These cover different mutation families. Common access helpers are also used for reads and cannot simply become blanket write blockers. |
| Status projection | `backend/src/domain/project-status.ts` can present Procurement as the next action after design approval. A separate Client design acknowledgement also exists and must retain its own meaning. |
| Immutable design source | `backend/src/models/DesignPlanReviewRound.ts` contains review ID, design version, scope revision, submitted revisions, layout requirements, attachment hashes, plan manifests, and Client decision. `Estimate` carries current design status, version, designer and lifecycle version. |
| Assignment | `project-workflow.service.ts` uses `Estimate.designPlanDesignerId`; V3 assignment is aligned with the project's primary designer. Assistant access to a project is not authority to sign for its responsible designer. |
| Existing handoff UI | `backend/src/services/designer-handoff.service.ts` and `frontend/src/features/workflow/DesignerHandoff.tsx` support designer introduction/key collection. They are a different workflow and must not be repurposed as post-design approval. |
| Consumers | Web Design tasks/uploads/workflow and Procurement views consume this state. Native mobile also has Design tasks, API commands and workflow projections under `mobile/src/features/design-plans/`. |

## Scope and non-goals

In scope:

- A distinct, authenticated designer-signoff action and immutable record tied to the approved design source.
- Server-derived signoff/readiness state in Design, project workflow, and Procurement consumers.
- Transactional enforcement across new Procurement business mutations and every handoff/activation path, including existing active projects and supported legacy workflows.
- Focused web and existing mobile consumer changes, audit history, retry safety and regression coverage.

Not in scope:

- Changing how Clients approve designs, requiring both layout types for projects whose configured requirements differ, or replacing existing Client acknowledgements.
- Rebuilding Design uploads, key collection, Procurement tabs, P1/P2/P3 progress updates, payment rules, or project completion signoff.
- Digital signature providers, drawn signatures, new email campaigns, new dependencies, or a visual redesign.
- Rewriting old approvals/orders/finance, automatically signing historical work, starting the backend server, deployment, production mutation, or executing a migration.

## Recommended approach and alternatives

**Recommended: an independent immutable signoff record with shared server-side readiness.** Keep `designPlanStatus: approved` as the Client decision. Derive the separate pending/signed/stale state from current approved evidence and signoff history. This supports existing projects without falsifying their approval or handoff history, and allows every mutation family to use the same rule.

An alternative is to add another value to the Client design approval status or reuse the quotation handoff actor as the signer. That would conflate separate actors and decisions, misclassify existing history, and require unrelated consumers to reinterpret `approved`. Do not use that approach.

## Workflow and readiness

1. The Client approves the currently required design artifacts through the existing portal or established Admin proof workflow. That decision remains immutable and commits successfully even when designer signoff is absent.
2. The project presents **Awaiting designer signoff** with the responsible designer and approved version. Procurement reads remain available, but new Procurement actions are blocked.
3. The assigned responsible designer reviews the approved source, confirms readiness, and selects **Sign off design**. A required confirmation states that the Client-approved design is ready for Procurement; a note is optional and bounded.
4. The server validates identity, assignment, current approval, required layouts, source versions and request freshness. It records the signature and audit atomically.
5. If all existing commercial/source prerequisites are satisfied, the same transaction performs the normal handoff/release effects exactly once. Otherwise the signature remains recorded and the UI names the remaining prerequisite. A later valid prerequisite completion may release the project using that still-current signature.
6. Design changes, a new design review/version, or changed design requirements/scope make the previous signature historical. The current approved source needs a new signoff. Pending/new/rejected/withdrawn designs cannot be signed.

Signing attests to the approved design, not to payment receipt or a replacement financial approval. V2 can therefore record the signature after Client design approval while final quotation approval is still pending. The subsequent release checks both independently.

A quotation change may retain the signature only when the existing quotation/design resolver positively proves the same approved design round, version, scope and required artifacts remain applicable. The release record binds the current quotation approval. A changed scope, inconsistent binding or unavailable source blocks release and requires reconciliation; never silently copy a signature onto a different design.

For projects already active, valid signoff unlocks future actions without resetting `actualStartAt`, original deadlines, review rounds, issued orders or financial history. Completed projects retain their existing read-only restrictions. An existing reopening/correction path that would resume Procurement is also subject to this gate.

## Immutable data and API contract

Introduce a separate design-signoff persistence model in the established direct-Mongoose workflow boundary. Use a stable ID and immutable fields:

- Project and estimate IDs; approved Design review-round ID and design-plan version.
- Design scope revision and requirements/source fingerprint when applicable. Capture the approved layout and manifest/attachment source identity using the existing immutable review evidence. Missing legacy optional fields are not invented.
- Responsible designer ID, assignment source/version at signing, signer identity and name snapshot, server timestamp.
- The declaration version, optional note, idempotency key and payload digest.
- Applicable approval lineage available at signing, while the handoff record separately binds the effective quotation approval at release.

Uniqueness and command replay must prevent duplicate signatures for the same effective source and duplicate handoff/audit/task effects. Never update a historical signature to point at new artifacts. Existing `QuotationDesignHandoff` records remain unchanged; new handoffs must reference the effective signoff. For an already-handed-over binding, the separately stored signoff supplies the new gate evidence without rewriting the old handoff actor/time.

Expose a typed server-derived projection through the existing Design/workflow/Procurement DTOs. It includes signoff state, approved source identity, responsible designer, current signature summary, `canSignOff`, and structured blockers. Use states equivalent to `awaiting_client_approval`, `awaiting_designer_signoff`, `signed_off`, `stale`, and `source_issue`. Procurement readiness must not be inferred solely from project status or `designPlanStatus` in either client.

Add a project-scoped mutation, provisionally `POST /projects/:projectId/design-plan/signoff`, using runtime schema validation. It accepts expected review/version/lifecycle/assignment source, explicit confirmation, optional note and idempotency key. Derive the actor and timestamp on the server. Register the operation, permission policy and OpenAPI inventory together.

Conflict responses distinguish missing approval, pending signoff, stale source and assignment change without disclosing another project's data. Authorization failure precedes disclosure of source/signoff details. Exact authorized retries return the recorded result; mismatched reuse of a key is a conflict. A stale response never causes the client to manufacture success.

## Permission matrix

| Actor | View signoff state | Sign | Procurement actions |
| --- | --- | --- | --- |
| Current responsible assigned Designer | Within existing project access | Yes, after current Client design approval | No new Procurement permission |
| Assistant or another Designer | Only within existing access | No | No new permission |
| Client | Existing authorized project summary | No | No new permission |
| Procurement / Finance Head | Within existing scoped access | No | Existing permitted operations only after valid signoff |
| Admin / Super Admin | Existing operation-specific read access | No impersonation or bypass | Existing permitted operations only after valid signoff |

Assignment changes before signing are revalidated transactionally. Use the established assignment/reconciliation workflow when no valid responsible designer exists. Changing assignment does not rewrite or erase a previously valid signature for an unchanged design; its original signer remains visible. A new or changed design must be signed by its current responsible designer.

## Procurement enforcement boundary

Enforce in the service transaction after project authorization and legitimate exact-command replay handling, before any new business write, external invitation dispatch, or file persistence. Reuse a common readiness resolver and appropriate project/source write fences; an HTTP-only guard is insufficient for internal and alternative entry points.

| Operation family | Behavior without a current signoff |
| --- | --- |
| Read lists/details, historical records, authorized files and mutation previews that have no side effects | Allowed with the gate status visible; existing access controls remain in force |
| Item/basket preparation, source reconciliation and project pricing changes in Procurement | Block new mutations |
| Enquiries, invitations/resends, bids/counteroffers, awards, approvals and work/purchase-order preparation or issue | Block new business mutations, including alternate issue routes and public/vendor submissions that would advance a new purchasing decision |
| Procurement lifecycle setup, P1/P2/P3 checks, inspections, findings, evidence uploads, delivery/handover/readiness and project signoff submission | Block new mutations |
| Procurement payment dates, authorizations, transaction recording/reversal and applicable Finance/Admin/Super Admin counterparts | Block new mutations; preserve balances, obligations and transaction history |
| Procurement task status changes and activation through Client/quotation approval paths | Cannot bypass the gate; valid approval still commits and leaves release pending |
| Exact successful-command replay | Return the existing result under current authorization without repeating effects or creating a new action |
| Due-date monitoring and alerts for existing obligations | Continue; a missing signoff must not hide overdue payments or inspections |
| Vendor execution evidence for already issued work and unrelated Finance/Client/Design operations | Retain existing behavior; this gate does not cancel issued work or change independent obligations |

The task plan must enumerate actual mutation entry points against this matrix, including service calls outside normal Procurement routes. Read-access helpers must stay usable for historical viewing. Gate evidence uploads before durable storage; preserve existing compensating cleanup for any later failure.

## Transactions, side effects and history

- Fence design/source and assignment changes against signing and downstream mutations. A concurrent scope/approval/assignment change either wins with a clear conflict or the valid transaction wins; no stale signature may release a newer design.
- Move release-causing downstream effects out of unconditional Client approval. Simply adding a throwing assertion to the existing activation call would roll back Client approval and is prohibited.
- Keep finance baseline synchronization associated with legitimate quotation approval. Delay only handoff/execution-opening effects that require signoff; do not alter approved money values or replay ledger entries.
- Existing preparation tasks can remain stored and readable, but their descriptions/status projections and mutations must respect the gate. Generate new downstream tasks deterministically when release actually occurs.
- Preserve separate Client approval, designer signoff and Procurement handoff actors/times in the audit trail. Use an explicit signoff audit action and safe source identifiers without file contents or tokens.
- Show the pending Designer action through existing task/dashboard mechanisms. No new external email delivery is required. Existing downstream notification/task effects must occur once and only after actual release.

## User experience

Extend existing Design screens rather than add another top-level section. Following Client approval, show the approved version/artifacts and a compact **Designer signoff** section. Only the responsible designer sees an enabled signoff action. Show the Client decision and designer signature as separate dated events.

For other authorized roles, show who must sign and the next action. Procurement shows **Awaiting designer signoff** with a link to the project Design section when permitted. Blocked controls explain the same reason returned by the server. Signed projects show signer and timestamp; stale signatures remain visible as history with a clear current blocker.

After signing, refresh affected Design tasks, estimate/project workflow, Procurement readiness and relevant dashboard queries. Handle pending, failed, uncertain-result/retry, stale-source, empty, permission-denied and source-reconciliation states. Preserve user notes across recoverable failures and prevent duplicate submission. Readiness-load failures must never enable mutations optimistically.

Align the existing mobile Design/workflow consumers with the contract and provide the same responsible-designer action in their existing workspace. Scope is compatibility and the new control, not native redesign. Web controls must support keyboard access, accessible confirmation/error text and narrow screens using established styles.

## Compatibility, rollout and rollback

No signature backfill or grandfathering is allowed. Missing signoff reads as pending for existing approved designs, even when an older handoff exists. Valid legacy review records can be signed using their supported immutable evidence; irreconcilable sources receive an explicit source/assignment repair blocker through existing workflows.

Additive schema and DTO fields preserve approval histories. If a repository abstraction is changed during implementation, keep its memory/Mongo implementations aligned; otherwise preserve the established direct-Mongoose path. Schema/index and rollout considerations must be documented in the plan. Do not execute production index changes, backfills, seeds or write migrations as part of local implementation.

Deploy backend enforcement with compatible clients so stale clients cannot bypass the rule. Local work does not authorize deployment. A future rollback must retain signature/audit data and issued artifacts; reverting the enforcement code would reopen the old workflow and therefore requires an explicit operational decision, not silent deletion of new records.

## Risks and mitigations

- **Existing projects pause at their next action:** intentional user-selected policy, including payment recording. Make pending signoff prominent and keep reads and overdue alerts available.
- **Client approval rollback:** split approval recording from conditional release and test both Client and Admin-proof paths plus quotation-triggered activation.
- **Incomplete enforcement:** inventory mutation families and alternative endpoints; verify role-specific paths and service-level calls, not just disabled buttons.
- **Duplicate/racing release:** use source/assignment CAS, transaction fences, uniqueness and idempotent task/audit generation; test on a replica set.
- **Legacy source gaps:** expose reconciliation blockers rather than invent source versions, signatures or Client approvals.
- **Unnecessary invalidation:** distinguish changed design evidence from a quotation change that the existing resolver proves leaves that design applicable.
- **Cross-project disclosure:** authorize before projection and use asymmetric projects/designers in tests.

## Acceptance criteria and verification

| ID | Required outcome | Verification evidence required during implementation |
| --- | --- | --- |
| AC1 | Current required 2D/3D Client approvals commit independently and produce awaiting-designer state. | Client portal and Admin-proof service/route regressions; required-layout variants; no activation/task-release effects before signoff. |
| AC2 | Only the currently responsible assigned Designer can sign the approved source. | Different projects/designers, assistant, Client, Procurement, Admin and Super Admin authorization cases; inactive/changed assignment and stale request tests. |
| AC3 | Signature history is immutable, source-bound and retry-safe. | Schema/service tests and replica-set duplicate/concurrent key/source/assignment scenarios; one signature and one set of release effects. |
| AC4 | Handoff occurs only with valid signoff and existing quotation/source prerequisites. | V3, V2 ordering and supported legacy paths; quotation-triggered activation; price-only unchanged-source and changed-scope cases. |
| AC5 | Every new Procurement mutation obeys the policy, including already-active projects and alternate roles/routes. | An explicit operation inventory with focused service/route tests per family, including orders, lifecycle, payment recording and evidence; replay and read exceptions verified. |
| AC6 | Existing orders, financial history, original dates, approvals and alerts remain intact. | Before/after assertions for a project with issued work and payment history; no duplicate tasks/finance effects; overdue scheduler remains functional. |
| AC7 | Revisions invalidate effective signoff without altering history; no initial-payment gate returns. | Scope/design/requirements reapproval tests, missing-source tests, and existing work-order readiness regressions. |
| AC8 | Web Design and Procurement show accurate actions, state, signer and blockers. | Rendered interaction/accessibility checks for responsible and read-only roles; success, pending, stale, error and narrow/wide layouts; mutation invalidation tests. |
| AC9 | Mobile consumers expose matching signoff behavior without unsafe retries or stale enabled actions. | Focused mobile API/model/rendered interaction tests and applicable typecheck/build checks using existing scripts. |
| AC10 | API inventory and integrated application remain consistent. | Route-operation/OpenAPI checks, focused regressions, backend/frontend typecheck/tests/build as proportionate to shared workflow risk, and `git diff --check`. No lint claim without a real lint command. |

Transactional validation must use a Mongo replica set; do not weaken transaction semantics for tests. Respect the user's stopped-backend preference: do not restart the application backend merely for this specification or later local checks. Use test-managed services and rendered fixtures where practical; report any integration or device checks that cannot be run.

## Assumptions and open decisions

- “Designer” means the currently responsible design-plan Designer, not any assistant and not an Admin acting on their behalf.
- “2D/3D approval” means the layouts required by the project's existing configured Design requirements.
- The confirmed “next Procurement action” policy includes new lifecycle/payment writes as defined above; it does not cancel issued work or disable monitoring.
- No further product decision is needed to review this specification. Detailed operation inventory, file ownership and dependency ordering belong in the separate task plan after approval.

## Approval boundary

This document is the specification only. The repository's `AGENTS.md` requires its approval before creating the separate task plan, then task-plan approval and an execution-mode selection before implementation.
