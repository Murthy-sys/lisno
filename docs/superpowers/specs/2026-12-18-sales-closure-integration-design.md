# Sales workflow and vendor closure, slides 8–13

18 December 2026 · Proposed extension to [Sales workflow continuity](2026-12-18-sales-workflow-continuity-design.md)

## Goal and limits

Keep valid projects usable when one project has invalid evidence. Connect lead ownership, case study selection, survey delivery and final vendor closure to the existing Sales workflow. Keep the current stages, roles, source records, financial calculations and approval checks.

Exclude Configuration and Material Configuration across every role, including their tabs, navigation, code, permissions, APIs, settings, catalogues and stored data. Never open them or write their data, even in fixture setup. Preserve unrelated work. No historical import, AI assistance, deployment, real customer contact, real payments or production mutation.

## Current evidence and acceptance criteria

### AC1. Isolate blocked completion records

ProjectCompletionService.queue awaits each summary in one transaction. Missing approval dates in two dummy estimates previously caused FINANCE_STATE_INVALID for the entire queue. Repairing the records restored the page but left that failure mode intact.

Return a safe blocked entry for a known project-specific finance or approval integrity error. Show project identity, a readable reason and retry action. Preserve pagination, totals, stable ordering and the other projects' actions. Use isolated reads if a failed transaction cannot continue. Propagate authorization, infrastructure and unexpected failures. Never invent financial values. Keep summary, scope mutations and final closure strict and revalidate evidence on every write. Test mixed valid and invalid records, all blocked, recovery after repair, stale decisions and denied access.

### AC2. Strict case study matching

The candidate query in backend/src/routes/case-studies.ts currently sorts broader results after local matches and limits the result to three. Tier filtering is optional.

Require an eligible completed project, Ready study, both photos, explicit consent, same normalized BHK, known budget within the existing 20% tolerance and matching tier. Require the same builder project, same locality or explicitly recorded nearby locality within the relevant city. Exclude conflicting cities. Prompt for missing matching inputs and show fewer than three when appropriate. Rank exact matches first. Apply the same rules to list suggestions, detail, preview and share creation. Preserve link authorization, withdrawal and open logging. Verify the budget boundaries, distant results, missing fields, insufficient supply and revoked consent.

### AC3. Automatic survey delivery

Client design signoff records salesSurveyVersion and owner. The portal displays the two questions. A dedicated outbound invitation has not been verified.

Reuse an existing notification if available. When current client design signoff makes the survey eligible, issue one client notification linked to the authenticated project survey. Use the existing permitted delivery transport and honor pauses. Persist retryable delivery evidence without blocking approval. Prevent duplicate invitations on retries, suppress stale or answered surveys, and exclude unrelated recipients. Preserve the two ratings, one submission and report calculations. Verify a failed send and retry with local capture only. No Sales-triggered sends or public survey tokens.

### AC4. Connect reassignment to real ownership changes

Initiation stores the Sales owner. Reports consume dated events, but prior QA inserted assignment history directly. No lead reassignment action was found in the Sales services or routes.

Proposed authority is Super Admin only, using existing assignment controls where available and a scoped action otherwise. Require active eligible Sales recipients, explicit confirmation, a reason and a stale-owner check. Keep the initiation form unchanged. Transfer live responsibility transactionally across the lead, linked project, applicable estimate, outstanding tasks and derived access. Reject inconsistent or unsupported transfers without partial changes. Preserve historical approvals, actual actors, win-time owner and audit records. Capture old and new owner, actor, project, lead, effective time and retry key. Refresh affected views and enforce access server-side. Test an older lead, A to B to A, duplicate submission, concurrent reassignment, former-owner access, employee filters and distinct team totals. Do not decide bonus entitlement.

### AC5. Verify vendor procurement closure

QA Cedar Survey used externally fulfilled scope. Vendor-backed closure remains unproven in the browser. Use a distinct local dummy project with a real application-level vendor order and matched approval lineage. Prepare synthetic prerequisites only in isolated local storage. Reuse existing approved references. Avoid fixture helpers that write protected catalogue data.

Demonstrate a blocked state, vendor work and verification, required procurement evidence and readiness, PM case study, site handoff, client acceptance and Super Admin closure. Preserve all applicable controls and show the unresolved blocker if a prerequisite is missing. No scope exception, authority change, forced completion or manual final decision record. Verify one persisted decision with the relevant readiness, review and study references, end date, removal from the active queue and completed status after reload. Verify eligible Sales recommendations afterwards. Fix defects specific to this path within these limits.

## Contracts, safety and verification

Keep API changes additive where possible. Update validation, role enforcement, shared types, API documentation, UI and cache invalidation together. Protect notification and ownership records with stable event keys, bounded queries and transactions. Keep legacy records readable. Expose no recipient secrets or raw financial errors. Preserve durable history on rollback.

Capture dirty paths, protected hashes and baseline failures. Run focused domain, Mongo transaction, concurrency, role, UI and regression tests, typechecks, builds and local release verification. Walk through all five criteria slowly in the visible Codex browser only, pausing at consequential actions and outcomes. Distinguish seeded evidence, live actions and automated checks. Compare protected hashes afterwards.

## Deferred decisions

Leave the pool amount and setter, bonus beneficiary after reassignment, payment authority, unanswered survey compensation, sharing after refused consent and design handover scoring unresolved. Keep denied consent private. The proposed assignment permission affects operational ownership only.
