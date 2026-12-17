# Sales slides 8–13 | Remaining work

18 December 2026 · Plan awaiting approval · All implementation tasks pending

[Approved specification](../specs/2026-12-18-sales-remaining-gaps-design.md)

## Boundaries

Keep Configuration and Material Configuration untouched across all roles. Exclude both tabs, navigation entries, descendants, styles, APIs, permissions, settings, records and calculations. Do not open either tab during QA. Compare protected file hashes and shared route and grant definitions to the pre-work baseline. Stop and report any dependency that would require changing a protected area.

Leave six decisions pending. Do not set a pool or its setter, assign a bonus on reassignment, choose payment authority, decide compensation for unanswered surveys, share refused-consent projects even anonymously, or define handover evidence or its score. No money movement, paid-state writes, outbound customer contact, production changes, backfill or AI integration.

## Sequence and ownership

The integration owner controls shared contracts, repository interfaces, role and operation registries, application and route registration, OpenAPI, audit definitions and the final diff. Assign other owners only in parallel mode. Inline mode follows the same sequence. Run one parent phase at a time.

### T0. Establish baselines and contracts | AC1–AC4

Integration owner, first. Capture all dirty and untracked paths and relevant diffs, including the prior Sales implementation. Preserve these changes. Record baseline failures in the affected suites. Trace every final completion path, the authoritative booking receipt source, design approval versions, project ownership and lead history. Confirm active projects can reach the PM editor before enforcing closure.

Define shared types for lead comparisons, study readiness and nearby evidence, share lifecycle and opens, and permission-scoped project ledger rows. Keep missing values explicit. Specify version checks, conflict responses and cache invalidation. Establish tests for role boundaries, protected paths and existing records before parallel edits.

### T1. Lead cards and suggestions | AC1

Lead owner after T0. Own lead-benchmarks domain, lead list service, LeadDashboard, LeadBenchmarkCard, Quick review and lead detail integration. Reuse aggregated comparison facts across the page and batch activity reads. Display duration, medians, samples and actionable text with keyboard-accessible detail on narrow screens. Use dated stage evidence for triggers. Match the three timing rules and name Tushar in the closing suggestion. Integrate the reusable match component after T2 without duplicating fetches.

Verify list, detail and Quick review parity, missing dates, five-record thresholds, exact timing boundaries, reply resets, no-answer behavior and bounded query counts. Preserve dashboard alerts and historical conversion reports.

### T2. Case study readiness and matching | AC2–AC3

Case study owner after T0. Own CaseStudy model, case-studies domain and routes, CaseStudies components and PM editor integration. Make one versioned readiness check available to T3 and T4. Show missing fields, validate both images, dates and required project evidence, and keep consent unknown, declined and granted distinct. Confirm draft edits and photo replacement invalidate prior readiness and share versions.

Keep matching by BHK, expanded budget bounds and known tier. Rank same builder or locality, then explicitly recorded nearby localities within the same city, then clearly labelled broader matches. Avoid guessing geographic distance. Return up to three eligible studies. Recommend up to two actual examples on stalled visits. Verify budget edges, absent location or tier, ties, zero to three results, excluded studies, cross-owner denial and image replacement failures.

### T3. Final closure enforcement | AC2

Completion owner after T2. Own project-completion service, completion decision evidence, completion blocker presentation and related tests. Reuse T2 validation in summary and every authoritative final write. Preserve the existing final approver. Bind the accepted study version to the completion transaction and guard against concurrent edits. Preserve other blockers, idempotent retries and existing completed projects.

Exercise active projects with no study, incomplete drafts, missing photos, unknown consent, recorded refusal and affirmative consent. Demonstrate refusal permits otherwise valid closure but never sharing. Race replacement against completion. Verify retries and historical decisions without rewriting them.

### T4. Client-safe sharing and opens | AC3

Sharing owner after T2. Own dedicated share storage, service, handlers, public viewer and Sales sharing controls. Integration owner connects them to existing routes, lead history and the T2 component. Validate ownership and each selected study on creation and every access. Support preview, selecting one to three, native share or copy, and revocation. Use a seven-day high-entropy link with only its digest persisted. Keep secrets out of logs, referrers and query strings. Limit requests and disable caching.

Show only reviewed images stripped of metadata, safe scope, timeline and a value band. Reject stale, expired, revoked, reassigned or nonconsenting access, including image reads. Require an explicit viewer action to log an open. Deduplicate retries. Show passive opens in follow-up history separately from replies, tasks and SLA evidence. Never claim a known viewer identity.

Test anonymous access, cross-project attempts, tampering, expiry, changed consent, ownership and study versions, preview and crawler exclusions, retry deduplication and unchanged metrics. Use local links only. Do not send messages.

### T5. Evidence and bonus ledger | AC4

Reporting owner after T0. Own sales-performance service, domain, ledger components and tests. Trace signed agreement, verified booking advance and current client design approval to the same project. ClientSignoffPaymentReceipt has verification and allocation fields. Verification alone cannot establish a booking advance. If the source cannot distinguish booking, show unavailable and document the missing evidence.

Show one scoped row per won project with pool, closing 25%, design 25%, process 30%, feedback 20% and paid fields. Keep unresolved amounts and reassignment explicitly pending. Show process contributions of 20, 25, 15 and 20 points from existing evidence, with the remaining handover 20 pending. Never rescale or assume missing points. Test the below-60 gate and proportional rule only with synthetic complete inputs. Apply feedback eligibility of 100%, 75%, 50% or 0% at the specified boundaries using the project survey. Keep missing feedback pending and aggregate ratings independent.

Verify agreement without advance, unverified or unrelated payments, stale design approval, duplicate events, reassignment, incomplete evidence, score boundaries, all feedback bands, personal versus team visibility and no financial writes. Preserve the signed-in Client survey regression tests.

### T6. Integration and verification | AC1–AC4

Integration owner after T1–T5. Finish shared wiring, registry fixtures, audit and API documentation. Check access controls, query budgets, mobile and keyboard usability, failure recovery and cache invalidation. In parallel mode run independent integrity review and verification after writers finish. In inline mode perform both sequentially. Resolve new regressions and repeat affected checks.

Run focused backend domain and replica-set tests, frontend component and authorization tests, both typechecks and production builds, node scripts/release.mjs verify-local, git diff --check and protected baseline comparisons. Separate pre-existing failures from new ones. Verify the built source without temporary UI substitutions.

Walk through the workflows slowly in the visible Codex browser using isolated dummy records. Check Sales cards, PM readiness, final approval blocking, anonymous preview and explicit open, revocation, follow-up history, unchanged SLA data, Client feedback, Super Admin and personal ledger views. Check desktop and narrow layouts. Report any unverified path. Before rollback deny viewer access and revoke outstanding links while retaining history and completion evidence.

## Parallel boundaries

After T0, T1, T2 and T5 can progress independently in their owned files. T3 and T4 can run concurrently after T2. The integration owner serializes all shared edits and joins T1 and T4 with T2. T6 starts only after all writers finish. No task may silently resolve one of the six pending decisions.
