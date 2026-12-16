# Task plan — Create lead: site and scope fields, budget band and next action

Specification (source of truth): `docs/superpowers/specs/2026-12-16-create-lead-site-scope-fields-design.md`
Open decisions: the plan follows the recommended default for all seven.

"AC n" refers to the numbered acceptance criteria in the specification.

## Starting state

- Branch `feature/lisno_v1.1`. The working tree carries the uncommitted follow-up-log and stage-history work (about 58 changed or new paths under `backend/`, `frontend/`, `shared/` and `docs/`). That work is understood and owned by this session; this plan builds on it.
- Files both pieces of work touch: `backend/src/models/Lead.ts`, `repositories/{types,memory,mongo}.ts`, `services/lead.service.ts`, `services/admin-project.service.ts`, `routes/leads.ts`, `openapi.ts`, `frontend/src/api/types.ts`, `features/leads/{leadsApi.ts,LeadDetail.tsx,LeadQuickReview.tsx,LeadDashboard.tsx}`.
- No commits, pushes, deployment, seed, migration or backfill are part of this plan.

## Ownership boundaries

| Owner | Paths |
|---|---|
| Primary | Shared contract (T1), persistence (T2), integration and verification (T7) |
| Backend A | Initiation and lead-update paths (T3) |
| Backend B | Floor plan endpoints, permissions, route registry, OpenAPI for those routes (T4) |
| Frontend A | Initiate project panel (T5) |
| Frontend B | Lead page, Quick review, list row, Admin project page (T6) |

No task touches `ocr-worker`, `mobile`, `assistant-service`, lockfiles or environment configuration.

## Tasks

### T1 — Shared contract and validation (primary)

- `backend/src/contracts/project-initiation.ts`: room keys and labels, temperature keys, budget band keys and labels, initiation next-action keys (Call, Site visit, Design meeting), referral sources, length and range limits, floor plan types and size limit, the floor plan summary shape.
- `backend/src/domain/project-initiation-metadata.ts`: Zod shape and service-level validation for the new values, shared by initiation and lead update; the 7-day next-action window reuses the helpers in `domain/lead-follow-up.ts`.
- Re-export through `shared/projects/projectInitiation.ts` if the new names are not already covered.
- Unit tests for every rule, including duplicate and unknown rooms, the carpet-area range and the date window at the India day boundary.
- Traces: AC 2, 3. Blocks everything else.

### T2 — Persistence (primary)

- `models/Lead.ts`: `siteAddress`, `possessionDate`, `roomsInScope`, `decisionMakers`, `referredByName`, `leadTemperature`, `budgetBand`, `floorPlan` sub-document.
- `repositories/types.ts`, `memory.ts`, `mongo.ts`: record fields, mapping, a narrow method to set or clear the floor plan reference; both implementations kept in step. Project read projections that expose intake metadata gain the new values.
- Traces: AC 4, 12. Depends on T1. Blocks T3, T4.

### T3 — Initiation and lead update (Backend A)

- `routes/admin-projects.ts`: initiation schema accepts the new values; `leadTemperature` and `nextActionType` required.
- `services/admin-project.service.ts`: values join the effective input and the fingerprint; the lead is created with them, the next action label, `nextActionSource: "initiation"` and the date window applied. The legacy-receipt path is preserved.
- `services/lead.service.ts` and `routes/leads.ts`: `PATCH /leads/:leadId` accepts the editable values with null to clear; `leadTemperature` cannot be cleared; stage and next-action rejections stay as they are; `lead_updated` audit lists changed field names only.
- Admin project summary/detail read (`repositories/admin-project-summary.ts` and its service) returns the new values and the floor plan summary without the storage key.
- OpenAPI for the initiation and lead routes.
- Tests: required fields, each validation rule with nothing created, idempotent retry with same and changed values, Admin- and Sales-initiated creation, lead update including clear, non-owner 404, audit values free of text, legacy lead reads.
- Traces: AC 2, 3, 4, 7, 8 (values), 10 (values), 11, 12, 14, 15. Depends on T2.

### T4 — Floor plan endpoints (Backend B)

- Permissions `estimation.lead_floor_plan.read` and `.manage` in `domain/authorization.ts`; three operations in `domain/route-operations.ts`; role grants per the specification's table.
- `PUT`, `GET`, `DELETE /leads/:leadId/floor-plan` in a new route module mounted in `app.ts`, using `middleware/upload.ts` and the `src/storage` abstraction: extension, MIME and signature checks, size limit, reference save, deletion of the previous object after a successful replace, deletion of the new object when the reference save fails.
- Reader rules: owner Sales, Admin and Super Admin can view; only the owner can change; Designer and Client denied.
- OpenAPI and the route-operation inventory for the three routes.
- Tests: accepted types; wrong signature, unsupported type and oversize rejected with nothing stored; replace removes the old object; remove clears both; forced reference-save failure leaves no object; the full permission matrix with two Sales users; no storage key in any response.
- Traces: AC 5, 8 (file), 9, 10, 11. Depends on T2. Independent of T3 except for shared `openapi.ts`, which T3 owns; T4 hands its entries over.

### T5 — Initiate project panel (Frontend A)

- `frontend/src/features/admin/AdminProjectInitiationDialog.tsx` and its styles: the "Site and scope" group, temperature, budget band picklist replacing the free-text input, next-action picklist replacing the disabled field, the date control limited to the 7-day window, conditional "Referred by".
- File picker with name, size, remove, and client-side type and size checks; create-then-upload sequence with progress; the failed-upload state with "Retry upload" and "Close".
- API client functions for initiation input and floor plan upload.
- Tests: field rules, conditional field, required temperature and next action, server field errors, upload after creation, failed upload then retry without a second creation, keyboard and accessible names. Existing panel tests updated for the changed budget and next-action inputs.
- Traces: AC 1, 2, 5, 6, 13. Depends on T1; built against the contract in parallel with T3 and T4.

### T6 — Lead screens and Admin project page (Frontend B)

- `frontend/src/api/types.ts`, `features/leads/leadsApi.ts`: new lead fields, update input, floor plan view/replace/remove calls.
- New `features/leads/LeadSiteScopeSection.tsx` on the lead page: read view with "Not captured", owner edit form, floor plan view, replace and remove, with loading, error and no-permission states.
- `LeadQuickReview.tsx`: temperature, carpet area, possession date, rooms; budget shows the band, else the legacy text, else "Not captured".
- `LeadDashboard.tsx`: temperature label on each row.
- `features/admin/ProjectClientPersona.tsx`: the new values and the floor plan "View" link when permitted.
- Tests for each, including an existing lead with free-text budget and one with none.
- Traces: AC 4, 8, 10 (UI), 12, 13, 14, 15. Depends on T1; integrates with T3 and T4.

### T7 — Integration, integrity review and verification (primary)

- Reconcile contracts across the four slices; inspect the full diff for scope and for interference with the follow-up-log work.
- Replica-set test: initiation with the new values commits atomically; a failed upload leaves exactly one project and lead.
- Browser check on the local app as Sales: panel rules, lead page section, edit, floor plan upload, view, replace and remove on an existing local test lead. **Creating a new lead sends a real invitation email from the local backend, so that one step is run only with your go-ahead and a client address you name.**
- Traces: AC 6, 9, and a pass over all others.

## Dependency order and parallelism

```
T1 → T2 → ┬ T3 ┐
          └ T4 ├→ T7
T1 → ┬ T5 ─────┤
     └ T6 ─────┘
```

- Safe in parallel after T2: T3 and T4 (different service and route files; `openapi.ts` owned by T3).
- Safe in parallel after T1: T5 and T6 (T5 owns the admin panel; T6 owns the lead screens and `api/types.ts`; T5 passes any type it needs to T6).
- Not parallel: T1, T2, T7.

## Verification

| Step | Command |
|---|---|
| Backend focused | `cd backend && npm test -- tests/admin-projects.test.ts tests/leads.test.ts` plus the new initiation, lead-update and floor-plan suites |
| Backend full | `cd backend && npm run typecheck && npm test && npm run build` |
| Frontend focused | `cd frontend && npm test -- src/features/admin/AdminProjectInitiationDialog.test.tsx src/features/leads` |
| Frontend full | `cd frontend && npm run typecheck && npm test && npm run build` |
| Transactions | The replica-set lane for initiation |
| Hygiene | `git diff --check` and `git status --short` |

- The branch already has failing tests (about 368 backend, 214 frontend, including route-count and OpenAPI inventory tests). Results are reported against a clean checkout of the branch; the two full comparison runs are taken one after the other with nothing else running.
- There is no lint script; none will be reported as run. OCR tests are not affected and will not be run.

## Not performed under this plan

Commit, push, deployment, production change, seed, migration, backfill of existing leads or budgets, client communication, and creating a real lead in the browser without your go-ahead.

## Risks carried into implementation

- T3 changes the initiation fingerprint input; the legacy-receipt retry path must keep working and is tested.
- T4 adds routes while the registry and OpenAPI count tests already fail; the inventories are updated and those tests compared by name against the baseline.
- The upload middleware's existing type and size limits may not match the specification's (PDF, JPG, PNG). If it cannot be configured per route without changing other uploads, T4 pauses and the choice is raised.
- Two pieces of uncommitted work now share a dozen files; committing them separately later would need the changes split by hand.
