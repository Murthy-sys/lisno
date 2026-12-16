# Lead management — current state, gaps and what to develop

Date: 16 Dec 2026
Basis: client deck "Lisno Platform developer feedback", slides 2–7; code review; live test on the local app as the Sales demo user.

Not tested: submitting a new lead. Local mail is live, so it would send a real invitation email. The form was inspected without submitting.

## Summary

| # | Sales need (slide 2) | Status | In one line |
|---|---|---|---|
| 1 | Create lead | Partly | Form works; site and scope fields missing; budget is free text; next action locked |
| 2 | Track lead health | Missing | No follow-up log on screen, no stage dates, no score |
| 3 | Lead movement vs closed deals | Missing | No stage history to compare against |
| 4 | Case studies from closed projects | Missing | No library; closure data not captured |
| 5 | KPI and bonus tracking | Missing | No KPI page, targets or bonus ledger |

Slides 3–7 cover needs 1 and 2 in detail; the rest of this report follows them.

## 1. What exists today

| Area | What works |
|---|---|
| Lead list | "Lead workspace" with search, nine stage filters, estimate status and value, created date, next action with an Overdue / Due today label |
| Create lead | "Initiate project" form with 15 fields: client name, email, mobile, native place, languages, preferred language, project name, city, property type, category, tentative budget, closure date, source, next action, next action date. Creates the project and lead and invites the client |
| Quick review | Side panel with contact details, budget, next action and a read-only follow-ups list |
| Lead page | Contact header, stage dropdown with nine stages (New lead to Won / Lost), estimate steps, client requirements |
| Stages | Sales can change stage manually; publishing an estimate and the client's decision also move it automatically |
| Follow-ups (backend only) | An endpoint to save and list follow-ups exists, with Sales permission, storing type, note and time |
| Critical tasks | Daily list of critical chat actions, overdue workflow tasks and design requirements |

## 2. What is missing or broken

### Create lead (slide 3)

| # | Gap | Detail |
|---|---|---|
| 1 | Site and scope fields | No site address or builder project, carpet area, possession / key date, rooms in scope, floor plan upload, decision makers, referred-by name, lead temperature |
| 2 | Budget is free text | Not a band picklist, so it cannot drive a score or a case-study match |
| 3 | Next action is locked | The field is disabled and always saves "Estimation" |

### Lead review (slide 4)

| # | Gap | Detail |
|---|---|---|
| 4 | Budget shows "₹— – ₹—" | Seen on a lead whose saved budget was "1500000". The form saves one field; the panel reads two others that are never filled |
| 5 | Date format | Next action shows as "21/10/2026, 00:00:00" instead of "21 Oct 2026" |
| 6 | No way to add a follow-up | The panel lists follow-ups but has no button; the lead page has no follow-up section at all |
| 7 | Small display bugs | Property shows "1BHK ·" with a dangling dot when location is empty; stage shows in lowercase |

### Stage changes (slide 5)

| # | Gap | Detail |
|---|---|---|
| 8 | Stage changes are silent | Moving to Contacted saved instantly: no note, outcome or next date asked |
| 9 | No stage dates | Nothing records when a lead entered a stage, so time-in-stage cannot be measured |
| 10 | Lost needs no reason | Moving to Lost saved instantly; no reason or competitor field exists |
| 11 | Lost lead still looks open | It keeps "Continue estimate", the "Estimate preparation" status and "Next action: Estimation" |
| 12 | No trace in follow-ups | After three stage changes the follow-up list was still empty |

### Follow-up log (slide 6)

| # | Gap | Detail |
|---|---|---|
| 13 | No "Log follow-up" form | Not on the lead page, not in Quick review, not on stage change |
| 14 | Stored data too thin | No outcome, next action, next action date, or stage before / after; types lack Site visit and Design meeting |
| 15 | Next action rules | A lead can sit with a past date indefinitely; no 7-days-ahead limit |
| 16 | No escalation | 20 leads showed "Overdue" while Critical tasks showed nothing; no 48-hour escalation to the owner |

### Health score (slide 7)

| # | Gap | Detail |
|---|---|---|
| 17 | No score | No 0–100 score, no SLA, frequency, interaction-type or progress factors |
| 18 | No bands or alerts | No Green / Amber / Red, no amber-first ordering, no red alert, no 14-day rule |
| 19 | No Nurture stage | The red-for-14-days rule needs one |
| 20 | Nothing else for Sales | Sidebar has only "Project messages" and "Leads & estimates" |

## 3. What we should develop

In dependency order. Each phase is usable on its own.

| Phase | Build | Closes gaps | Depends on |
|---|---|---|---|
| A. Quick fixes | Budget display in Quick review, date format, dangling dot, stage label | 4, 5, 7 | Nothing |
| B. Follow-up log and stage history | "Log follow-up" form on the lead page and Quick review, opened automatically on stage change; follow-up timeline; a dated record of every stage change; Lost reason and competitor; next-action rules; overdue leads in Critical tasks for Sales and, after 48 hours, Super Admin | 6, 8–16 | Nothing |
| C. Create-lead upgrade | Site and scope fields, floor plan upload, budget band picklist, selectable next action, lead temperature | 1, 2, 3 | Client to confirm budget bands |
| D. Health score | 0–100 score from the four factors, colour bands, amber-first list, red alert, 14-day rule, Nurture stage | 17–19 | B (needs follow-ups and stage dates); C for budget bands |
| E. Later needs | Won-deal benchmarks and action plan, case-study library, KPI and bonus tracking | 20, slide 2 items 3–5 | B and D |

Why this order: the score in D is calculated from follow-ups and stage dates, which do not exist until B is live and has collected some data. A is small and independent, so it can ship first or alongside B.

## 4. Decisions needed from the client

1. Budget bands for the picklist (the deck shows ₹15–20 L, ₹20–30 L as examples).
2. Lost reason list, and whether competitor name is required for every Lost lead or only when a competitor won.
3. Next action list (the deck names Call, Site visit, Design meeting).
4. Working hours for the "first call within 2 working hours" rule.
5. Whether existing leads should be backfilled or start clean from go-live.

## 5. Status of the work

- A specification for phase B is drafted: `docs/superpowers/specs/2026-12-16-lead-follow-up-log-stage-history-design.md`. It is not approved and nothing is implemented.
- During testing, the stage of the local lead "test 04 Villa" was changed three times and restored.
