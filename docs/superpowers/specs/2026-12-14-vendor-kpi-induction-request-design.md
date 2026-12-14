# Combined vendor KPI and induction onboarding

Date: 2026-12-14
Status: Approved by user on 2026-12-14
Classification: Substantial; email, public token access, activation and cross-client workflow.

## Goal

After adding a vendor, Procurement requests the vendor's KPI self-assessment and induction in one email. The vendor submits both. Procurement records its KPI score and reviews and approves the induction checklist. Only then is the vendor Active and valid for new work, subject to existing lifecycle and operational restrictions.

## Current behavior and evidence

- `backend/src/services/vendor-kpi.service.ts` independently prepares and sends KPI requests, consumes a one-time token on vendor submission, and stores Procurement ratings separately. It prevents another KPI request once the current self-assessment exists.
- `backend/src/services/vendor-induction.service.ts` already supports a standard checklist, questionnaire snapshots, vendor submission and attachments, internal verification, approval, rejection, requests for changes and reopening. Requests currently use a separate email transport call. Standard-checklist requests can prepare the questionnaire without manual publishing.
- `backend/src/domain/vendor-readiness.ts` currently makes a lifecycle-active vendor effectively Active when vendor self-KPI and Procurement KPI are complete. It ignores induction approval for activation.
- `backend/src/services/vendor-readiness.service.ts` already supplies induction approval alongside KPI and profile gates. `vendor-induction-read.ts` preserves review history and separately enforces induction at award/work-order boundaries.
- `frontend/src/features/procurement/VendorKpiStaffPage.tsx` has separate KPI request and induction surfaces; its activation copy explicitly says induction is tracked separately. `VendorInductionStaffPanel.tsx` already renders Procurement's verification checklist.
- `mobile/src/features/procurement/VendorKpiStaffScreen.tsx` is another consumer of this workflow and must remain consistent.
- `backend/src/services/vendor-login-access.ts` and `procurement-basket-vendor-eligibility.service.ts` consume effective activation. The changed rule therefore affects access eligibility and selection, not just a status label.
- Initial `git status --short` was clean. No product code changed during specification discovery.

## Recommended design and scope

Reuse the existing KPI and induction forms, assessments, questionnaire snapshots and immutable review records. Add backend orchestration for a single combined request and a single email containing two clearly labelled secure links: “Complete KPI self-assessment” and “Complete vendor induction”. Independent submission means completing one form does not consume the other link.

A single combined public form is an alternative, but would require a wider rewrite of attachment handling, token consumption and resumability. Two links in one email satisfy the requested workflow while retaining established behavior.

Scope includes backend request orchestration and delivery, shared API contracts, authorization/OpenAPI alignment, effective activation, web and mobile Procurement controls/status copy, email templates, and focused regression coverage. Keep the established visual design.

Non-goals: new KPI rubrics or score thresholds; new checklist content or banking collection; merging the two submissions into one document; replacing existing work-order/award gates; redesigning the vendor directory; changing allocation caps or profile/address-verification rules; deployment or live email/migration execution.

## Functional requirements

1. Replace the normal KPI request action with “Request KPI and induction”. One action sends one email describing both requirements to the saved vendor profile email. Both execution vendors and suppliers are supported.
2. For a new vendor, prepare both pending requests atomically. Use the existing standard induction checklist by default. Preserve an existing applicable published custom questionnaire, its snapshot and its established review behavior rather than silently replacing it.
3. The email includes both outstanding forms and their expiry information. A completed requirement is identified as completed, without creating a replacement request or invalidating its history. An approved induction must never be reopened as a side effect of requesting KPI.
4. A vendor with KPI already submitted but induction missing can still receive an induction-completion email from the same onboarding action. A submitted induction awaiting review is retained; it must not be overwritten by a generic resend. Rejection/changes-requested follow the existing reasoned correction flow. If all vendor submissions are complete, show the outstanding Procurement actions instead of a resend action.
5. Procurement can save its score and review induction using the existing separate controls. Present the intended sequence clearly: vendor submissions, Procurement KPI rating, Procurement induction verification. Saving a score alone never activates a vendor missing induction approval.
6. Activation becomes: lifecycle Active AND current vendor self-KPI submitted AND current Procurement KPI rated AND current induction approved. Otherwise a lifecycle-active vendor is Under Review. Inactive and Archived overrides remain authoritative. “Valid vendor” uses this existing effective status; do not add a second independently writable validity flag.
7. Reopened, rejected or changes-requested induction cannot satisfy activation. Preserve applicable existing approvals and all historical submissions/reviews. Profile completeness and physical verification remain separately tracked and preserve their existing allocation effects.
8. Update status explanations, request/resend eligibility, loading/error states and mutation invalidation in web and mobile. Directory, detail, selection and access views must converge on the same backend result after KPI or induction changes.

## Data, API and delivery contract

- Introduce durable correlation between the logical onboarding request and its KPI/induction child requests, including actor, vendor ID, idempotency identity, expected versions and safe delivery state. Retain the separate child token hashes and existing submission contracts. Do not persist raw links/tokens in audit or expose them in staff API responses.
- Prepare all required child requests and their correlation in one Mongo transaction; deliver the single email outside the transaction; finalize the participating request states together in a subsequent transaction. Do not implement this as two existing send methods called sequentially.
- Preflight disabled/unavailable delivery before creating tokens, requests or audit writes. Transport failure after preparation produces a safe failed state for the combined attempt, never apparent partial success. Preserve the existing expiry, cooldown, stale-pending recovery and fresh-token retry protections.
- Same-key retries must not produce a second email or duplicate records. Distinct simultaneous requests must be fenced by vendor/version checks. An expired or unconfirmed attempt must have an explicit safe retry path. External delivery cannot be made transactional with Mongo; never promise exactly-once receipt after an uncertain provider response.
- Preserve completed child submissions during resend, including when the other child remains outstanding. Do not silently invalidate a separate in-flight induction request; replace an eligible outstanding request explicitly under version/cooldown checks and surface that the prior link is superseded.
- Tokens retain vendor/type/email/version binding, independent expiry and single-use semantics. Public uploads continue using existing validation, scoped references and compensating cleanup.
- The combined operation requires authorization for every request type it creates. Keep Procurement and authorized Super Admin operation scopes, actor audit identity, runtime validation, route authorization registry and OpenAPI synchronized. Existing public links remain compatible until their normal expiry/supersession.
- Keep existing standalone induction correction/reopen paths. Existing KPI request entry points must delegate to the combined semantics so an older client cannot continue issuing a KPI-only onboarding request when induction is outstanding.

## Compatibility, rollout and risks

- Proposed default: the activation rule applies to all vendors, including existing vendors. A previously Active vendor lacking approved induction becomes Under Review on derived reads, without rewriting its stored lifecycle or historical documents. This is a deliberate eligibility change to satisfy the new validity requirement.
- Existing work orders, financial records, issued artifacts and historical approvals remain unchanged. Review all consumers of effective activation, especially login/access and new assignments, for this transition; preserve access needed for already-issued work under its existing authorization rules. Do not introduce blanket session revocation.
- No live backfill or auto-approval is authorized or needed for the derived rule. Any necessary additive model/index rollout must be documented in the later task plan; no destructive migration is in scope.
- Rollback must keep historical approvals and submissions intact. Disabling combined sending is safer than silently restoring KPI-only activation; any production rollback changing eligibility requires a separate operational decision.
- Principal risks: two independent delivery state machines drifting; retries invalidating completed work; stale reviews activating a vendor; older clients bypassing combined request semantics; stale frontend caches; and existing vendors losing eligibility unexpectedly. Cover these explicitly in verification.

## Assumptions and open decisions

- “Same email” means one email with two existing secure form links, not a mandatory single form or single Submit button.
- Existing checklist content and Procurement verification rules are the requested induction checklist.
- Existing approved induction remains valid until the established workflow invalidates/reopens it; a new KPI generation does not by itself revoke induction.
- Applying the gate to existing vendors is recommended over grandfathering, because grandfathering would retain Active vendors without verified induction. This compatibility decision is part of specification approval.
- No additional blocking product question is required under these assumptions. Exact additive schema and orchestration boundaries will be settled in the separate task plan after approval.

## Acceptance criteria and verification

1. A new vendor request produces exactly one mailer invocation containing both valid links; vendor submission of either form leaves the other usable. Cover execution and supplier vendors.
2. Every combination of the three activation gates is tested. Neither KPI completion alone nor induction approval alone activates a vendor. Inactive/Archived overrides survive all combinations.
3. Procurement checklist validation prevents incomplete approval; successful verification plus both KPI assessments activates the vendor. Reopening and requested changes remove eligibility without deleting history.
4. Disabled delivery produces no request/token/audit writes. Failed, successful, expired, stale-pending, duplicate, concurrent and retried combined requests have consistent correlated state, no duplicate submissions and no secret leakage. Use replica-set integration tests for transactional paths.
5. Existing KPI-only, induction-only, awaiting-review and already-approved vendors can finish remaining requirements without repeating completed work. Existing applicable public links and custom questionnaires remain supported.
6. Unauthorized identities cannot request/review or read another vendor's evidence. Verify with at least two different vendors and actors, including stale version and mismatched token cases.
7. Backend directory/detail/selection/access consumers agree on activation; web and mobile refresh affected queries after scoring and review. Already-issued work and historical amounts remain unchanged.
8. Rendered web/mobile checks cover request labels, delivery failure/retry, pending review, approval, keyboard access, accessible names and narrow layouts. Run relevant backend/frontend/mobile focused checks and applicable typechecks/builds, then `git diff --check`. Do not claim lint: the repository has no lint script.

## Workflow boundary

Only this specification is created at this gate. The repository requires specification approval before creating the separate task plan, then task-plan approval and an execution-mode choice before implementation. No code, tests, migration, production action or external message has been executed for this change.
