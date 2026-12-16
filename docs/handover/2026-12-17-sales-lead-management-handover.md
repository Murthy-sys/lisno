# Handover — Sales lead management (feedback slides 2–13)

Date: 17 Dec 2026
Branch: `feature/lisno_v1.1`, base commit `12aea138`
State: **three pieces of work built and uncommitted in the working tree** (146 changed or new paths). Nothing is committed, pushed or deployed.

Source of requirements: client deck "Lisno Platform developer feedback" (16 Dec 2026), Sales module, slides 2–13. The PDF is not in the repo; it was at `~/Downloads/Lisno Platform developer feedback.pdf` on the original machine.

Read `AGENTS.md` first. It requires a spec, then a task plan, then an execution-mode choice, each approved by the user, before any implementation.

---

## 1. What is done

| # | Work | Slides | Spec | Plan |
|---|---|---|---|---|
| 1 | Follow-up log and stage history | 4, 5, 6 | `docs/superpowers/specs/2026-12-16-lead-follow-up-log-stage-history-design.md` | `docs/superpowers/plans/2026-12-16-lead-follow-up-log-stage-history.md` |
| 2 | Create-lead fields, budget band, next action, floor plan | 3 | `docs/superpowers/specs/2026-12-16-create-lead-site-scope-fields-design.md` | `docs/superpowers/plans/2026-12-16-create-lead-site-scope-fields.md` |
| 3 | Health score, Nurture stage, benchmarks, past deals | 7, 8, 9 | `docs/superpowers/specs/2026-12-17-lead-health-score-benchmarks-design.md` | `docs/superpowers/plans/2026-12-17-lead-health-score-benchmarks.md` |

All three specs and plans were approved by the user and executed in Mode A (parallel sub-agents). The original gap analysis is in `docs/reports/2026-12-16-lead-management-gap-report.md`.

### What each piece delivers

**1. Follow-up log and stage history**
- "Log follow-up" form on the lead page and in Quick review; it opens automatically on every manual stage change.
- Follow-ups store type, outcome, "Client said", next action and date, stage before and after.
- Every stage change is recorded with a date (`LeadStageTransition`), including system changes from estimate publication and decision.
- Lost needs a reason; competitor name is required when the reason is "Chose a competitor".
- Next action is required with a date at most 7 days ahead, except when closing as Won or Lost.
- Overdue Sales-entered next actions appear in the daily critical list for the owner, and for Super Admin after 48 hours.

**2. Create-lead fields**
- Initiate project panel: site address, builder / project, carpet area, possession date, rooms in scope, decision makers, referred-by, lead temperature (required), budget band picklist, next action picklist (required).
- Floor plan: one PDF, JPG or PNG, uploaded after the lead is created; view, replace and remove on the lead page.
- "Site and scope" section on the lead page with edit; values in Quick review, on the list row and on the Admin project page.

**3. Health score and benchmarks**
- Score 0–100 from four factors, with Green (70+), Amber (40–69) and Red (below 40), stored on the lead.
- Recalculated on every lead write, once a day at 09:00 Asia/Kolkata, and once when the backend starts.
- Lead list defaults to lowest score first, with a "Sort leads" control.
- Nurture stage: open, unscored, needs a reason and a next action within 30 days.
- Sales benchmarks page at `/admin/sales-benchmarks` (Super Admin and Admin) with past-deal entry (Super Admin).
- Comparison card on the lead page; Red and Red-for-14-days items in the daily critical list.
- Display fix: no dangling "·" after the property type.

---

## 2. Where the code is

### Backend (`backend/src`)

| Area | Files |
|---|---|
| Contracts | `contracts/lead-follow-up.ts`, `contracts/lead-health.ts`, `contracts/project-initiation.ts`, `contracts/daily-critical-tasks.ts` |
| Pure rules | `domain/lead-follow-up.ts`, `domain/lead-health.ts`, `domain/lead-benchmarks.ts`, `domain/project-initiation-metadata.ts` |
| Models | `models/Lead.ts`, `models/LeadActivity.ts`, `models/LeadStageTransition.ts` (new), `models/HistoricalDeal.ts` (new) |
| Repositories | `repositories/types.ts`, `memory.ts`, `mongo.ts`, `admin-project-summary.ts` |
| Services | `services/lead.service.ts`, `lead-health.service.ts` (new), `lead-floor-plan.service.ts` (new), `sales-benchmarks.service.ts` (new), `sales-benchmark-data.ts` (new), `lead-stage-history.ts` (new), `admin-project.service.ts`, `daily-critical-tasks.service.ts`, `estimate-publication.service.ts`, `estimate-decision.service.ts` |
| Routes | `routes/leads.ts`, `routes/lead-floor-plan.ts` (new), `routes/sales-benchmarks.ts` (new), `routes/admin-projects.ts` |
| Auth and registry | `domain/authorization.ts`, `domain/route-operations.ts`, `domain/audit-actions.ts`, `app.ts` |
| OpenAPI | `openapi.ts`, `openapi/lead-follow-up.ts`, `lead-intake.ts`, `lead-floor-plan.ts`, `sales-benchmarks.ts`, `project-chat.ts` |

New permissions: `estimation.lead_floor_plan.read`, `estimation.lead_floor_plan.manage`, `sales.benchmarks.read`, `sales.historical_deals.manage`.

### Frontend (`frontend/src`)

| Area | Files |
|---|---|
| Lead screens | `features/leads/LeadDashboard.tsx`, `LeadDetail.tsx`, `LeadQuickReview.tsx` |
| Follow-ups | `features/leads/LeadFollowUpDialog.tsx`, `LeadFollowUpTimeline.tsx`, `leadFollowUpPresentation.ts` |
| Site and scope | `features/leads/LeadSiteScopeSection.tsx`, `LeadSiteScopeDialog.tsx`, `leadSiteScopePresentation.ts`, `leadFloorPlanApi.ts` |
| Health | `features/leads/LeadHealthPanel.tsx`, `LeadBenchmarkCard.tsx`, `leadHealthPresentation.ts` |
| Create lead | `features/admin/AdminProjectInitiationDialog.tsx`, `LeadRoomMultiSelect.tsx`, `adminProjectsApi.ts`, `ProjectClientPersona.tsx` |
| Benchmarks page | `features/sales-benchmarks/` |
| Critical list | `features/messages/DailyCriticalTasksPrompt.tsx` |
| Mirrors and routes | `api/authorization-contract.ts`, `test/authFixtures.ts`, `app/routePaths.ts`, `routeRegistry.ts`, `router.tsx` |

Shared re-exports of backend contracts: `shared/leads/leadFollowUp.ts`, `shared/leads/leadHealth.ts`, `shared/projects/projectInitiation.ts`, `shared/chat/dailyCriticalTasks.ts`.

Mobile: only `mobile/src/features/estimate-authoring/{types.ts,leadPipelineApi.ts,staffEstimateApi.ts}` (Nurture stage value) and `mobile/src/features/notifications/DailyCriticalTasksControl.tsx` (handles lead items).

---

## 3. Verification status

### Passing

| Check | Result |
|---|---|
| Backend typecheck and build | Pass |
| Frontend typecheck and build | Pass |
| Backend suites for the changed areas | Pass, apart from the pre-existing failures below |
| Real-Mongo (replica-set) tests: follow-up write, floor plan reference, health ordering and writes, daily recalculation, past deals, deal-value lookup | Pass |
| Frontend suites for the changed areas | Pass |
| Browser check on the local app as Sales and as Super Admin | Pass for: create lead with all fields and floor plan, follow-up log, stage change, Lost and reopen, Nurture in and out, score and list order, benchmarks page, add and remove a past deal |

### Not done

- **Full backend and frontend suites on the final tree.** Only the suites for changed areas were run. Two earlier full-suite comparisons were taken under machine load and were too noisy to trust.
- **Not seen on screen** (automated tests only): overdue next action in Critical tasks, Red alert, the 14-day prompt, a suggestion on the comparison card, benchmark figures with five or more deals.
- **Narrow-width layout** of the new sections was not checked in a browser.

### Pre-existing failures on this branch (present on a clean checkout of `12aea138`)

- `backend/tests/leads.test.ts`: 4 tests (two draft-save 400s, two "commercial estimate approval handoff").
- `backend/tests/api-docs.test.ts` (7), `route-operation-registry.test.ts` (4), `authorization-policy.test.ts` (1): route and permission count assertions that were already out of date. The new routes are inventoried consistently; the gaps are unchanged.
- Frontend: about 214 failures, in authorization-contract, router, ai-estimator-knowledge, client, AskLisnoLauncher, `LeadEstimate*`, enterpriseTransport, some accessibility cases, and `AdminProjectsPage` (looks for a removed "Sales" selector).
- Mobile typecheck: one error in `design-plans/DesignSignoffPanel.tsx`.

Some backend suites fail intermittently (404, connection reset, hook timeout) when many files run in parallel and pass when run alone. Rerun a suspicious failure alone before investigating.

### Commands

```bash
cd backend && npm run typecheck
```
```bash
cd backend && npx vitest run tests/lead-follow-up.test.ts tests/lead-follow-up-domain.test.ts tests/lead-intake-initiation.test.ts tests/lead-floor-plan.test.ts tests/lead-health-service.test.ts tests/lead-health-domain.test.ts tests/lead-benchmarks-domain.test.ts tests/sales-benchmarks.test.ts tests/historical-deals.test.ts tests/daily-critical-lead-next-action.test.ts tests/daily-critical-lead-health.test.ts
```
```bash
cd backend && npx vitest run tests/lead-follow-up-mongo.replica-set.test.ts tests/lead-floor-plan-mongo.replica-set.test.ts tests/lead-health-mongo.replica-set.test.ts tests/lead-health-daily-mongo.replica-set.test.ts tests/sales-benchmarks-mongo.replica-set.test.ts tests/admin-projects-mongo.replica-set.test.ts
```
```bash
cd frontend && npm run typecheck
```
```bash
cd frontend && npx vitest run src/features/leads/LeadDashboard.test.tsx src/features/leads/LeadDetail.test.tsx src/features/leads/LeadQuickReview.test.tsx src/features/leads/LeadFollowUpDialog.test.tsx src/features/leads/LeadSiteScopeSection.test.tsx src/features/sales-benchmarks src/features/messages/DailyCriticalTasksPrompt.test.tsx src/features/admin/AdminProjectInitiationDialog.test.tsx
```

There is no lint script in this repository.

---

## 4. Things a successor must know

- **Restart the backend after backend changes.** `npm run dev` in `backend` runs without file watching. The frontend hot-reloads.
- **Local mail is live.** The local backend has real SMTP configured, so "Initiate project" sends a real invitation email to the client address entered. Do not create leads in the browser without the user's go-ahead and an address they name.
- **Local sign-in for testing.** Demo accounts for each role are defined in `backend/src/development/demo-account-catalog.ts` (loopback development only).
- **The floor plan storage reference is hidden by default.** `Lead.floorPlan.storageKey` and `uploadedById` are `select: false`. Only the repository reads them, using `LEAD_FLOOR_PLAN_INTERNAL_SELECT`. This was added because `GET /estimates` returns the stored lead document as-is. Any new aggregate on leads bypasses `select: false` and must not return the document raw.
- **A health-only lead write is not an edit.** In `repositories/mongo.ts`, `updateLead` does not change `updatedAt` when the change contains only `health` (or nothing), so recalculation does not reshuffle the "Recently updated" order.
- **`PATCH /leads/:leadId` is restricted.** It rejects `stage` (except start-estimate), `nextAction` and `nextActionAt` with `409 LEAD_CHANGE_REQUIRES_FOLLOW_UP`. Those change only through `POST /leads/:leadId/activities`.
- **Stage compare-and-set.** The follow-up write sends `expectedStage`; a mismatch returns `409 LEAD_STAGE_CONFLICT`.
- **Score settings live in one file:** `backend/src/contracts/lead-health.ts` (working hours, weekly follow-ups per stage, default stage targets, band thresholds). Changing a value means updating expectations in `backend/tests/lead-health-domain.test.ts`.
- **Three pieces of work share many files and are uncommitted together.** Splitting them into separate commits would have to be done by hand.

---

## 5. Known gaps and deviations from the deck

| Item | Detail |
|---|---|
| List order | Lowest score first, so Red sits above Amber. The deck says Amber on top. |
| Competitor name | Required only when the lost reason is "Chose a competitor". The deck says always. |
| Floor plan picker | Shown to Sales only; Admin and Super Admin can view but not upload. |
| System stage changes | Start estimate, estimate sent and client decision are recorded without the follow-up form. |
| Sending an estimate | Does not rescore the lead until its next change, the 09:00 run, or a backend start. Hooking it hung the estimate publication tests. |
| First score | Writes no audit row; later band changes do. |
| Existing leads | Show "No score yet" until their first follow-up; "Stage date not recorded" until their next stage change. |
| Benchmarks | Empty until five closed deals feed a figure. Past deals must be entered by a Super Admin. |
| Past deals | Need at least one stage date. |
| Average deal value | Skips a won lead whose project has an approved estimate but no stored finance record. |
| Lost leads | The estimate itself is not locked. |
| Admin project page | A Sales floor plan change does not refresh an already-open Admin page until reload. |
| Daily run | Repeats after a backend restart; safe to repeat. |
| Critical tasks panel | On 17 Dec it would not close with Escape or an outside click, only via "I have reviewed this list". Not confirmed whether this is the existing daily acknowledgment behaviour. |

---

## 6. Waiting on the client

These were my proposals; the client has not confirmed them.

1. Working hours for "first call within 2 working hours" (used: Monday to Saturday, 10:00–19:00 Asia/Kolkata, no holidays).
2. Follow-ups needed per week by stage (used: 2 for New lead, Estimate sent, Negotiation; 1 for the rest).
3. Default days per stage until five won deals exist (used: 2, 4, 5, 5, 5, 5, 10 in pipeline order).
4. Split inside SLA adherence (used: 10 points first call, 20 points next actions on time).
5. Budget bands beyond ₹15–20 L and ₹20–30 L (used: Under ₹10 L, ₹10–15 L, ₹30–50 L, ₹50 L–1 Cr, Above ₹1 Cr).
6. Lost-reason list and rooms list.
7. Whether Amber or Red should be at the top of the list.

---

## 7. What is left to build

| Order | Work | Slides | Status |
|---|---|---|---|
| 4 | Case studies: captured at project closure, matched to a lead, shared by a client-safe link | 10 | Not specified, not started |
| 5 | KPI and bonus: process score, client survey, "My performance" page, bonus ledger | 11, 12, 13 | Not specified, not started |

Client decisions needed before either can be specified:

- The bonus pool per project.
- Who may see another person's bonus.
- Whether the client survey goes by email or in the client portal.
- Whether a project can be closed when the client declines to share it as a case study.

Both touch areas outside the Sales screens (project closure by the Project Manager, a public client-safe link, client email, bonus money), so treat them as high-risk under `AGENTS.md`.

---

## 8. Suggested next steps

1. Decide whether to commit the three finished pieces together or split them, and commit.
2. Run the full backend and frontend suites with nothing else running, and compare failing test names against a clean checkout of `12aea138`.
3. Deploy to a test environment and run `node scripts/release.mjs verify-local` and the documented readiness checks, as `AGENTS.md` requires before any release claim.
4. Enter 25 to 30 past won and lost deals as Super Admin so benchmarks and the Progress factor use real medians.
5. Get the client's answers to section 6, adjust `contracts/lead-health.ts` and the picklists if needed.
6. Get the client's decisions in section 7, then write the case-studies spec.

---

## 9. Local data left by testing

- Lead "test 04 Villa": several test follow-ups, including a move to Lost and back and a move to Nurture and back; stage is Estimate in progress.
- Lead "test estimation fields": created by the user during testing, with a floor plan.
- No test past deal remains.
