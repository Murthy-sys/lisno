# Sales workflow continuity | Slides 8–13

18 December 2026 · Awaiting plan approval · Implementation pending

[Approved specification and acceptance criteria](../specs/2026-12-18-sales-workflow-continuity-design.md)

## Outcome and limits

Carry dated evidence from initiation through closure so Sales sees consistent health, suggestions, conversion, performance and ledger records. Publication, the next activity, a later stage, a generic receipt and the current owner each leave gaps in that evidence. Capture facts at their existing authorized sources and reuse them in downstream calculations.

Exclude Configuration and Material Configuration in every role, including their navigation, descendants, styles, permissions, APIs, settings, records and calculations. Never open either tab. Leave the PM double-click issue and Module 2 outside scope.

Keep all six decisions pending. Do not define the bonus pool or setter, reassignment beneficiary, payment authority, unanswered-survey compensation, sharing after declined consent or design handover scoring. Keep existing restrictions. No actual payments, paid-state changes, external messages, production access, backfill or deployment.

## Sequence and ownership

### T0 · Establish baseline and evidence contracts | AC1–AC6

Integration owner first. Record dirty and untracked paths, relevant diffs, protected hashes, shared grants and baseline failures. Trace publication, portal eligibility, activity creation, stage changes, receipt verification and every owner write. Identify transaction boundaries and retry keys. Publish the working brief before implementation.

Reserve shared types, indexes, repositories, lead.service, lead-stage-history, sales-performance, health orchestration, route registration, authorization manifests, API docs and shared UI for integration. Define additive validated event fields, time boundaries, missing evidence states and bounded reads. Preserve legacy data and permissions. Assign each dirty target to one owner after reviewing its diff.

### T1 · Estimate availability | AC1

Estimate owner after T0. In estimate-publication, estimate-delivery and review evidence, record the earliest confirmed delivery or verified portal availability for each exact published version and linked client. Keep channel timestamps separate. Make retries idempotent and reconcile delivery results after interruption. Expose the evidence to T2 and T6.

Verify queued, disabled and failed mail alone give no credit, portal-only access qualifies without an open, and retries preserve time. Cover supersession, withdrawal, missing history and publication before the reporting interval.

### T2 · Promised actions | AC2

Activity owner after T0. Preserve initiation and subsequent promises with immutable IDs, type and deadline. Build one evaluator for health and process scoring against the T0 contract. Match each qualifying event once in India time. Integrate real send evidence after T1.

Test pending, overdue, late, met and unknown outcomes, wrong types, call attempts, completed visits and meetings, passive opens and system tasks. Preserve the first-call working-hours rule and existing weights.

### T3 · Funnel | AC3

Benchmark owner after T0. In lead-benchmarks use ordered recorded transitions. Count distinct eligible leads per source and direct destination pair. Report skips separately and label ambiguous history outside the denominator. Preserve backward history.

Test direct, skipped, repeated, reversed, partial and same-date sequences. Check the five-record threshold, source and budget reporting, loss patterns and won/lost medians. Separate dummy coverage from validation with genuine historical deals.

### T4 · Closing evidence | AC4

Receipt owner after T0. Extend ClientSignoffPaymentReceipt, authorized signoff verification, its form and sales-ledger. Explicitly classify booking advances where supported. Match a verified advance to the applicable signed agreement, project and client. Show references, dates and missing or conflicting evidence.

Test pending, rejected, legacy, unrelated, superseded, duplicate and valid receipts. Check unauthorized requests fail and allocation, balances, agreement checks and bonus state remain unchanged.

### T5 · Ownership history | AC6

Integration owner after T0. Capture initial, changed and removed ownership on existing authorized paths. Store actor, effective time, lead/project, prior and new owner and stable retry key in the same transaction. Preserve win-time owner and actual action actor. Introduce no reassignment operation.

Test unassigned starts, old leads newly assigned, A to B to A, retries and period boundaries. Verify missing history remains unknown and former owners cannot access restricted data.

### T6 · Connect calculations and refresh | AC1–AC6

Integration owner after T1–T5. Wire qualifying sends into five-day silence, first completed visit to first estimate within 72 hours, and interval counts and value using the latest qualifying version per estimate. Test exact boundaries, revised estimates, reached, asked-for-time and no-answer replies. Reconcile personal and team reports using event-time ownership, once per employee per lead and deduplicated team totals. Use current ownership for access and live health.

Use the shared promise evaluator in health and process scoring. Recalculate from updated transactional state on manual and automatic transitions, same-stage sends and replies. Clear unscored stages, retain scheduled checks and invalidate views after success. Compare persisted and displayed results on publication, failure, retry, approval, loss and supported reopening. Test rollback, continuous red periods and duplicate alert prevention.

Align list, detail, Quick review, funnel, reports and ledger. Distinguish portal access from email status. Complete contract, API and authorization checks. Compare protected paths and grants before browser testing.

T1 through T5 can run concurrently only after T0 with disjoint files and tests. Integration owns overlapping edits. In inline mode run sequentially. T6, T7 and T8 run in order.

### T7 · Automated verification | AC1–AC6

Integration owner. Run domain, Mongo transaction, retry, authorization, reporting and UI tests, typechecks, available lint, normal frontend and backend builds and node scripts/release.mjs verify-local. Check query bounds and existing records. Compare failures to baseline and rerun affected checks after fixes. Preserve audit history on rollback and exclude sensitive payloads from logs.

### T8 · Visible walkthrough and final review | AC1–AC6

Use only the visible Codex browser. Verify isolated local database, dummy identities, local file storage and non-delivering mail before writes. Announce each checkpoint, pause after actions and leave results visible. Track one project ID across roles.

1. Initiate as Sales, upload a dummy floor plan, record the first call, promised action and completed visit. Check health and earlier alerts with controlled timestamps.
2. Publish an estimate, show channel evidence, check the 72-hour result, five-day suggestion and reply. Compare list, detail and Quick review.
3. Follow approval and win, signed agreement and authorized dummy receipt verification. Inspect ledger before and after qualification.
4. Follow client design approval, survey, PM study and closure. Check personal and team reports and match the completed study to a second eligible lead.
5. Use separate dummy branches for failed delivery and retry, skipped stages, wrong activity, delayed or changed ownership and loss. Never bypass role controls.

Inspect browser errors and failed requests. Recheck protected hashes, grants and final diff. Report each criterion with observed evidence, distinguishing prepared timestamps and fixtures, live actions, automated checks and blocked paths. Keep genuine historical validation outstanding until qualifying records exist.
