# Create lead: site and scope fields, budget band and next action

Classification: **Substantial** — backend and frontend, persistence, the project-initiation contract, and a new authenticated file upload.

Source: client feedback deck "Lisno Platform developer feedback" (16 Dec 2026), slide 3, "Add these fields" and "Change these".

## Goal

Let Sales capture the site and scope of a lead when it is created, and complete or correct it later:

- site address, builder project, carpet area, possession or key date;
- rooms in scope and a floor plan file;
- decision makers and referred-by name;
- lead temperature (hot / warm / cold).

And change two existing inputs:

- budget becomes a band picklist instead of free text;
- next action becomes a choice instead of the fixed "Estimation".

## Current behavior and evidence

- Sales creates a lead from the "Initiate project" panel (`frontend/src/features/admin/AdminProjectInitiationDialog.tsx`), opened from `LeadDashboard.tsx`. It has 15 fields; none of the requested ones. Verified in the running app: the form has no file input.
- The panel posts JSON to the initiation route (`backend/src/routes/admin-projects.ts`, `initiationSchema`, strict). `admin-project.service.ts` creates the project and its lead in one transaction, guarded by an idempotency receipt whose fingerprint covers the whole effective input.
- Intake values (native place, languages, tentative budget, closure date, category) are defined once in `backend/src/contracts/project-initiation.ts`, validated in `domain/project-initiation-metadata.ts`, and stored on the lead (`models/Lead.ts`).
- The lead already has three related columns that initiation always writes as empty: `builder`, `areaSqft`, `targetHandoverAt`. `location` exists too, but it is a project identity field that the lead service refuses to change once a project is linked.
- "Tentative Budget" is a free-text input saved as `tentativeBudget`. Quick review reads `budgetMin` / `budgetMax` instead, which initiation never fills, so it shows "₹— – ₹—" even when a budget was entered (verified in the app on a lead with a saved budget).
- "Next action" is a disabled input; the panel always submits `DEFAULT_PROJECT_NEXT_ACTION` ("Estimation").
- Nothing on the lead page or in Quick review shows or edits intake values. The Admin project page shows some of them under "Client persona" (`ProjectClientPersona.tsx`).
- Uploads elsewhere go through `backend/src/middleware/upload.ts` and the `src/storage` abstractions, with type and signature validation and opaque storage references.
- The working tree already carries the uncommitted follow-up-log work, which touches `admin-project.service.ts`, `lead.service.ts`, `routes/leads.ts`, `models/Lead.ts`, the repositories and the lead screens. This work builds on top of those changes.

## Scope

1. Eight new inputs on the Initiate project panel, a budget band picklist in place of the free-text budget, and a next-action picklist in place of the locked field.
2. Storage, validation and API for them, including a floor plan upload and download.
3. A "Site and scope" section on the lead page that shows the values and lets the owning Sales user edit them, and the same values in Quick review.
4. The new values on the Admin project page next to the existing intake values.

## Non-goals

- Converting free-text budgets on existing leads into bands; they keep showing the text that was entered.
- Numeric minimum and maximum budget inputs.
- Using any of the new fields in a health score, case-study match or vendor matching.
- More than one floor plan per lead, floor plan versioning, or OCR of the file.
- Changing who can create or read leads.
- Backfilling existing leads; they show the new fields as not captured.

## Options considered

**How the floor plan is uploaded**

1. **Recommended — a separate upload after the lead is created.** The panel lets Sales pick a file; the lead is created by the existing JSON request, then the file is sent to a new lead endpoint. If the upload fails, the lead still exists and the panel says so, with a retry on the lead page. Initiation and its idempotency receipt stay exactly as they are.
2. Send the file inside the initiation request as multipart. One step for the user, but it changes a strict JSON contract, its idempotency fingerprint and its retry behavior, and couples a file write to the project-creation transaction.
3. Leave the floor plan out and deliver the seven other fields first. Smallest change, but the client asked for the upload.

**Possession date storage**

1. **Recommended — a new `possessionDate` calendar date.** The existing `targetHandoverAt` reads as the date Lisno hands over the finished work, which is a different thing, and it is a timestamp.
2. Reuse `targetHandoverAt`. No new column, but it would blur two meanings.

## Requirements

### Fields

| Field | Input | Rule |
|---|---|---|
| Site address | Text area | Optional. Up to 300 characters. |
| Builder / project | Text | Optional. Up to 200 characters. |
| Carpet area (sq ft) | Number | Optional. Whole number, 100 to 50,000. |
| Possession / key date | Date | Optional. Any valid calendar date, past or future. |
| Rooms in scope | Multi-select | Optional. From the list below; each room at most once. |
| Floor plan | File | Optional. One file: PDF, JPG or PNG, within the existing upload size limit. |
| Decision makers | Text | Optional. Up to 300 characters, for example "Mr Rao (owner), Mrs Rao". |
| Referred by | Text | Optional. Up to 120 characters. Shown only when Source is a referral option. |
| Lead temperature | Hot / Warm / Cold | Required at creation. |
| Budget | Picklist | Optional. One band from the list below. Replaces the free-text "Tentative Budget" input. |
| Next action | Picklist | Required. Call, Site visit or Design meeting. Replaces the locked "Estimation". |
| Next action date | Date | Required, as today. Today to today + 7 days in Asia/Kolkata, the same window as a follow-up. |

Rooms list: Full home, Living room, Dining, Kitchen, Master bedroom, Bedroom 2, Bedroom 3, Kids room, Guest room, Study, Pooja, Bathrooms, Balcony / utility, Foyer.

Budget bands: Under ₹10 L, ₹10–15 L, ₹15–20 L, ₹20–30 L, ₹30–50 L, ₹50 L–1 Cr, Above ₹1 Cr.

Referral sources that show "Referred by": Existing customer, Customer referral, Architect / designer referral, Builder / broker referral.

### Initiate project panel

- The new fields appear in a "Site and scope" group after the property fields, in the order of the table. Lead temperature sits with the required fields.
- Client-side checks mirror the server; server field errors are shown on the field.
- Choosing a floor plan shows the file name and size with a remove control. Type and size are checked before upload.
- On submit the lead is created first. If a file was chosen it is then uploaded, with progress shown.
- If the upload fails, the panel states that the project was created and the floor plan was not saved, and offers "Retry upload" and "Close". Closing leaves the lead without a floor plan.
- Admin and Super Admin use the same panel and get the same fields.

### Lead page and Quick review

- The lead page gains a "Site and scope" section showing every value, with "Not captured" for empty ones.
- The owning Sales user can edit all eight values there, and upload, replace or remove the floor plan. Replacing removes the previous file.
- The floor plan shows as a file name with "View" and, for the owner, "Replace" and "Remove".
- Quick review shows temperature, carpet area, possession date and rooms in scope, read-only.
- Budget in Quick review, on the lead page and on the Admin project page shows the band label; for a lead created before bands, the free text that was entered; otherwise "Not captured". It never shows "₹— – ₹—".
- The budget band is editable in "Site and scope". The next action is not edited there: after creation it changes only through a follow-up.
- The lead list row shows the temperature as a small label beside the stage.
- Loading, empty, error and no-permission states are handled as on the rest of the page.

### Admin project page

- "Client persona" gains the new values for Admin and Super Admin, read-only, including a "View" link for the floor plan when the reader may open it.

## Data and API impacts

### Persistence

- `Lead` gains `siteAddress`, `possessionDate` (`YYYY-MM-DD`), `roomsInScope` (array of keys), `decisionMakers`, `referredByName`, `leadTemperature` (`hot | warm | cold | null`), and `floorPlan` (`{ storageKey, fileName, mimeType, sizeBytes, uploadedById, uploadedAt } | null`).
- `Lead` gains `budgetBand` (a band key or null). `tentativeBudget` stays for existing leads and is no longer written by the panel. `budgetMin` and `budgetMax` are left untouched.
- The existing `builder` and `areaSqft` columns hold "Builder / project" and "Carpet area".
- Existing leads keep nulls; `leadTemperature` is null for them and shown as "Not captured".
- Memory and Mongo repositories are kept in step.

### Contract

- `backend/src/contracts/project-initiation.ts` gains the room keys, temperature keys, referral sources and length limits, shared with the frontend through the existing `shared/` re-export.
- `domain/project-initiation-metadata.ts` validates the new values for both initiation and lead update.

### API

- **Initiation route** — accepts the eight non-file values, `budgetBand` and `nextActionType`. `leadTemperature` and `nextActionType` are required. The server stores the next action's label on the lead with source `initiation`, and applies the 7-day date window. The values join the effective input, so they are part of the idempotency fingerprint; a retry with the same key and different values conflicts, as today.
- **`PATCH /leads/:leadId`** — accepts the same values for the owning Sales user. None of them is a linked-identity field. Clearing a value is done by sending null; `leadTemperature` cannot be cleared.
- **`PUT /leads/:leadId/floor-plan`** — multipart, one file. Validates type by extension, MIME type and file signature, and size. Stores through the storage abstraction, writes the reference on the lead, and deletes the previous object after the new reference is saved. If saving the reference fails, the new object is deleted.
- **`GET /leads/:leadId/floor-plan`** — streams the file to an authorized reader. The response never exposes the storage key.
- **`DELETE /leads/:leadId/floor-plan`** — clears the reference, then deletes the object.
- **Lead and project read responses** — include the new values, and for the floor plan only `{ fileName, mimeType, sizeBytes, uploadedAt }`.
- Three new route operations are added to the authorization registry and the OpenAPI inventory.

### Permissions

| Actor | Read values | Edit values | Floor plan view | Floor plan upload / replace / remove |
|---|---|---|---|---|
| Sales, lead owner | Yes | Yes | Yes | Yes |
| Sales, not owner | No (404) | No | No | No |
| Admin (project page) | Yes | No | Yes | No |
| Super Admin | Yes | No | Yes | No |
| Designer on an approved project | Lead values, as today | No | No | No |
| Client and others | No | No | No | No |

Two new permissions: `estimation.lead_floor_plan.read` and `estimation.lead_floor_plan.manage`. Sales gets both; Admin and Super Admin get read.

### Audit

- Creation and update keep using `lead_created`, `project_created` and `lead_updated`. Their values record which of the new fields changed, by field name only.
- Floor plan upload, replace and remove write `lead_updated` with the action and the file's size and type.
- Free text (address, decision makers, referred-by name), the file name and the storage key are not written to audit values.

## Constraints and invariants

- The floor plan is reachable only through the authenticated endpoints, by opaque reference. No public URL.
- Signature and type validation and compensating cleanup apply to every upload path, including replace.
- Project creation stays atomic and idempotent; a failed upload never rolls back or duplicates a project.
- Room, temperature and source keys are stored; labels are presentation.
- The follow-up log rules are unaffected: `PATCH` still rejects stage and next-action changes.
- No feature switch, no environment-specific behavior, no new dependency.

## Risks

- **Two-step creation.** A user can end up with a lead and no floor plan after a failed upload. The panel says so and the lead page offers the upload again.
- **Stored personal data.** Site address and decision-maker names are personal data; they are limited to lead readers and kept out of audit and logs.
- **Orphaned files.** A crash between storing an object and saving its reference leaves an unreferenced object. Cleanup runs on failure, but not after a process crash.
- **Registry and OpenAPI inventory tests** already fail on this branch on route counts. Adding three operations changes those counts again; the plan will update the inventories and report those tests against the branch baseline.
- **Required temperature and next action.** Any other caller of the initiation route that does not send them will start failing validation; "Estimation" is no longer applied as a default.
- **Budget is no longer free text.** Sales cannot type an exact figure; a value outside the bands has to go in a follow-up note.
- **Shared files with uncommitted work.** This builds on the follow-up-log changes; if those are reverted, this must be rebased by hand.

## Acceptance criteria

1. The Initiate project panel shows the eight inputs with the rules in the table; "Referred by" appears only for the four referral sources.
2. Submitting without a temperature or without a next action is rejected on the client and by the server with a field message; a next-action date in the past or more than 7 days ahead is rejected.
3. Out-of-range carpet area, an invalid date, an unknown or repeated room, and over-length text are each rejected by the server with a field message, and nothing is created.
4. A lead created with all values shows them on the lead page, in Quick review and on the Admin project page; a lead created with only the required ones shows "Not captured" for the rest.
5. A PDF, JPG or PNG within the limit uploads after creation and can be viewed by the owner; a file with a wrong signature for its extension, an unsupported type, or an oversize file is rejected and nothing is stored.
6. When the upload fails after creation, exactly one project and lead exist, the panel states the floor plan was not saved, and retrying uploads it without creating a second project.
7. Retrying initiation with the same key and the same values returns the same project; the same key with a changed value conflicts.
8. The owner can edit every value on the lead page and the change shows without a reload; replacing the floor plan removes the old object; removing it clears the reference and the object.
9. A failed reference save after storing a file leaves no stored object.
10. With two Sales users owning different leads, neither can read, edit, view or upload on the other's lead. Admin and Super Admin can view but not change. A Designer and a Client cannot open the floor plan.
11. No response contains a storage key, and audit rows contain no address, names, file name or key.
12. Existing leads open without error and show "Not captured" throughout.
14. A lead created with a budget band shows the band label in Quick review, on the lead page and on the Admin project page; an existing lead with free-text budget shows that text; no screen shows "₹— – ₹—".
15. A lead created with next action "Site visit" shows it on the list, lead page and Quick review, and becomes overdue in the daily critical list by the existing rule.
13. The new inputs and the section are keyboard-operable, have accessible names, announce errors, and are usable at the narrow width the panel already supports.

## Assumptions

- "Site address or builder project" is two inputs, either or both of which may be filled.
- Carpet area is in square feet.
- One floor plan per lead is enough for now.
- Temperature is set by Sales and changed by editing the lead, not derived.

## Open decisions

Each has a recommended default that the plan will follow unless changed at approval.

1. **Required fields.** Recommended: only lead temperature is required, so creating a lead stays quick. Alternative: also require site address or builder project.
2. **Rooms list.** Recommended: the fourteen rooms above. The client has not supplied a list.
3. **Decision makers.** Recommended: one free-text line. Alternative: a structured list of name and relation, which is more work to enter and store.
4. **Designer access to the floor plan.** Recommended: no, until design handoff defines it. Alternative: allow the assigned Designer to view it once the project is approved.
5. **Budget bands.** Recommended: the seven bands above. The deck gives only ₹15–20 L and ₹20–30 L as examples; the client should confirm the rest.
6. **Next action choices at creation.** Recommended: Call, Site visit, Design meeting, as the deck says. Alternative: the full six-item list used by follow-ups.
7. **Next action date window at creation.** Recommended: the same 7-day limit as follow-ups. Alternative: no upper limit at creation.

## Rollout and rollback

- Additive schema: new optional lead fields, no migration, seed or backfill.
- Rollback is a code revert. Stored floor plans would then be unreferenced by the UI but remain in storage until removed.
- Not part of this work: deployment, production changes, commits or client communication.
