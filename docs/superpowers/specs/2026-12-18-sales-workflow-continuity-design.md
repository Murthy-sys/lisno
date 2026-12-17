# Sales workflow continuity for slides 8–13

18 December 2026 · Proposed amendment to the [remaining gaps specification](2026-12-18-sales-remaining-gaps-design.md)

## Outcome and scope

Use the same dated evidence across lead health, recommendations, conversion, compliance, performance and the read-only ledger. Cover only the six requested technical gaps. Follow the inputs from slides 1–7 and preserve unrelated features. The existing case studies, survey, role checks and final completion requirements remain in effect.

Keep Configuration and Material Configuration untouched in every role. Exclude their UI, navigation, routes, styles, permissions, APIs, calculations, settings and data. Do not open those tabs for verification. No PM navigation fix, Module 2 expansion, real payments, external messages, production data, historical backfill or deployment.

## Evidence and acceptance criteria

### AC1. Estimate sending and follow-up timing

Estimate publication creates a queued review and changes stage. Sales reporting currently uses review creation time and the no-reply rule uses stage entry. Neither alone proves that the client could receive the estimate.

Record the first qualifying time per published estimate version. Use a confirmed successful delivery or verified availability of that exact published version to the linked client through the existing portal access rules, whichever came first. Do not require the client to open it. A queued, failed or disabled email alone never qualifies. Preserve the distinction between portal availability and email delivery in the UI. Keep current publication, approval and retry rights.

Use this evidence for the five-day silence suggestion, the first estimate within 72 hours of the first completed visit and estimates sent count and value. A newer qualifying version starts a new silence window. A retry of the same version does not. Count unique estimates using the latest qualifying version within the selected interval. Include delivery in the reporting interval even if publication was earlier. Handle reached and asked-for-time replies, no answer, superseded versions, access withdrawal, failed delivery, retries and missing historical evidence. Keep list, detail and Quick review aligned.

### AC2. Next-action compliance

Lead health and process scoring currently use the next chronological activity. The original initiation deadline can disappear from health calculations after the first activity. Preserve the initial promised type and deadline, then subsequent promises, with immutable event IDs. Use one shared evaluator in both calculations.

Match by promised type and deadline in India time. A call cannot satisfy a site visit. A documented call attempt counts as a call, while a visit or meeting requires evidence it occurred. Use qualified sending evidence for send-estimate actions. An unrelated activity cannot erase an outstanding promise. Do not count an activity twice. Keep overdue, pending, late, met and insufficient evidence distinct. Preserve the separate first-call working-hours SLA and existing score weights. Passive link opens and system-only tasks never earn Sales compliance credit.

### AC3. Actual stage transitions

The current funnel counts any later stage as reaching the next named stage. Use recorded transitions for live leads. Show eligible leads that entered each source stage, those that actually reached the specified destination directly, and skips separately. Count distinct leads once per stage pair, including re-entry. Preserve the history of backward moves. Historical rows cannot prove an unrecorded intermediate visit. Exclude ambiguous transitions from the measured denominator and label insufficient evidence. Keep the five-record minimum, source and budget conversion, loss patterns and won/lost medians intact. Test direct, skipped, repeated, reversed, partial and same-date histories.

### AC4. Booking advance evidence

The existing receipt verifier records a status and amount without a reliable booking-purpose discriminator. The ledger therefore always shows unavailable. Add an explicit booking advance classification at the existing authorized receipt verification step where supported. Keep other receipts and legacy unclassified records distinct. Do not infer purpose from amount, order, schedule or uploaded proof. Preserve payment allocation, balance, verification authority and existing agreement checks.

Require a valid signed agreement and a verified booking advance tied to the same project, client and applicable agreement before showing closing evidence satisfied. Show outstanding or unavailable evidence when either is missing, conflicting or superseded. Retain receipt and agreement references and dates. Prevent reuse across projects and duplicate credit on retries. No pool, entitlement, paid-state mutation or money movement. Test pending, rejected, unrelated, stale, duplicate and verified records.

### AC5. Immediate health consistency

The workflow stage helper presently clears health for unscored stages but defers scored-stage updates. Route manual and automatic transitions through consistent health calculation using the transaction's updated state, existing working hours and benchmark facts. Refresh after qualifying sends and replies, including same-stage revisions. Invalidate affected views after success. Avoid duplicate history, resets of continuous red periods and duplicate alerts on retries. Keep scheduled time-based recalculation. Verify immediate persisted and displayed results after publication, failed and retried delivery, approval, loss and any supported reopening. A rollback must leave neither a new score nor a transition behind.

### AC6. Assignment history and attribution

Reporting currently derives assignment from initiation or lead creation. Workflow stage writes can omit the Sales owner. Capture initial ownership, assignment changes and unassignment at the authorized source of change with actor, effective time, lead/project, previous and new owner, and stable deduplication key. Trace all existing write paths before introducing any new operation. Do not grant new reassignment privileges or introduce a separate reassignment workflow.

Use ownership at the event time for reporting and current ownership for live health and personal access. Attribute actual actions to their recorded actor under existing rules. Preserve recorded win-time ownership. Count a lead once per employee during a reporting period, deduplicate team totals, and include old leads assigned during that period. Flag missing evidence instead of reconstructing ownership from the current record. Never give a former owner access to restricted records. Test initial unassigned leads, later assignments, A to B to A, retry, period boundaries and team-filter parity. Keep reassigned bonus entitlement pending.

## Shared contracts and safeguards

Use additive validated fields and indexed, bounded reads. Update shared TypeScript contracts, authorization manifests when needed, API documentation and UI labels together. Keep old records readable. Newly recorded events must be transactionally consistent or recoverable through an idempotent delivery result. Preserve audit lineage without client text, financial proofs or credentials in logs. Distinguish missing evidence from failed performance. Rollback must preserve event history, financial records and existing access boundaries.

## Six unresolved business decisions

Leave the bonus pool and its setter, beneficiary after reassignment, bonus payment authority, unanswered survey compensation, sharing after refused consent and design handover scoring unresolved. Technical verification of booking receipts confers no bonus payment authority.

## Verification

Capture the initial dirty worktree, protected hashes and baseline failures. Exercise domain boundaries, Mongo transactions, retries, authorization, reporting reconciliation, UI, builds, typechecks and local release verification. Compare protected files and shared grants without opening either tab.

Use only the visible Codex browser for the live walkthrough, pausing between major actions. Use isolated local dummy accounts, local storage and a non-delivering mail transport. Trace one identifiable project from Sales initiation, first call, promised action and completed site visit through estimation, delivery or portal access, approval, won status, agreement and receipt, client design approval, survey, PM study and final closure. Show its evidence in personal and team views and match the completed study to a second eligible dummy lead. Exercise failed delivery, skipped stages, wrong activity type, delayed or changed assignment and loss on separate dummy branches. Use controlled test timestamps for elapsed deadlines. Distinguish browser actions from prepared fixtures and automated-only checks. Report unavailable paths and failures without bypassing approval controls or modifying production data.
