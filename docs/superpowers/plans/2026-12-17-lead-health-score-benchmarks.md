# Task plan — Lead health score and won-deal benchmarks

Specification (source of truth): `docs/superpowers/specs/2026-12-17-lead-health-score-benchmarks-design.md`
Open decisions: the plan follows the recommended default for all eight.

"AC n" refers to the numbered acceptance criteria in the specification.

## Starting state

- Branch `feature/lisno_v1.1`. The working tree carries two earlier pieces of uncommitted work (follow-up log and stage history; create-lead fields and floor plan). Both are understood and owned by this session; this plan builds on them.
- Files this plan shares with that work: `backend/src/contracts/lead-follow-up.ts`, `domain/lead-follow-up.ts`, `models/Lead.ts`, `repositories/{types,memory,mongo}.ts`, `services/lead.service.ts`, `services/lead-stage-history.ts`, `services/admin-project.service.ts`, `services/daily-critical-tasks.service.ts`, `contracts/daily-critical-tasks.ts`, `routes/leads.ts`, `domain/authorization.ts`, `domain/route-operations.ts`, `openapi.ts`, and the lead screens under `frontend/src/features/leads`.
- No commits, pushes, deployment, seed, migration or backfill are part of this plan.

## Ownership boundaries

| Owner | Paths |
|---|---|
| Primary | Contract and pure scoring/benchmark functions (T1), persistence (T2), integration and verification (T8) |
| Backend A | Health recalculation and its hooks into lead writes, lead list ordering, Nurture rules (T3) |
| Backend B | Benchmarks read, past deals, permissions, routes, OpenAPI for those routes (T4) |
| Backend C | Daily recalculation and the two critical-list item kinds (T5) |
| Frontend A | Lead list, lead page and Quick review: score, comparison card, Nurture, prompt, dot fix (T6) |
| Frontend B | Sales benchmarks page, past-deal form, critical-list items, permission mirrors, mobile stage value (T7) |

## Tasks

### T1 — Contract and pure functions (primary)

- `backend/src/contracts/lead-health.ts`: bands and thresholds, factor maxima, per-stage weekly follow-up needs, default stage targets, working hours, minimum sample, the stored health shape, the benchmark and comparison shapes, the past-deal shape.
- `contracts/lead-follow-up.ts`: add `nurture` to `LEAD_STAGES` with its label; Nurture reason and 30-day window constants.
- `backend/src/domain/lead-health.ts`: working-hours window, the four factors, total, band, band-since carry-over.
- `backend/src/domain/lead-benchmarks.ts`: time-in-stage extraction from transitions and past deals, medians, conversions, average value, the three action-plan rules, the lost-reason flag.
- `domain/lead-follow-up.ts`: Nurture rules in `validateLeadFollowUp` (reason required, 30-day window, not a closed stage).
- Shared re-export under `shared/leads/`.
- Unit tests for every table row and edge in AC 1 and 2, the Nurture rules, and hand-calculated benchmark fixtures with unequal won and lost deals.
- Traces: AC 1, 2, 9 (rules), 12, 13 (rules), 14. Blocks everything else.

### T2 — Persistence (primary)

- `models/Lead.ts`: `health` sub-document and the owner + score index.
- New `models/HistoricalDeal.ts`.
- `repositories/types.ts`, `memory.ts`, `mongo.ts`: lead health field; owner page ordered by health with a stable tie-break; reads needed for scoring (a lead's follow-ups and transitions already exist) and for benchmarks (closed leads with transitions; approved value by project); past-deal create, update, delete, list. Both implementations kept in step.
- Traces: AC 3, 6, 11. Depends on T1. Blocks T3, T4, T5.

### T3 — Health recalculation and lead API (Backend A)

- New `services/lead-health.service.ts`: `recalculate(leadId, tx)` reading the lead, its follow-ups, transitions and the current medians, writing `health`, and auditing a band change.
- Hook it into every lead write in the same transaction: `lead.service.ts` (create, follow-up, start-estimate update), `admin-project.service.ts` (initiation), and the two estimate services through `lead-stage-history.ts`.
- `lead.service.ts` and `routes/leads.ts`: `health` and `benchmark` on reads; `sort=health` (default for Sales) and `sort=updated`; Nurture accepted by the follow-up write.
- OpenAPI for the lead routes.
- Tests: score updates with a follow-up and with a stage change; failed write keeps the old score; legacy lead unscored; Nurture in and out; list order across pages with search and stage filter; two Sales users cannot see each other's health.
- Traces: AC 3, 5, 6, 7 (data), 9, 10 (lead side), 13 (data). Depends on T2.

### T4 — Benchmarks and past deals (Backend B)

- Permissions `sales.benchmarks.read` and `sales.historical_deals.manage`; route operations; role grants per the specification.
- New `services/sales-benchmarks.service.ts` and `routes/sales-benchmarks.ts`: `GET /sales-benchmarks`; `GET`, `POST /historical-deals`; `PATCH`, `DELETE /historical-deals/:id`, with validation, rupee-to-paise conversion at the boundary, and audit.
- OpenAPI and route registry for these routes; mounted in `app.ts`.
- Tests: add, edit, remove; each validation rule; the permission matrix (Super Admin manage, Admin read, Sales and Designer denied); minimum-sample state; figures against hand-calculated fixtures; lost-reason flag at 3 and not at 2.
- Traces: AC 10 (benchmark side), 11, 12, 14. Depends on T2. Independent of T3 except shared `openapi.ts`, `authorization.ts`, `route-operations.ts` and `app.ts`, which T4 owns for this plan; T3 hands any entries over.

### T5 — Daily job and critical list (Backend C)

- `contracts/daily-critical-tasks.ts` and `shared/chat/dailyCriticalTasks.ts`: item kinds `lead_health_red` and `lead_health_red_14d`.
- `services/daily-critical-tasks.service.ts`: Super Admin gets every Red lead; the owning Sales user gets leads Red for 14 days or more.
- Daily recalculation of all open leads from the existing scheduler, idempotent.
- OpenAPI for the daily-critical item shapes (in `openapi/project-chat.ts`).
- Tests: recalculation leaves closed and Nurture leads unscored and is stable on a second run; Red and 14-day visibility with two Sales users and an injected clock; Amber raises nothing.
- Traces: AC 4, 8. Depends on T2 and on T3's `recalculate`; starts after T3's service signature is agreed in T1.

### T6 — Lead screens (Frontend A)

- `frontend/src/api/types.ts`, `features/leads/leadsApi.ts`: health, benchmark, sort parameter, Nurture.
- `LeadDashboard.tsx`: band and score per row, default health order, Nurture in filters; property type without the dangling separator.
- `LeadDetail.tsx`: score panel with factors and calculation time, the comparison card with suggestion, the 14-day prompt above the stage control, Nurture in the stage control.
- `LeadQuickReview.tsx`: score and band; separator fix.
- `LeadFollowUpDialog.tsx`: Nurture reason requirement and 30-day date window.
- Stage labels and styles everywhere stages are listed in `frontend/src`.
- Tests for each, including "No score yet", default-target note, not-enough-deals state, no-suggestion state, and bands readable without color.
- Traces: AC 6 (UI), 7, 9 (UI), 13, 15 (web), 16, 17. Depends on T1.

### T7 — Benchmarks page, critical items, mirrors (Frontend B)

- New `frontend/src/features/sales-benchmarks/`: page, tables, lost-reason flags, past-deal list and form; route registered for Super Admin and Admin with the read permission.
- `features/messages/DailyCriticalTasksPrompt.tsx`: the two new item kinds with role-appropriate links.
- Permission mirrors: `frontend/src/api/authorization-contract.ts`, `test/authFixtures.ts`.
- `mobile/src/features/estimate-authoring/{types.ts,leadPipelineApi.ts,staffEstimateApi.ts}`: accept and label `nurture`. Nothing else in mobile.
- Tests for the page, the form rules, the permission states and the critical items.
- Traces: AC 8 (UI), 11 (UI), 12 (UI), 14 (UI), 15 (mobile), 17. Depends on T1.

### T8 — Integration, integrity review and verification (primary)

- Reconcile contracts across slices; inspect the full diff for scope and for interference with the two earlier pieces of work.
- Replica-set tests: score write commits and rolls back with its lead write; health-ordered paging on Mongo; past-deal writes.
- Browser check on the local app as Sales and as Super Admin, on existing local leads: list order, score panel, comparison card, moving a lead to Nurture and back, adding a past deal and seeing a benchmark appear, the critical-list items. No new lead is created (it would send a real email) unless you say so.
- Traces: AC 3, 4, 6, and a pass over all others.

## Dependency order and parallelism

```
T1 → T2 → ┬ T3 → T5 ┐
          └ T4 ─────┼→ T8
T1 → ┬ T6 ──────────┤
     └ T7 ──────────┘
```

- Safe in parallel after T2: T3 and T4.
- T5 follows T3, because it calls the recalculation T3 writes.
- Safe in parallel after T1: T6 and T7 (T6 owns `api/types.ts` and the lead screens; T7 owns the new feature folder, the critical prompt, mirrors and mobile).
- Not parallel: T1, T2, T8.

## Verification

| Step | Command |
|---|---|
| Backend focused | `cd backend && npx vitest run` on the new health, benchmark, past-deal and daily-critical suites plus `tests/leads.test.ts`, `tests/lead-follow-up*.test.ts`, `tests/lead-intake-*.test.ts`, `tests/lead-floor-plan*.test.ts` |
| Backend full | `cd backend && npm run typecheck && npm test && npm run build` |
| Frontend focused | `cd frontend && npx vitest run src/features/leads src/features/sales-benchmarks src/features/messages` |
| Frontend full | `cd frontend && npm run typecheck && npm test && npm run build` |
| Mobile | The mobile package's typecheck, if it has one, for the three touched files |
| Transactions | The replica-set lane for the new writes |
| Hygiene | `git diff --check` and `git status --short` |

- The branch already has failing tests (several hundred backend, about 214 frontend). Full-suite results are compared by failing test name against a clean checkout, with the two runs taken one after the other and nothing else running; earlier comparisons taken under load were not reliable.
- Some backend suites fail intermittently when many run at once and pass alone; any such case is rerun alone and reported as such.
- There is no lint script; none will be reported as run. OCR tests are not affected.

## Not performed under this plan

Commit, push, deployment, production change, seed, migration, back-computing past scores, entering real past deals, client communication, and creating a new lead in the browser without your go-ahead.

## Risks carried into implementation

- The score formulas, weekly needs, default targets and working hours are proposals awaiting the client; they live in one contract file so a change is one edit plus test expectations.
- T3 adds a recalculation to the approval-path estimate services' lead writes; it must not change their conflict or retry behavior, and their replica-set suites are rerun.
- Adding a stage touches every stage list, including mobile; T6 and T7 each search their area for hard-coded lists and report what they changed.
- Health-ordered paging needs a stable order when scores tie or are missing; T2 defines it once and T3 tests it.
- Three pieces of uncommitted work now share many files; splitting them into separate commits later would have to be done by hand.
