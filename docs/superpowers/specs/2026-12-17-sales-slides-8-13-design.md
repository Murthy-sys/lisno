# Sales follow-through and performance, slides 8–13

17 December 2026 · Specification for review

## Goal and scope

Help Sales choose a next action, find relevant completed work and understand personal performance. Give Super Admin comparable team metrics and recurring loss alerts. Let assigned project managers document completed work and the linked client rate the Sales experience. Scope ends before Module 2. The initial worktree was clean.

**Protected areas.** Leave Configuration and Material Configuration untouched, including navigation entries, paths, components, styling, API handlers, permissions, settings, calculations, schemas and records. No reads from those tabs are needed to power new features. Scope new styles to their pages. Shared registry additions must leave every protected entry and effective role grant identical.

## Current behavior and evidence

- backend/src/domain/lead-benchmarks.ts already computes stage medians, conversion, mean won value, median close time and repeated losses. Only reached resets the five-day silence rule. backend/src/contracts/lead-health.ts defines the three generic suggestions and five-record display threshold.
- frontend/src/features/leads/LeadDetail.tsx renders LeadBenchmarkCard. Quick review lacks the comparison. SalesBenchmarksPage shows loss flags. The administrative dashboard needs the same flags. Existing Admin reads and Super Admin historical-deal writes remain intact.
- backend/src/services/sales-benchmark-data.ts combines recorded closed leads with manually entered deals. Historical rows lack reliable Sales attribution. Lead, LeadActivity and LeadStageTransition support timing. A current field value cannot establish completeness at an earlier event.
- SuperAdminProjectDetails exposes completion controls. No case study capture or matching workflow was found. The existing generic KPI weights in backend/src/domain/kpi.ts measure task performance. The PM bonus placeholder has no Sales payout logic.
- backend/src/services/design-signoff.service.ts persists distinct plan and client signoffs. Confirm the canonical final client approval event for supported workflows before connecting a survey. A quotation approval or an internal signoff alone is insufficient.

## Requirements and acceptance criteria

### AC1 • Benchmarks and actions

Reuse the existing server comparison for Sales detail and Quick review. Show time, won and lost samples, medians and applicable suggestion. Keep missing data explicit and label estimated ages. For site visits exceeding the won median by more than three days, suggest a design meeting and up to two actual matches, including known BHK and budget. With no matches, retain the meeting suggestion without promising examples. At five days of silence after estimate delivery suggest a walkthrough and a lower tier. Reached and Asked for time reset the timer. No answer does not. Use dated evidence in the current stage only. After more than ten days of negotiation suggest an owner meeting.

Surface each stage and reason with at least three losses once on the Super Admin dashboard and link to existing benchmarks. Show arithmetic mean and median days to close side by side, with the same eligible won records, rounding and minimum sample. Preserve source, budget and funnel conversions, past deal management and historical data. No AI integration or invented historical records.

### AC2 • Internal case studies

An assigned PM can save and revise a draft for their project and mark it ready when complete. Capture before and after images, BHK, area, builder or locality, tier, scope, final value, planned and actual dates, client quote and recorded consent. Represent unknown consent separately from refusal. Validate dates, positive amounts, file type, signature and size. Use protected object storage, authorized downloads and cleanup on failed replacement. Keep completion independent and preserve existing signoff authority.

Super Admin can search and filter the library by project, property type, location, tier and readiness. Sales receives at most three eligible completed examples on an owned lead, with an internal preview. Exclude draft, refused and unknown consent from Sales previews while sharing rules remain open. Omit names, contacts, exact addresses and storage keys. No public URLs, external sending or tracking of client opens.

Proposed matching assumption: require the same BHK, compare final value to the lead budget range expanded by 20% at each known boundary, and require matching tier when known. Prefer same builder or locality, then recent completion and stable ID. Show missing tier or location explicitly and never infer geographic distance. Use an existing explicit lead preference or an optional Sales-only preference on the lead. Leave pricing and material definitions alone. Show fewer results when data is sparse.

### AC3 • Process evidence

Display four separate measures with numerators, denominators and evidence dates. Use existing Sales working hours for the first call within two hours and India-local due dates for timely next actions. Record a versioned snapshot of required lead field completeness at first estimation using the existing intake rules. Measure first published estimate within three days of the first completed site visit using dated workflow evidence. A scheduled visit is not completion. Proposed interval is 72 elapsed hours inclusive. Missing historical evidence is unavailable, pending deadlines are pending, and neither is a pass. Prevent duplicate events on retries. Do not assign a composite score, apply a payout threshold or reweight the four measures.

### AC4 • Client feedback

Automatically surface an in-app request after verified final client design approval. One survey per project, tied to the qualifying approval and authorized client. Ask whether price and scope were clear without surprises, and whether the contact helped explain options, materials and process. Require both integer ratings from 1 to 5. Persist the response once, enforce uniqueness under concurrent submission and show a confirmation after reload. Check project access and current approval on submission. No Sales or administrator submissions. Show the arithmetic mean and sample size to authorized viewers. Missing responses stay pending. No outbound email, compensation or historical mass invitations.

### AC5 • Performance

Sales sees only My Performance. Super Admin sees team totals, per-person comparisons, employee and date filters, and recurring losses. Use India-local reporting boundaries. Show assignments this month, first-call SLA percentage, completed visits, estimates sent with value, lead-to-won conversion, median days to win, approved won value this quarter and current Green/Amber/Red counts. Label periods, cohort, amount basis and unknown values. Provide process evidence and feedback averages separately.

Proposed reporting basis: use recorded assignment events, including initial assignment, and count each lead once per employee in the period. Conversion uses won leads in the assigned cohort divided by that cohort. Count unique published estimates, excluding drafts and repeat delivery of a version, and show the latest qualifying value per estimate. Use approved contract values once per won project. Use event-time attribution when known, current ownership for live health, and flag unattributed history. Historical benchmark entries stay separate. Recompute team rates from underlying counts. No inference of bonus ownership.

## Contracts, access and UX

Extend benchmark responses additively. Add authenticated, validated, paginated case-study resources, scoped lead matches, client survey status and single submission, and self/team reporting reads. Register operations and document responses. Resolve identity on the server. Deny unauthorized project IDs, employee filters and attachment reads even on direct requests. Scope caches to actor and filters and clear on account change. Use project identifiers, immutable event references, integer paise and explicit India-local dates. Enforce unique project records, optimistic edit versions and indexed reporting ranges. Return field errors, safe conflicts and retryable failures without exposing personal content.

Use existing Lisno typography, controls and restrained table styling. Keep actions near their records, show comparisons as labeled bars and use compact stacked rows on mobile. Provide keyboard navigation, focus restoration, accessible status text, loading, empty, partial-data and retry states. Keep existing generic KPI and PM screens intact.

## Decisions, tradeoffs and operations

Prefer server aggregation over persisted dashboard totals to avoid stale figures. Bound queries and review execution plans before considering precomputed summaries. Persist only evidence current records cannot reconstruct. Add new optional fields and collections without rewriting existing histories. Audit mutations using actor, project, timestamp and event identifiers. Keep photo content, quotes and survey answers out of logs. Isolate failed survey creation from the approval transaction through idempotent recovery. Rollback can remove new routes and readers while retaining additive records and protected files.

The six deferred decisions are bonus pool calculation, reassignment entitlement, payment authority, missing-feedback payout, sharing after consent refusal, and design handover criteria. Exclude the bonus engine, payment ledger, external sharing, compulsory closure gates and final process score. No deployment, production writes, customer contact or live financial operations.

## Verification

- AC1 checks cover exact timing boundaries, replies, missing samples, mean versus median, three-loss flags and detail/Quick review parity.
- AC2 checks cover cross-project isolation, upload rejection and retry, consent states, incomplete drafts, matching limits and unchanged closure behavior.
- AC3–4 checks cover weekends, overdue and missing evidence, duplicate events, simultaneous survey submissions, withdrawn access and incorrect roles.
- AC5 checks use two Sales users, differing cohort sizes, duplicate deliveries, missing values, date boundaries and a Super Admin. Compare displayed totals to source fixtures.
- Run focused tests, transaction integration tests, typechecks, builds and regression checks. Walk through each phase visibly in the Codex browser with local test accounts, including narrow widths and keyboard flow. Compare protected routes, effective permissions and rendered tabs read-only against baseline. Review the final diff for protected paths and unexpected changes.
