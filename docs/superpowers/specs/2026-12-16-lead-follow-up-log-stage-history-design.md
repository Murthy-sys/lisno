# Lead follow-up log and stage history

Classification: **Substantial** — backend and frontend, persistence, an existing API contract, a workflow rule and the daily critical list.

Source: client feedback deck "Lisno Platform developer feedback" (16 Dec 2026), slides 4–6, and a live test as Sales on the local app on 16 Dec 2026.

## Goal

Make every Sales touch and every lead stage change leave a dated, attributable record, so that:

- Sales can log a follow-up in about 20 seconds from the lead page and from Quick review;
- a stage change cannot be saved without a follow-up, and a Lost lead cannot be saved without a reason;
- every open lead always carries a next action with a date, and an overdue one reaches the daily critical list;
- the app stores when a lead entered each stage, which the later health score (slide 7) and won-deal benchmarks (slide 8) need.

## Current behavior and evidence

Verified in code and in the running app.

- **Stage changes are silent.** `LeadDetail.tsx` sends `PATCH /leads/:leadId { stage }` straight from the dropdown. In the live test, moving a lead to Contacted and then to Lost saved immediately with no dialog, note, outcome or date.
- **No stage dates.** `Lead` (`backend/src/models/Lead.ts`) has `stage` and `updatedAt` only. `lead.service.ts` writes a generic `lead_updated` audit row with old and new stage; nothing the lead screens read.
- **Lost has no reason.** No `lostReason` or competitor field exists. A Lost lead still shows "Continue estimate" because `lost` is in `estimateStartedStages` in `LeadDetail.tsx`.
- **Follow-ups cannot be recorded from the UI.** `POST /leads/:leadId/activities` exists with permission `estimation.lead_activity.create`, and `addLeadActivity` exists in `leadsApi.ts`, but no component calls it. Quick review (`LeadQuickReview.tsx`) lists activities read-only; the lead page shows none.
- **Activity shape is too thin.** `LeadActivity` stores `type` (`call | whatsapp | meeting | email | note`), a required `note` and `occurredAt`. There is no outcome, next action, or stage before/after, and no site-visit or design-meeting type.
- **Next action is not enforced after creation.** `nextAction` and `nextActionAt` are required on the model, but nothing stops the date sitting in the past. The lead list labels a row "Overdue" by calendar day (`nextActionTiming` in `LeadDashboard.tsx`).
- **Overdue next actions do not reach Critical tasks.** `daily-critical-tasks.service.ts` builds items from chat actions, workflow tasks and design requirements only. In the live test, 20 leads showed "Overdue" while the Critical tasks panel reported nothing open.
- **System transitions also change stage.** `estimate-publication.service.ts` sets `estimate_sent` (or `won` for a pre-approved estimate) and `estimate-decision.service.ts` sets `won`, both through direct Mongoose updates in a transaction. Both stamp `nextActionAt` with the moment of the write, so those next actions are overdue from the next day by construction.
- **"Start estimate" changes stage too.** `LeadDetail.tsx` patches the stage to `estimate_in_progress` before opening the estimate.
- **Date display.** Quick review renders the next-action date and follow-up times with `toLocaleString()`, producing values such as "21/10/2026, 00:00:00".

## Scope

In scope:

1. A "Log follow-up" form, opened by a button on the lead page and in Quick review, and automatically when Sales picks a different stage.
2. Richer immutable follow-up records and a follow-up timeline on the lead page and in Quick review.
3. A stage history: an immutable record of every stage transition, manual or system, plus the date the lead entered its current stage.
4. Lost reason and competitor capture.
5. Next-action rules for Sales-entered follow-ups, and overdue lead next actions in the daily critical list for Sales and, after 48 hours, for Super Admin.
6. Readable dates in Quick review.

## Non-goals

- The health score, colour bands and list ordering (slide 7); benchmarks, suggested next steps and action-plan rules (slide 8). This work only stores the data they need.
- Create-lead changes (slide 3): new site and scope fields, the budget band picklist, and a selectable next action at initiation. The Quick review budget showing "₹— – ₹—" belongs with that work.
- A "Nurture" stage, or any change to the nine existing stages or to which transitions are allowed.
- Locking or closing an estimate when its lead is Lost. Only the lead page call-to-action changes.
- Backfilling stage dates or follow-ups for existing leads. No migration is part of this work.
- Changing the Super Admin dashboard's existing `lead_next_action_overdue` risk factor.
- Changing who can read or write leads.

## Options considered

**Where stage history lives**

1. **Recommended — a separate immutable `LeadStageTransition` collection, plus `stageEnteredAt` on the lead.** Every writer of `stage` appends one row. System transitions are recorded without pretending a Sales touch happened, so the later interaction-frequency score counts only real follow-ups.
2. Record stage changes only as follow-up activities with stage before/after. Simpler, but system transitions would need fake activities and would distort touch counts.
3. Derive history from `lead_updated` audit rows. No new storage, but audit rows are not a product read model and the system transitions do not write them in the same shape.

**How follow-ups are written**

1. **Recommended — extend the existing `POST /leads/:leadId/activities`.** The route, permission and registry entry already exist and no UI consumer depends on the current body, so the contract can change without a compatibility path.
2. Add a new `POST /leads/:leadId/follow-ups` route and leave the old one. Two write paths for the same record, and the old one would bypass the new rules.

## Requirements

### Follow-up form

Fields, in order:

| Field | Rule |
|---|---|
| Type | Required. Call, WhatsApp, Meeting, Site visit, Design meeting. |
| Outcome | Required. Reached, No answer, Asked for time, Not interested. |
| Client said | Optional, one line, at most 280 characters. |
| Next action | Required unless the resulting stage is Won or Lost. Picklist: Call, WhatsApp, Meeting, Site visit, Design meeting, Send estimate. |
| Next action date | Required with Next action. A calendar date in Asia/Kolkata, today to today + 7 days inclusive. |
| Lost reason | Shown and required only when the resulting stage is Lost. Picklist: Price too high, Chose a competitor, Timeline mismatch, Project on hold, Not reachable, Scope not a fit, Other. |
| Competitor name | Shown only when the resulting stage is Lost. Required when the reason is "Chose a competitor"; optional otherwise. At most 120 characters. |

- "Other" as the lost reason requires "Client said" to be filled.
- The form shows the stage change it will record ("Contacted → Site visit") when opened from the stage dropdown, and "Stage unchanged" when opened from the button.
- Cancelling or closing the form leaves the lead's stage unchanged and the dropdown back on the saved value.
- The follow-up time is the server clock at save. Sales does not enter it.

### Stage changes

- Picking a different stage in the dropdown opens the form; the stage is saved only together with the follow-up, in one transaction.
- "Start estimate" keeps working without the form. It is recorded as a stage transition with source `estimate_started`.
- System transitions (estimate published, estimate decision) are recorded with their own source and no follow-up.
- A transition row is written only when the stage actually changes.
- Moving a lead out of Lost clears the lead's current lost reason and competitor; the earlier follow-up keeps them.
- A Lost lead page shows the lost reason and competitor in place of the "Start estimate" / "Continue estimate" button. Moving the stage back restores the button.

### Timeline and time in stage

- The lead page gains a "Follow-ups" section with a "Log follow-up" button and a newest-first timeline. Quick review gains the same button above its existing list.
- Each entry shows type, outcome, who logged it, when, the client-said line, the next action and date it set, and the stage change if any.
- System stage transitions appear in the lead page timeline as stage-change entries with their source.
- The lead page header, Quick review and each lead list row show "In this stage N days". A lead with no recorded entry date shows "Stage date not recorded".
- Follow-ups recorded before this change render with the fields they have; missing fields are omitted, not invented.
- Dates in Quick review read "17 Dec 2026"; follow-up times read "17 Dec 2026, 4:30 pm".

### Next action and critical tasks

- A Sales-entered next action is overdue once the Asia/Kolkata calendar date is later than its date. This matches the list's existing "Overdue" label.
- The daily critical list for a Sales user includes each lead they own whose stage is not Won or Lost, whose next action was set at initiation or by a follow-up, and whose next action is overdue.
- The daily critical list for a Super Admin includes the same leads across all owners once they have been overdue for 48 hours or more.
- Next actions written by workflow services (for example "client estimate decision") are not counted until Sales logs a follow-up that replaces them.
- Leads with no recorded next-action source (all existing leads) are not counted until a follow-up is logged.
- Each item links to the lead page for Sales and to the admin project page for Super Admin.

## Data and API impacts

### Persistence

- **`LeadActivity`** (immutable, existing): `note` becomes optional and holds "Client said". New optional immutable fields: `outcome`, `nextActionType`, `nextActionAt`, `stageBefore`, `stageAfter`, `lostReason`, `competitorName`. `type` gains `site_visit` and `design_meeting`; `email` and `note` remain readable for existing rows but are no longer accepted for new ones.
- **`LeadStageTransition`** (new, immutable): `id`, `leadId`, `fromStage` (null at creation), `toStage`, `occurredAt`, `actorId`, `source` (`initiation | follow_up | estimate_started | estimate_published | estimate_decision`), `activityId` (null unless source is `follow_up`). Indexed by `leadId` and `occurredAt`.
- **`Lead`**: new `stageEnteredAt` (null for existing leads), `lostReason`, `competitorName`, and `nextActionSource` (`initiation | follow_up | workflow`, null for existing leads). `nextAction` keeps holding a display label so existing readers are unaffected; the stable key lives on the activity.
- Memory and Mongo repositories both gain the transition append/list operations and the new lead and activity fields.

### Stage writers to update

| Writer | Change |
|---|---|
| `lead.service.ts` create, and both `createLead` calls in `admin-project.service.ts` | Write the initial transition; set `stageEnteredAt` and `nextActionSource: "initiation"`. |
| `lead.service.ts` addActivity | Becomes the follow-up write: activity, lead update, transition when the stage changes, audit — one transaction. |
| `lead.service.ts` update | See PATCH below. |
| `estimate-publication.service.ts`, `estimate-decision.service.ts` | In the existing session: write a transition when the stage changes, set `stageEnteredAt`, set `nextActionSource: "workflow"`. |

The three `project-workflow.service.ts` sites that only rewrite the next action of an already-Won lead are left unchanged.

### API

- **`POST /leads/:leadId/activities`** — new body: `type`, `outcome`, `note?`, `nextActionType?`, `nextActionDate?` (`YYYY-MM-DD`), `stage?` (target stage), `expectedStage` (the stage the client last saw), `lostReason?`, `competitorName?`. The old body is no longer accepted. Returns the activity and the updated lead.
  - `409 LEAD_STAGE_CONFLICT` when `expectedStage` is not the lead's current stage.
  - `400 VALIDATION_ERROR` with per-field messages for every rule in the form table; the server is authoritative.
- **`PATCH /leads/:leadId`** — `stage` is accepted only for the start-estimate transition (to `estimate_in_progress` from New lead, Contacted, Site visit or Design meeting). Any other `stage`, and any `nextAction` or `nextActionAt`, is rejected with `409 LEAD_CHANGE_REQUIRES_FOLLOW_UP`.
- **`GET /leads`, `GET /leads/:leadId`** — add `stageEnteredAt`, `lostReason`, `competitorName`, `nextActionSource`. The detail response also adds `stageHistory`.
- **`GET /leads/:leadId/activities`** — add the new fields and `actorName`.
- **`GET /daily-critical-tasks/current`** and the scheduled daily list — a new item kind `lead_next_action` with `leadId`, `projectId` (nullable), `projectName`, `title`, `dueAt`.
- No new route operation or permission. OpenAPI entries for the routes above are updated; runtime Zod validation stays authoritative.

### Permissions (unchanged)

| Actor | Read lead and follow-ups | Log follow-up / change stage |
|---|---|---|
| Sales, lead owner | Yes | Yes |
| Sales, not owner | No (404) | No (404) |
| Super Admin | Yes | No (`deny_personal`) |
| Designer on an approved project | Lead only, not follow-ups | No |
| Others | No | No |

### Audit

- A follow-up writes `lead_activity_added` with type, outcome, next-action key, stage before/after and lost reason; when the stage changes it also writes `lead_updated` with old and new stage, as today. Each row carries the actual actor ID.
- Free text (client said, competitor name) is not copied into audit values.
- System transitions keep their existing audit events; no new audit action is added.

## Constraints and invariants

- Follow-ups and stage transitions are immutable history; nothing edits or deletes them.
- Stage, follow-up, transition and audit commit together or not at all. Transactional paths need a Mongo replica set; transaction semantics are not weakened for tests.
- Lead ownership checks stay in `lead.service.ts`; the frontend only mirrors them.
- Stable keys (`nextActionType`, `lostReason`, stage, source) are stored; labels are presentation.
- The approval, publication and decision logic in the estimate services is not altered beyond the added lead-history writes inside their existing transactions.
- No feature switch and no environment-specific behavior; local and production behave the same.
- No new dependency.

## Risks

- **Sensitive transactional services.** Publication and decision are immutable-approval paths. The added writes must not change their conflict or idempotency behavior; a retried publication that does not change the stage must not write a second transition.
- **Existing leads have no stage date.** They show "Stage date not recorded" until their next transition, and are absent from the critical list until a follow-up is logged. The later health score will have the same gap for them.
- **Two meanings of "overdue".** The Super Admin dashboard flags a lead as overdue from the timestamp itself, this work from the next calendar day. They can disagree for one day.
- **Manual Won and reopening** remain possible from the dropdown, as today, including on leads whose project is already in execution.
- **Contract change on an existing endpoint.** Safe only because no UI calls it; any external script posting the old activity body would start failing.
- **Daily critical list volume.** If Sales does not adopt the log, the Super Admin list grows after 48 hours. That is the client's stated intent.

## Acceptance criteria

1. As the owning Sales user, "Log follow-up" on the lead page and in Quick review saves a follow-up with type, outcome, next action and date; it appears at the top of both timelines without a reload, with the logger's name and time.
2. Picking a new stage opens the form; cancelling leaves the stage unchanged; saving stores the follow-up, the new stage, a transition row and `stageEnteredAt` together.
3. Saving with a missing type, outcome, next action or date, a past date, or a date more than 7 days ahead is rejected by the server with a field message, and the form shows it.
4. Moving to Lost without a reason is rejected; "Chose a competitor" without a competitor name is rejected; "Other" without "Client said" is rejected. Won and Lost save without a next action.
5. A Lost lead page shows the reason and competitor and no estimate button; moving it back to an open stage restores the button and clears the current reason.
6. A direct `PATCH` with `stage: "lost"`, or with `nextActionAt`, returns `409 LEAD_CHANGE_REQUIRES_FOLLOW_UP` and changes nothing. "Start estimate" still works and records an `estimate_started` transition.
7. Two saves against the same lead with the same `expectedStage` result in one success and one `409 LEAD_STAGE_CONFLICT`, with exactly one transition written.
8. Publishing an estimate and recording an estimate decision each write one transition with the right source when the stage changes, and none when it does not, including on retry.
9. A newly initiated lead has an `initiation` transition and `stageEnteredAt`; the lead page, Quick review and list row show "In this stage 0 days". An existing lead shows "Stage date not recorded".
10. With two Sales users owning different leads: an overdue Sales-entered next action appears in its owner's critical list only, not the other's; after 48 hours it also appears for Super Admin; Won, Lost, workflow-sourced and source-less leads never appear.
11. A non-owner Sales user gets 404 on the follow-up write and read; Super Admin can read follow-ups but gets a denial on write.
12. If any part of the follow-up write fails, no activity, stage change, transition or audit row is left behind.
13. Quick review shows the next-action date as "17 Dec 2026" and follow-up times as "17 Dec 2026, 4:30 pm".
14. The form is keyboard-operable, fields have accessible names, errors are announced, and it is usable at the narrow width the lead page already supports.

## Assumptions

- "You" on slide 6 means every active Super Admin, not one named person.
- Follow-up time is the time of logging; back-dating is not offered.
- The existing `email` and `note` activity types are dropped from new writes because the client's list has five types.
- No external integration posts to `POST /leads/:leadId/activities` today.
- Leads created through the legacy `POST /leads` are treated the same as initiated leads.

## Open decisions

Each has a recommended default that the plan will follow unless changed at approval.

1. **Competitor name on Lost.** The slide says "reason + competitor name, required". Recommended: require the competitor only when the reason is "Chose a competitor", to avoid "NA" entries. Alternative: always required.
2. **Lost reason list.** Recommended: the seven values in the form table. The client has not supplied a list.
3. **Next action list.** Recommended: Call, WhatsApp, Meeting, Site visit, Design meeting, Send estimate. Slide 3 names only Call, Site visit and Design meeting.
4. **Existing open leads.** Recommended: no backfill; they join the critical list after their first logged follow-up. Alternative: a separately approved, dry-run-first backfill that stamps `nextActionSource` and derives stage dates from audit rows.
5. **Follow-up on "Start estimate".** Recommended: no form, recorded as a system transition. Alternative: require the form there too, at the cost of a blocking step before every estimate.

## Rollout and rollback

- Additive schema only: new optional fields and one new collection. No data migration, seed or backfill.
- Existing leads and activities remain valid and readable.
- Rollback is a code revert; the new fields and collection are ignored by the previous code. Follow-ups written in the new shape that have no `note` would fail the previous model's required-`note` validation on read-modify-write, but activities are append-only, so no such write occurs.
- Not part of this work: deployment, production changes, commits or client communication.
