# Lead health score and won-deal benchmarks

Classification: **Substantial** — backend and frontend, persistence, a new lead stage, derived scoring, the daily critical list, and a new Super Admin data-entry screen.

Source: client feedback deck "Lisno Platform developer feedback" (16 Dec 2026), slides 7, 8 and 9. Also one small display fix noted during testing.

This is the first of three specifications for the remaining Sales feedback. Case studies (slide 10) and KPI and bonus tracking (slides 11–13) follow as their own specifications; see "Sequence".

## Goal

- Give every open lead one health score from 0 to 100, with a Green, Amber or Red band, calculated by the backend from data the app already records.
- Put the leads that need attention at the top of the Sales list, alert the owner about Red leads, and prompt a decision when a lead has been Red for 14 days.
- Add a Nurture stage for leads that are not lost but not active.
- Show each lead against how won and lost deals moved, with a suggested next step from simple rules.
- Let the owner enter past won and lost deals so benchmarks have something to compare against from day one.

## Current behavior and evidence

- **No score exists.** Nothing in `backend/src` or `frontend/src` computes or stores lead health.
- **The inputs now exist** (uncommitted work on this branch):
  - follow-ups with type, outcome, time and the next action they set (`LeadActivity`);
  - every stage change with its date (`LeadStageTransition`, `Lead.stageEnteredAt`);
  - `Lead.nextActionAt` and `nextActionSource`; `leadTemperature`, `budgetBand`, `source`, `propertyType`.
- **No benchmarks exist**, and there is almost nothing to compute them from: stage dates are recorded only from this week, and closed leads before that have none.
- **Nine stages**, defined in `backend/src/contracts/lead-follow-up.ts` (`LEAD_STAGES`) and mirrored in the frontend and in three files under `mobile/src/features/estimate-authoring`. Won and Lost are the closed stages.
- **The lead list is ordered by last update** (`pageLeadsForOwner` sorts on `updatedAt`).
- **The daily critical list** (`daily-critical-tasks.service.ts`) already carries overdue lead next actions for Sales and, after 48 hours, Super Admin. A scheduled `tick()` runs it daily.
- **Working hours** are not defined for Sales. The only clock rule in the code is the chat window, 07:30–20:00 Asia/Kolkata (`domain/chat-hours.ts`).
- **Approved deal value** is held on the project finance baseline (`approvedContractTotalPaise`), in integer paise.
- **Display bug:** Quick review and the list row show "1BHK ·" with a dangling separator when the lead has no location.

## Scope

1. The health score, its four factors and three bands, stored on the lead and refreshed on every lead change and once a day.
2. Score and band on the lead list, lead page and Quick review; the list ordered by health.
3. Red alerts in the daily critical list, and the 14-day prompt.
4. A Nurture stage.
5. Benchmarks computed from closed deals, a comparison card on the lead page, and four action-plan rules.
6. A Super Admin screen to enter past won and lost deals, and a benchmarks view.
7. The dangling separator fix.

## Non-goals

- AI-written suggestions from follow-up notes (slide 9, "Then AI assist").
- Case studies and their matching; KPI, process score and bonus ledger. Action-plan text may mention case studies but does not link to any.
- CSV import of past deals.
- A holiday calendar.
- Recalculating history: no score is back-computed for past dates.
- Changing which stage transitions are allowed, or locking estimates on Nurture leads.
- Mobile screens, beyond accepting the new stage value so the mobile lead list does not break.

## Options considered

**Where the score lives**

1. **Recommended — stored on the lead, recalculated on every lead write and by a daily job.** The list can be ordered by it in the database, "Red for 14 days" has a start date to count from, and the screen can say when it was calculated.
2. Calculate on every read. Always current, but the list cannot be sorted by it without loading every lead, and the 14-day rule has no memory.

**Where past deals live**

1. **Recommended — a separate `HistoricalDeal` collection used only by benchmarks.** Past deals never appear in lead lists, critical tasks, project links or client invitations.
2. Create them as ordinary leads with a "historical" flag. One model, but every lead consumer would need to learn to skip them, and they have no real client or project.

## Requirements

### Health score

Scored: every lead whose stage is open and not Nurture. Won, Lost and Nurture leads have no score.

A lead with no recorded stage date and no follow-up (leads from before the follow-up log) shows "No score yet" until its first follow-up.

| Factor | Points | Rule |
|---|---|---|
| SLA adherence | 30 | **First call (10):** a follow-up of any type logged within 2 working hours of lead creation. Full points while that window is still open. **Next actions (20):** 20 × (next actions followed up on or before their date ÷ next actions that have come due). Full points when none has come due yet. |
| Interaction frequency | 25 | 25 × min(1, follow-ups in the last 7 days ÷ follow-ups the stage needs per week). For a lead younger than 7 days the need is pro-rated by its age. |
| Interaction type | 20 | The best contact in the last 14 days: Meeting, Site visit or Design meeting with outcome Reached or Asked for time → 20; Call with those outcomes → 14; WhatsApp with those outcomes → 8; only No answer or Not interested, or no follow-up → 0. |
| Progress | 25 | Days in the current stage against the won-deal median for that stage: at or under the median → 25; falling in a straight line to 0 at twice the median. |

Follow-ups needed per week: New lead 2, Contacted 1, Site visit 1, Design meeting 1, Estimate in progress 1, Estimate sent 2, Negotiation 2.

Progress uses the benchmark median when at least 5 won deals have a recorded time in that stage. Otherwise it uses default targets and the screen says so: New lead 2 days, Contacted 4, Site visit 5, Design meeting 5, Estimate in progress 5, Estimate sent 5, Negotiation 10.

Working hours for the first-call rule: Monday to Saturday, 10:00 to 19:00 Asia/Kolkata. A lead created outside those hours starts its 2 hours at the next opening.

The total is rounded to a whole number. Bands: **Green 70–100**, **Amber 40–69**, **Red 0–39**.

The lead stores the score, band, the four factor points, the date the current band began, and when it was calculated. It is recalculated whenever the lead, its follow-ups or its stage change, and once each morning for every open lead.

### Where it shows

- **Lead list:** a band label with the score on each row ("Amber 46"). Default order: lowest score first, so Red then Amber then Green; unscored leads after them; Nurture, Won and Lost last. The stage filter and search still apply.
- **Lead page and Quick review:** the score, band, the four factors with their points, and "Calculated 17 Dec 2026, 9:00 am".
- Bands use a text label as well as color.

### Alerts and the 14-day rule

- **Red, Super Admin:** each Red lead appears in every Super Admin's daily critical list, linking to the admin project page.
- **Red for 14 days, Sales:** once a lead has been Red for 14 days, it appears in its owner's daily critical list as "Move to Nurture or Lost", and the lead page shows the same prompt above the stage control. The app does not move the lead itself.
- **Amber:** no alert; the list order brings it up.

### Nurture stage

- A tenth stage, "Nurture", open (not closed), shown after Negotiation in the stage control and filters.
- Moving a lead to Nurture goes through the follow-up form like any stage change, and requires "Client said" as the reason.
- A Nurture lead still needs a next action; its date may be up to 30 days ahead instead of 7.
- Nurture leads are not scored and raise no Red alert. An overdue next action on a Nurture lead reaches the critical list like any other.
- Moving out of Nurture to any open stage restarts scoring.

### Benchmarks

Calculated from closed deals: leads that reached Won or Lost with recorded stage dates, plus entered past deals.

| Benchmark | Detail |
|---|---|
| Median days in each stage | Separately for won and for lost deals |
| Stage-to-stage conversion | Of deals that entered a stage, the share that reached the next one |
| Conversion by source and by budget band | Won ÷ closed, per source and per band |
| Average deal value | Mean approved contract value of won deals, in whole rupees |
| Median days to close | From creation to Won |

A figure is shown only when at least 5 closed deals feed it; otherwise the screen says "Not enough closed deals yet (n of 5)".

### Comparison card on the lead page

- For the lead's current stage: days this lead has spent in it, the won median and the lost median, as three labelled bars with their numbers.
- "Suggested next step", from the first matching rule:

| If | Then |
|---|---|
| In Site visit longer than the won median + 3 days | "Book the design meeting and share 2 matching case studies." |
| Estimate sent and no follow-up with outcome Reached for 5 days | "Call to walk through the estimate; offer the next tier down." |
| In Negotiation longer than 10 days | "Set up a closing meeting with the owner." |
| None of the above | No suggestion is shown |

- The fourth rule from the deck is for the owner: when the same lost reason occurs 3 or more times at one stage, the benchmarks view flags it ("Price too high — 3 losses at Estimate sent").

### Past deals and the benchmarks view (Super Admin)

- A "Sales benchmarks" page for Super Admin with the tables above, the lost-reason flags, and a "Past deals" list with "Add past deal".
- A past deal records: outcome (Won or Lost), source, budget band, property type, the date it entered each stage it passed through (each optional, in stage order, not in the future), closed date, lost reason (required when Lost), and deal value in rupees (optional, Won only).
- Past deals can be edited and removed by a Super Admin. Each carries who entered it and when.
- Sales sees benchmarks only through the comparison card on their own leads.

### Display fix

- Quick review and the list row show the property type alone when the lead has no location.

## Data and API impacts

### Persistence

- `Lead` gains `health`: `{ score, band, factors: { sla, frequency, interactionType, progress }, bandSince, progressBasis ("benchmark" | "default"), calculatedAt }`, or null when unscored. An index supports ordering an owner's leads by score.
- `LEAD_STAGES` gains `nurture`. Stage lists in the frontend and the three mobile files are updated to accept and label it.
- New `HistoricalDeal` collection as described above, with `enteredById` and timestamps. Deal value is stored in integer paise; the form takes whole rupees and the conversion is explicit at that boundary.
- Memory and Mongo repositories are kept in step.

### Backend

- `domain/lead-health.ts`: pure functions for the four factors, the total, the band and the working-hours window, taking the lead, its follow-ups, its transitions, the benchmark medians and the clock.
- `domain/lead-benchmarks.ts`: pure functions for medians, conversions and the action-plan rules.
- A lead-health service that recalculates one lead inside the same transaction as the write that changed it, and all open leads from the existing daily scheduler.
- The daily critical list gains two item kinds: `lead_health_red` (Super Admin) and `lead_health_red_14d` (owning Sales).

### API

- Lead list and detail include `health`. The list accepts `sort=health` (the default for Sales) and `sort=updated`.
- Lead detail includes `benchmark`: the three figures for the current stage and the suggested next step, or the "not enough deals" state.
- `GET /sales-benchmarks` — the benchmark tables and lost-reason flags.
- `GET`, `POST /historical-deals`; `PATCH`, `DELETE /historical-deals/:id`.
- The follow-up write accepts `stage: "nurture"` with its rules.
- New route operations and two permissions: `sales.benchmarks.read` and `sales.historical_deals.manage`. OpenAPI and the route registry are updated.

### Permissions

| Actor | Own lead health and comparison card | Benchmarks page | Past deals |
|---|---|---|---|
| Sales, lead owner | Yes | No | No |
| Sales, not owner | No (404) | No | No |
| Super Admin | Yes, any lead | Yes | Add, edit, remove |
| Admin | On the admin project page, read-only | Yes, read-only | No |
| Designer, Client, others | No | No | No |

### Audit

- Past deal add, edit and remove are audited under the actor's ID.
- A band change is audited on the lead (`lead_updated`, old and new band). Routine recalculation that does not change the band writes no audit row.

## Constraints and invariants

- The score and benchmarks are derived on the backend only; the frontend displays them and never calculates them.
- The same inputs and clock always give the same score.
- A stale score is never shown as current: the calculation time is always displayed.
- Stage, source, band and reason keys are stored; labels are presentation.
- Benchmarks never mix past-deal data into lead lists, client records or finance figures.
- Deal value is integer paise internally.
- No feature switch, no environment-specific behavior, no new dependency.

## Risks

- **Thin data.** With few closed deals, Progress runs on default targets and most benchmark figures read "Not enough closed deals yet". The score is real but a quarter of it rests on defaults until past deals are entered.
- **Assumed weights.** The deck gives the four factor totals but not the formulas inside them, the per-stage follow-up needs, the default stage targets or the working hours. Those are my proposals and change the scores materially.
- **Existing leads** show "No score yet" until their first follow-up, so the list will look sparse at first.
- **Daily recalculation load** grows with open leads; it runs once a day in the existing scheduler.
- **A new stage** touches every place that lists stages, including the mobile app's lead list. A missed list would show a raw key or drop the lead from a filter.
- **Alert volume.** Every Red lead reaches every Super Admin's critical list daily.
- **Uncommitted base.** This builds on two earlier pieces of uncommitted work in the same files.

## Acceptance criteria

1. With a fixed clock and fixed follow-ups, each factor returns the points the table gives, including the edges: first call exactly at 2 working hours, a lead created on Saturday evening, a lead younger than 7 days, and time in stage exactly at the median and at twice the median.
2. Scores 39, 40, 69 and 70 map to Red, Amber, Amber and Green.
3. Logging a follow-up or changing stage updates the stored score in the same transaction; a failed write leaves the old score.
4. The daily job recalculates every open lead, leaves Won, Lost and Nurture leads unscored, and running it twice gives the same result.
5. A lead from before the follow-up log shows "No score yet" and is not Red.
6. The Sales list defaults to lowest score first, with unscored and closed leads last, and keeps that order across pages; search and stage filter still work.
7. The lead page and Quick review show the score, band, four factor points and calculation time, and say when Progress used default targets.
8. A Red lead appears in a Super Admin's critical list and not in another Sales user's; after 14 days Red it appears in its owner's list and the lead page shows the prompt; an Amber lead raises nothing.
9. Moving a lead to Nurture requires the reason and a next action within 30 days, removes its score, and it reappears scored when moved back.
10. With two Sales users, neither sees the other's lead health; benchmarks and past-deal routes return a denial for Sales and for a Designer.
11. A Super Admin can add, edit and remove a past deal; dates out of stage order or in the future, a Lost deal without a reason, and a negative value are rejected with field messages.
12. With fewer than 5 closed deals for a figure the screens show "Not enough closed deals yet"; with 5 or more, medians and conversions match hand-calculated values for a fixture with unequal won and lost deals.
13. The comparison card shows the three figures for the current stage and the first matching suggestion, and no suggestion when no rule matches.
14. Three losses with the same reason at one stage raise a flag on the benchmarks view; two do not.
15. A lead in Nurture shows the stage label everywhere stages appear in the web app, and the mobile lead types accept the value.
16. Quick review and the list row show "1BHK" with no trailing separator when location is empty.
17. Bands are distinguishable without color; new controls are keyboard-operable with accessible names.

## Assumptions

- "Alert to you" means every active Super Admin.
- A "touch" is one logged follow-up of any type.
- A next action counts as done when a follow-up is logged on or before its date.
- Days are Asia/Kolkata calendar days; time in stage for the Progress factor counts whole days.

## Open decisions

Each has a recommended default that the plan will follow unless changed at approval. The first four change the scores and need the client's view.

1. **Working hours.** Recommended: Monday to Saturday, 10:00–19:00 Asia/Kolkata, no holidays.
2. **Follow-ups needed per week, by stage.** Recommended: the list above. The deck gives only "2 a week in Negotiation".
3. **Default stage targets** used until 5 won deals exist. Recommended: the list above.
4. **Split inside SLA adherence.** Recommended: 10 points for the first call, 20 for next actions on time.
5. **List order.** The deck says Amber goes to the top. Recommended: lowest score first, so Red leads are not hidden under Amber ones. Alternative: Amber first, as written.
6. **Minimum sample.** Recommended: 5 closed deals before a benchmark is shown.
7. **Nurture next-action window.** Recommended: 30 days.
8. **Who sees benchmarks.** Recommended: Super Admin and Admin see the page; Sales sees only the card on their own leads.

## Sequence

| Order | Specification | Why this order |
|---|---|---|
| 1 | This one: health score, Nurture, benchmarks, past deals | Uses data already recorded; needed by the KPI page's "Health mix" |
| 2 | Case studies (slide 10) | Needs a project-closure step for the Project Manager and a client-safe public link, both outside the Sales screens |
| 3 | KPI and bonus (slides 11–13) | Needs the process score inputs, a client survey sent by the app, and the client's decision on the bonus pool per project |

Client decisions needed before specifications 2 and 3: the bonus pool per project; who may see another person's bonus; whether the client survey goes by email or in the client portal; and whether a project may be closed when the client declines to share.

## Rollout and rollback

- Additive schema: one new lead field, one new stage value, one new collection. No migration, seed or backfill; past deals are entered by hand through the new screen.
- Rollback is a code revert. Leads left in Nurture would need moving to another stage first, because the previous code does not know the value.
- Not part of this work: deployment, production changes, commits or client communication.
