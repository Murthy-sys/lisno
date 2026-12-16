# Task plan — Lead follow-up log and stage history

Specification (source of truth): `docs/superpowers/specs/2026-12-16-lead-follow-up-log-stage-history-design.md`
Open decisions: the plan follows the recommended default for all five.

"AC n" refers to the numbered acceptance criteria in the specification.

## Starting state

- Branch `feature/lisno_v1.1`. Working tree was clean before the specification, this plan and `docs/reports/2026-12-16-lead-management-gap-report.md` were added; those three files are the only untracked paths.
- No commits, pushes, deployment, seed, migration or backfill are part of this plan.

## Ownership boundaries

| Owner | Paths |
|---|---|
| Backend | `backend/src/contracts`, `domain`, `models`, `repositories`, `services`, `routes`, `openapi*`, `backend/tests` |
| Frontend | `frontend/src/api/types.ts`, `frontend/src/features/leads`, `frontend/src/features/messages/DailyCriticalTasksPrompt.tsx`, `frontend/src/styles/estimator-dashboard.css`, related tests and fixtures |
| Primary (shared) | The follow-up contract in T1, the daily-critical item shape, final integration and verification |

No task touches `ocr-worker`, `mobile`, `assistant-service`, lockfiles or environment configuration.

## Tasks

### T1 — Shared contract and domain rules (backend)

- Add `backend/src/contracts/lead-follow-up.ts`: follow-up types, outcomes, next-action keys with labels, lost reasons with labels, stage-transition sources, field length limits.
- Add `backend/src/domain/lead-follow-up.ts`: the Zod schema for the follow-up body and pure rule functions — required fields by resulting stage, lost-reason rules, the Asia/Kolkata date window (today to today + 7), the calendar-day overdue test, the 48-hour escalation test, and the start-estimate transition check.
- Unit tests for every rule, including the date window at the IST day boundary.
- Traces: AC 3, 4, 6, 10. Blocks: T2–T7.

### T2 — Persistence (backend)

- `models/LeadActivity.ts`: `note` optional; add `outcome`, `nextActionType`, `nextActionAt`, `stageBefore`, `stageAfter`, `lostReason`, `competitorName`, all immutable.
- New `models/LeadStageTransition.ts` with the `leadId` + `occurredAt` index; register it in `models/application-indexes.ts` if that file lists indexes.
- `models/Lead.ts`: add `stageEnteredAt`, `lostReason`, `competitorName`, `nextActionSource`.
- `repositories/types.ts`, `memory.ts`, `mongo.ts`: extend `LeadRecord`, `LeadActivityRecord`, `LeadChange`; add `appendLeadStageTransition` and `listLeadStageTransitions` to both implementations, kept in step.
- Traces: AC 2, 9, 12. Depends on T1. Blocks T3, T4, T5.

### T3 — Lead service and routes (backend)

- `services/lead.service.ts`:
  - `create`: initial transition, `stageEnteredAt`, `nextActionSource: "initiation"`.
  - `addActivity`: the follow-up write — `expectedStage` check, rules from T1, activity, lead update (stage, `stageEnteredAt`, next action label and date, source, lost fields set or cleared), transition when the stage changes, both audit rows, one transaction. Returns activity and lead.
  - `update`: allow `stage` only for the start-estimate transition (writes an `estimate_started` transition); reject other `stage`, `nextAction`, `nextActionAt` with `409 LEAD_CHANGE_REQUIRES_FOLLOW_UP`.
  - `get`: add `stageHistory` with actor names. `listActivities`: add `actorName`.
- `routes/leads.ts`: new body schema from T1; error mapping.
- `services/admin-project.service.ts`: both `createLead` call sites write the initial transition and the new lead fields.
- OpenAPI entries for the four lead routes.
- Tests in `backend/tests/leads.test.ts`: happy path, each validation rule, Lost rules, reopen clears lost fields, PATCH rejections, start-estimate, conflict on stale `expectedStage`, non-owner 404, Super Admin read-yes / write-denied, legacy activity rows still list.
- Traces: AC 1–7, 9, 11. Depends on T2.

### T4 — System stage writers (backend)

- `services/estimate-publication.service.ts` and `services/estimate-decision.service.ts`: inside the existing session, when the lead's stage actually changes, write a transition with the matching source, set `stageEnteredAt`, and set `nextActionSource: "workflow"`. No change to conflict, idempotency or audit behavior.
- Tests on the existing suites for those services: one transition on first publication, none on retry or republish at the same stage; one on decision.
- Traces: AC 8. Depends on T2. Independent of T3.

### T5 — Daily critical list (backend)

- `contracts/daily-critical-tasks.ts`: add the `lead_next_action` item kind.
- `services/daily-critical-tasks.service.ts` (and the store/repository it reads through): Sales sees own open leads with an overdue initiation- or follow-up-sourced next action; Super Admin sees all such leads overdue 48 hours or more. Sorting stays by due date.
- OpenAPI for the daily-critical responses.
- Tests with two Sales users and unequal leads: owner-only visibility, 48-hour threshold, exclusion of Won, Lost, workflow-sourced and source-less leads.
- Traces: AC 10. Depends on T2. Independent of T3 and T4.

### T6 — Frontend API and form (frontend)

- `api/types.ts`: lead, activity and stage-history fields; follow-up input type; `lead_next_action` item.
- `features/leads/leadsApi.ts`: replace `addLeadActivity` with the new body; return type includes the lead.
- New `features/leads/LeadFollowUpDialog.tsx`: the form from the specification, using existing `ContextPanel`, `Field`, `Select`, `Input` and the existing date control; client-side checks mirror T1; server field errors shown per field; invalidates `leadKeys.all` on success.
- Component tests: required fields, date window, Lost fields appear and validate, server error display, cancel leaves state untouched, keyboard operation and accessible names.
- Traces: AC 1, 3, 4, 14. Depends on T1 for the contract; can be built against fixtures in parallel with T2–T5.

### T7 — Frontend lead screens (frontend)

- `LeadDetail.tsx`: dropdown opens the dialog instead of patching; "Follow-ups" section with button and merged timeline (follow-ups plus system stage entries); "In this stage N days"; Lost summary replaces the estimate button; `lost` removed from the estimate-started button logic; "Start estimate" unchanged in behavior.
- `LeadQuickReview.tsx`: "Log follow-up" button, richer entries, time in stage, date formats.
- `LeadDashboard.tsx`: time in stage on each row.
- `features/messages/DailyCriticalTasksPrompt.tsx`: render `lead_next_action` items with the role-appropriate link.
- Styles in `estimator-dashboard.css`; fixtures under `frontend/src/test/fixtures`.
- Tests: stage pick opens dialog and cancel restores the value; timeline updates after save; Lost page state; legacy activity rendering; "Stage date not recorded"; critical item rendering.
- Traces: AC 1, 2, 5, 9, 13, 14. Depends on T6; integrates with T3 and T5.

### T8 — Integration, integrity review and verification (primary)

- Reconcile backend and frontend contracts; inspect the full diff for scope and unrelated changes.
- Replica-set integration test for the follow-up transaction, including forced failure leaving no partial writes, and two concurrent saves producing one success and one conflict.
- Rendered check in the browser as Sales on the local app using an existing local test lead: log a follow-up, change stage, mark Lost and reopen, confirm the critical list. No new lead is initiated, because local mail is live.
- Traces: AC 7, 12, and a pass over all others.

## Dependency order and parallelism

```
T1 → T2 → ┬ T3 ┐
          ├ T4 ├→ T8
          └ T5 ┘
T1 → T6 → T7 ──→ T8
```

- Safe in parallel after T2: T3, T4, T5 — they edit different service files. T3 and T5 both touch OpenAPI; if the entries live in the same file, that file is owned by T3 and T5 hands its entry over.
- Safe in parallel with the backend track after T1: T6, then T7.
- Not parallel: T1 and T2 (everything depends on them), T8 (needs the integrated result).

## Verification

| Step | Command |
|---|---|
| Backend focused | `cd backend && npm test -- tests/leads.test.ts` plus the publication, decision and daily-critical suites touched |
| Backend full | `cd backend && npm run typecheck && npm test && npm run build` |
| Frontend focused | `cd frontend && npm test -- src/features/leads` and the daily-critical prompt test |
| Frontend full | `cd frontend && npm run typecheck && npm test && npm run build` |
| Transactions | The repository's replica-set integration lane for the follow-up write |
| Hygiene | `git diff --check` and `git status --short` |

There is no lint script; none will be reported as run. OCR tests are not affected and will not be run.

## Not performed under this plan

Commit, push, deployment, production change, seed, migration, backfill of existing leads, client communication, and any estimate-locking for Lost leads.

## Risks carried into implementation

- T4 edits approval-path services; changes are limited to added writes inside the existing transactions, with retry tests.
- The daily-critical store may read through a chat-scoped transaction; if lead data is not reachable there without a contract change, T5 pauses and the contract change is raised before proceeding.
- Existing leads show "Stage date not recorded" and stay out of the critical list until their next follow-up.
