# Real-data dashboard summary sparklines

## Goal
Add the reference's small trend graphs to Total projects, Projects completed, Projects active, Projects on hold and Live overdue projects on the Super Admin dashboard. All plotted values must represent real observations of the corresponding metric.

## Evidence and current behavior
- `frontend/src/features/admin/dashboard/DashboardOverview.tsx` renders five current counts with icons and context but no sparkline component.
- `backend/src/contracts/super-admin-dashboard.ts` provides daily creation/completion events, not historical portfolio/status/overdue counts. Event counts cannot be silently substituted for portfolio counts.
- `backend/src/models/Project.ts` stores current status and dates, without a complete status-history array.
- `backend/src/models/AuditEvent.ts` stores immutable timestamped changes; completeness and coverage vary and must be established before reconstructing past state.
- Existing dashboard repository has memory and Mongo paths, current count definitions, comparison periods and data-quality behavior to preserve.

## Requirements and proposed behavior
1. Add backend-owned historical series for all five headline metrics, using the same population, permission scope and metric definitions as their current headline values.
2. Reconstruct historical observations only where existing timestamped records establish the required state and deadline history. Current status or current deadlines must never be projected backwards as historical fact. Unverifiable intervals return null plus a coverage reason.
3. Introduce durable scheduled observations for all five counts going forward, using established scheduler/persistence conventions. Capture a consistent observation timestamp, definition version and data-quality state. Keep overview GET read-only. Make scheduled writes idempotent and prevent concurrent duplicate observations; missed observations remain gaps.
4. Expose bounded selected-period series and matching previous-period coverage through the existing authorized dashboard API. Return no project-level private data in the series. Maintain memory/Mongo parity and backward compatibility for older responses.
5. Render compact right-aligned sparklines: blue total, green completed, purple active, amber on hold and pink/red overdue, matching the supplied reference. Retain Lisno controls, current card values, spacing, keyboard focus and drilldown destinations.
6. Every point exposes its actual date/time and count through an accessible equivalent. Use straight/shape-preserving lines and restrained fill; never bridge unknown intervals or manufacture sample curves. A verified constant sequence is flat, including true zero.
7. With one observation, show a point and short history-building context. With no valid observations, show a compact unavailable/history-building state. Do not draw a fictional line merely to fill all five cards.
8. Only show percentage changes when matching historical endpoints and coverage support the same metric definition. Respect comparison-off; handle zero baselines without infinity. Otherwise retain truthful current-portfolio context.

## Scope and non-goals
Includes dashboard contract/repository/service integration, observation storage/scheduling, frontend sparkline rendering and focused regressions. No changes to project status rules, risk/KPI formulas, payment calculations, approval workflows or authorization. No dependency expected. No live migration, seed, historical backfill, deployment or production mutation is authorized by this specification.

## Data and compatibility
Historical series carry timestamp, count or null, coverage/availability and metric-definition version. Historical audit reconstruction must prove a complete chain for every contributing project; inconsistent or incomplete inputs suppress the affected aggregate. Observations must reconcile with the canonical backend headline calculation at the same timestamp. Existing data-quality suppressions apply to both counts and history. Additive API fields permit legacy frontend responses to degrade cleanly.

## Assumptions and constraints
The user's request for real data takes precedence over copying the reference's sample shapes and percentages. All five cards receive the sparkline capability, but old history may remain unavailable until sufficiently supported observations exist. UTC reporting semantics remain consistent with existing dashboard buckets. Scheduled collection must not depend on a user keeping the page open.

## Risks and mitigations
Audit gaps and changed deadlines can fabricate history: use explicit coverage and null gaps. Concurrent scheduler runs can duplicate counts: unique observation identity and idempotent persistence. Expensive audit replay can slow the dashboard: bounded reads and stored observations, with coverage-aware reconstruction rather than unbounded per-request replay. Shared query/contract changes can affect other tabs: additive contracts and regression checks.

## Acceptance criteria
- All five cards render their corresponding real-data trend or explicit insufficient-history state.
- Real zeros, flat histories, one point, gaps, unavailable metrics and missing previous periods are represented accurately.
- Historical samples and canonical headline counts reconcile at the same observation time using at least two projects with different status/deadline transitions.
- Tests cover status changes, completion, deadline changes, missing audit chains, idempotent/concurrent collection, scheduler gaps and memory/Mongo parity.
- Current values, authorization, reporting controls, comparison toggle, export and drilldowns remain functional.
- Rendered checks at desktop/tablet/mobile widths show no clipping; keyboard and accessible date/value presentation work.
- Focused backend/frontend tests, relevant replica-set tests for transactional changes, typechecks/builds and diff hygiene pass.

## Open decisions and approval boundary
No user decision is needed beyond specification approval. Implementation planning must enumerate evidence-supported history sources and the existing scheduler integration before code changes; unsupported historical values remain explicitly unavailable. This is specification only; a separate task plan follows approval under AGENTS.md.
