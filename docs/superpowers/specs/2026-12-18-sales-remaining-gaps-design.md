# Sales slides 8–13 remaining requirements

18 December 2026

## Outcome and evidence

Extend the 17 December Sales implementation. This specification supersedes its exclusions only for the additions listed here. The six decisions below remain open. Do not change Configuration or Material Configuration in any role, including their routes, permissions, APIs, settings, calculations or stored records.

The lead detail and Quick review already use LeadBenchmarkCard. LeadDashboard renders LeadRow without the comparison. The case-studies router ranks three completed, ready, consented projects using BHK, expanded budget, optional tier and exact builder or locality. The PM workspace mounts CaseStudyEditor. The project-completion service builds blockers and checks them again in a transaction without checking case studies. SalesPerformancePage presents four process measures and two-question survey averages. The live signed-project retest verified survey persistence across logins. Existing performance metrics and the survey remain in place.

## Acceptance criteria

### AC1. Sales lead list and guidance

Show the current stage age, won and lost medians, sample sizes and applicable suggestion directly on each eligible Sales lead card. Use a shared server calculation and bounded batch loading without one request per card. Preserve quick review, detail and mobile navigation. Label ages inferred from creation. Do not use inferred dates to trigger time-based recommendations. Show an explicit insufficient sample below five. Keep strict rules for site visit beyond won median plus three days, five days without reply following a dated estimate and negotiation beyond ten days. Reached and Asked for time restart the silence clock. No answer does not. Refer to Tushar as the suggested closing meeting participant without granting access or sending invitations.

For a stalled visit recommend booking this week and sharing up to two actual matches, using available BHK and budget. With zero eligible examples present the meeting action alone. Keep all three eligible examples accessible on detail. Preserve the three-loss alert and historical entry, conversion and timing reports. No invented production history, bulk backfill or AI integrations.

### AC2. Complete case study before final closure

The assigned PM maintains the project study while active. Before completion require Ready, valid before and after photos, BHK, carpet area, builder or locality, tier, scope, final value, planned and actual dates, quote and explicit consent response. Declined satisfies recording the response and blocks sharing. Unknown blocks completion. Show missing items to the PM and a clear blocker to the existing completion authority. Do not transfer completion privileges.

Use shared validation in the readiness summary and server completion transaction. Prevent concurrent draft, photo or version changes from bypassing the check. Record study version with new completion evidence. Preserve retry semantics, existing completion decisions, prior completed projects and other blockers. Existing active projects require data at their next closure attempt. No retroactive status changes.

### AC3. Matching and client-safe sharing

Preserve same BHK, ±20% budget bounds, known tier and maximum three. Rank exact builder or locality first, verified nearby localities next, then clearly identified broader matches. Use optional structured locality and city plus explicit nearby locality evidence supplied by Sales when coordinates are unavailable. Never infer proximity by fuzzy spelling, transmit addresses to an external provider or label an unverified match nearby. Keep unknown location, tier and budget visible.

Only Sales owning the lead may select eligible projects, preview the client view, generate or revoke a link. Allow one to three selections. Provide native sharing and a copy-link fallback from the lead. Sales chooses the recipient and confirms sending. No automated customer contact, delivery claims or external test messages.

Recommended design uses a revocable high-entropy bearer link expiring after seven days. Anyone holding it could view the limited presentation until expiry. A signed-in Client-only link offers stronger identity assurance but excludes prospects without an account. Use the bearer design for pre-conversion leads. Store only token digests, issue time, expiry, revocation, creator, lead and study versions. Do not expose tokens in logs, analytics, referrers or query strings. Validate current ownership, study version, completion and affirmative consent on each view and image request. Fail closed for any invalidation. Apply rate limits and private no-store responses. Existing protected image endpoints remain private.

Show sanitized before and after photos, client-safe scope, timeline and value band. Require review of the public presentation before sharing. Exclude personal identifiers, free-form internal notes, exact addresses, raw storage references, client quotes and exact prices. Omit the client name even with project-sharing consent unless separately authorized. Strip metadata and avoid identifying free text. Unknown or refused consent never produces a link.

Record a link-open event after a viewer explicitly opens the presentation. Deduplicate retries, exclude previews, crawlers and image requests. Show the event in follow-up history as a link open without claiming who opened it. Keep this passive activity separate from Sales calls, replies, next-action compliance and conversion. Audit creation and revocation without secrets. Provide clear expired, unavailable and retry states.

### AC4. Known bonus rules and project ledger

Extend the existing personal and team performance pages with an access-scoped ledger per won project. Display pool, closing 25%, design 25%, process 30%, feedback 20%, and paid fields. Distinguish verified evidence, unmet conditions, unavailable evidence and pending decisions. No invented balances, employee entitlements, payment mutations or zero placeholders for unknown amounts.

Closing requires both a signed project agreement and verified receipt of the booking advance. A proposed payment schedule, invoice, uploaded proof alone or unrelated payment is insufficient. Design requires current final client approval. Use canonical records with source IDs and timestamps. When a reliable source is absent, label it unavailable. Preserve project identity across retries and show reassignment ambiguity without attributing money.

Show the four measurable process contributions using first call 20, timely next actions 25, complete fields before estimation 15 and estimate within three days of completed visit 20. Use project-specific evidence and on-time fraction for multiple next actions. Keep missing and pending evidence explicit. Show available points with remaining handover 20 pending. Never normalize 80 to 100 or assume missing points are zero. A complete score below 60 yields zero process eligibility, otherwise apply the score proportionally. Test the rule using synthetic complete inputs only until handover criteria exist.

Use the two submitted ratings for each project. At least 4.5 earns 100% of the feedback component, 4.0 to below 4.5 earns 75%, 3.5 to below 4 earns 50%, below 3.5 earns zero. Missing surveys stay unresolved. Preserve the aggregate dashboard average separately. Keep arithmetic in integer paise and basis points where applicable. No pool computation, release or payment actions.

## Six decisions deliberately excluded

1. Pool setter and amount formula.
2. Bonus beneficiary on reassignment.
3. Payment authority and paid-state writes.
4. Treatment of unanswered surveys for compensation.
5. Any sharing of refused-consent studies, including anonymized sharing.
6. Design handover evidence and scoring criteria.

## Compatibility, risk and verification

Use additive schemas, indexes, authorization registry and API documentation. Scope all private reads server-side. New data may be absent on old projects. No migrations, new privileged role, production data writes or configuration dependencies. Before rollback revoke outstanding links and deny public access. Retain audit history and completion decisions. Preserve existing uncommitted changes.

Verify timing and scoring boundaries, unknown evidence, role isolation, completion races, idempotency, revoked access, token leakage, duplicate opens, mobile layout and keyboard access. Test with synthetic local records in the visible Codex browser across Sales, PM, Super Admin and an anonymous viewer. Confirm the shared content, open history and unchanged Sales metrics. Run targeted tests, typechecks, both builds, local release verification and diff checks. Compare protected hashes and shared grants without opening either protected tab. Distinguish existing suite failures from regressions.
