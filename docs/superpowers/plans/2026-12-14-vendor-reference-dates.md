# Optional vendor reference dates implementation plan

Date: 2026-12-14
Status: Implemented and verified for web/backend; existing unrelated mobile typecheck limitation recorded in plan
Approved specification: [Optional vendor reference dates](../specs/2026-12-14-vendor-reference-dates-design.md)

## 1. Capture baseline and settle the shared contract

Owner: primary. Capture dirty paths and target diffs before writers start; preserve existing payment, invitation, onboarding and execution work.

Trace authoritative project classification and every consumer of schedule/proposedSchedule/reference dates, including execution actions, obligations, reminders, risk/KPI, list sorting, events, web and mobile. Current hidden dependencies include execution-obligations requiring state.schedule, reminder overdue checks, and hold/resume/rework dereferences.

Freeze additive DTO/state/reference-event fields, command semantics, classification and compatibility rules before parallel implementation. Use separate optional reference dates with recorded actor/time; keep formal schedules/history separate. Existing acknowledgement and vendor date-edit commands may be reused with backend-scoped non-PMC semantics. For PMC retain required dates, constraint versions, bounds and PM review. Do not trust client-supplied project mode.

Define omission/null handling: missing values are optional; explicit editing/clearing can remove reference values, without accidentally erasing omitted fields in partial updates. Enforce real calendar dates and pair ordering only when both values exist. Stable assignment/order revision, actor permission, expectedVersion and idempotency remain enforced.

Define reporting eligibility for non-PMC acknowledgement independently of reference dates. New daily obligations start from authoritative acknowledgement/activity and established policy, not dates entered by the vendor. Existing records must not receive retroactive missing-update penalties merely because rollout removes the schedule gate; retain already recorded obligations/history. Missing/ambiguous project classification must fail safely.

Deliverable: contract and compatibility decisions recorded in this plan, traced to spec acceptance criteria, before writers start.

## 2. Backend state, commands and projections

Owner: backend execution implementer. Exclusive ownership of vendor-execution contracts/domain, execution state/event models, vendor-execution service/projection, relevant query/domain sorting, OpenAPI and focused command/projection tests. Primary resolves shared helpers with step 3.

- Persist reference dates separately; expose them in vendor/internal DTOs with audit metadata.
- Non-PMC acknowledgement permits no dates or one date, records checklist, and moves to normal acknowledged/not-started behavior without creating a schedule proposal.
- Reference edits must not require PM schedule approval, change official dates, mark work overdue or create schedule notifications. Existing constraints-version semantics must not make expired timing block reference saves; preserve order/source concurrency through authoritative checks.
- Suppress reference-date-driven schedule-required/review actions and next-owner routing for non-PMC. Preserve other action gates and real official deadline flags.
- Allow eligible progress reporting without a PM-approved reference schedule. Audit report, hold/resume, rework and completion paths for absent formal schedules.
- Preserve existing non-PMC formal schedule history, original deadlines and immutable events. Existing acknowledged awaiting-schedule records must not remain stuck solely because of reference dates; use safe projection/next-mutation compatibility, no bulk backfill.
- Maintain strict PMC behavior in the service even if shared route input fields become optional.
- Keep existing endpoints unless evidence requires a change; synchronize route authorization/OpenAPI if operations change.

Tests: omitted/start-only/finish-only/both, invalid calendar/reversed pair, expired timeline, clear/edit, duplicate retry, stale order/version, another vendor/project denial, unchanged official dates, existing awaiting-schedule records, null-schedule reports/rework/hold and asymmetric PMC controls.

## 3. Reporting obligations, reminders and KPI isolation

Owner: backend scheduling implementer. Exclusive ownership of execution-obligations.ts, execution-reminder-scheduler.ts and their tests, plus additional scheduling/KPI consumers identified in step 1. Do not edit step 2 files; request shared helpers through primary.

- Replace non-PMC formal-schedule requirements with the approved acknowledgement/activity eligibility; keep independent payment, access, project status, hold and review gates.
- Never read reference fields for due dates, reminders, overdue flags, deadline sorting, risk or calculated KPI.
- Preserve original deadlines and previously confirmed official schedule semantics. Reference edits must have no downstream scheduling side effects.
- Preserve existing reminder deduplication, idempotent obligation generation, timezone handling and stored history.
- Verify rollout does not backdate daily reporting obligations for existing unscheduled work.

Use fixed-clock paired fixtures differing only in reference dates. Assert identical reporting due dates, reminder decisions, risk/KPI outputs and ordering; test no dates, far-past and far-future values. Test PMC behavior unchanged. Use existing calculations rather than adding a KPI formula or dashboard.

## 4. Web and mobile presentation

Owner: frontend implementer. Exclusive ownership of frontend/mobile execution API types, detail panels, schedule fields/presentation and focused tests. Preserve existing design system and unrelated edits.

- Show optional Start date and Tentative completion date plus one reference-only note for non-PMC.
- Remove date-required, execution-window min/max and schedule-review blockers only from this reference flow. Basic pair validity remains.
- Use Acknowledge work and a resource declaration independent of dates. Keep required scope/requirements/resource acknowledgement.
- Show saved reference values distinctly from formal deadline/history data. Date edits are saved reference edits, not requests for schedule changes.
- Do not show PM confirmation controls for reference data. Keep PMC scheduling screens and internal formal deadline information intact.
- Align vendor project detail, generic execution workspace, manager views and mobile consumers. Backend capability/classification governs rendering; stale/missing data cannot silently select the permissive branch.
- Invalidate all affected assignment/project/portfolio/history queries after changes. Preserve entered values on error and prevent duplicate submits.

Rendered tests: blank/partial/both submissions, expired project window, save/read-back, reference editing/clearing, allowed report without schedule, required checklist, server conflict/error, PMC required fields, mobile width and keyboard focus. No unsolicited UI redesign.

## 5. Integration, review and final verification

Owner: primary. Keep one parent task in progress. Steps 2–4 can run in parallel only after step 1 freezes contracts and explicit non-overlapping ownership. Shared files remain primary-owned or assigned to one writer.

Mode A: use native subagents, tell writers they share the worktree and must preserve other edits. After writers finish, run integrity_reviewer, resolve confirmed findings, then verification_runner on the frozen integrated result. Mode B: implement and perform equivalent reviews inline.

Focused verification candidates, selecting actual affected suites after tracing:

- Backend: vendor-execution-reference.test.ts, vendor-execution.replica-set.test.ts, vendor-execution-integration.replica-set.test.ts, vendor-execution-delivery.replica-set.test.ts, execution-timing.test.ts and relevant obligations/reminder/KPI suites.
- Frontend: ExecutionDetailPanel.vendor-project.test.tsx, ExecutionWorkspace.test.tsx, vendorWorkflowPresentation.test.ts and relevant manager work-monitor tests.
- Mobile: run the available execution tests/typecheck according to mobile package scripts; add focused coverage where shared date behavior changes.
- Run `npm test -- <focused paths>` in the owning workspace, workspace typechecks/builds appropriate to changed files, and `git diff --check`/`git status --short`. No repository lint script exists.
- Replica-set tests must exercise real transactions. Use asymmetric PMC/non-PMC projects, vendor ownership and fixed-clock date independence. Compare existing baseline failures explicitly; do not weaken tests or claim a failing suite is green.
- Synthetic browser checks cover both date modes, mobile/desktop, keyboard, acknowledgement/progress continuation and concise display. Do not acknowledge real vendor work or trigger live reminders as QA.

Review checklist: optional values remain optional end-to-end; reference values never leak into deadline/scoring decisions; reporting and completion handle null schedules; PMC remains strict; original approvals/deadlines/history preserved; no retroactive obligation penalties; backend permissions and CAS remain authoritative.

## 6. Handoff and operational limits

Report behavior, affected files, exact checks/results, unrun checks, known baseline failures and remaining risks. Link spec and plan. Remove owned temporary browser artifacts and stop owned test processes.

No dependencies expected. No seed, live acknowledgement, bulk migration/backfill, deployment, commit, push or customer communication authorized. If local runtime reload is needed after verification, use the existing no-seed startup and preserve user data. Additive reference records must remain reference data during rollback; never copy them into enforced schedule fields.

## Approved Mode A execution record

User approved spec and plan, then selected A. Baseline dirty paths `/tmp/lisno-reference-dates-initial-status.txt`, tracked diff `/tmp/lisno-reference-dates-initial.diff`.

Frozen contract: authoritative ExecutionWork.dateMode is reference|schedule|unavailable; referenceDates is null or `{startDate:string|null,finishDate:string|null,updatedAt:string,updatedById:string}`. Reuse acknowledge/propose_schedule commands for non-PMC reference saves; omitted edit fields preserve saved values, explicit null clears, absent new acknowledgement values are null. PMC confirmation/schema/service still require valid paired dates, constraint versions and review. Reference events carry dateMode/referenceDates so historical output does not mislabel them as formal schedule changes.

Classification uses the exact issued line and approved source through `readExecutionDateMode(projectId,orderId,sourceLineItemKey,session?)`. Require successful source classification and exactly one matching line; client_to_vendor maps schedule, lisno_finance maps reference, missing/ambiguous maps unavailable. Do not require complete payment milestone allocation merely to classify date semantics: existing payment readiness already permits validated Finance lines independently. Preserve independent payment gates.

New non-PMC acknowledgement starts reporting on the next local day based on the acknowledgement event, never reference inputs. Reference edits never initialize/reset reportingStartsOn. Existing acknowledged unscheduled records lacking reportingStartsOn receive a prospective next-local-day start only in the scheduler's first eligible observation, with existing concurrency/audit protections. No read-time writes or retrospective missed-update generation. Existing official schedules and obligations remain intact.

Ownership: reference_backend owns contracts/domain/models/execution service/projection/OpenAPI and tests; reference_obligations owns classifier/obligations/reminder/tests; reference_frontend owns web/mobile UI/types/tests. Primary owns docs/integration and project-assistant-source wording plus its tests (legacy non-PMC proposals must not be described as awaiting schedule confirmation). Review and final verification follow writers. Existing broad schedule-machine tests may isolate classifier explicitly, but real unmocked paired PMC/non-PMC source/service regressions are required.

## Integrated review and verification

Implementation keeps reference dates separate in state/events/DTOs. It changes non-PMC acknowledgement, reference editing, progress gating, reporting eligibility, schedule reminders, assistant wording, and web/native presentation. No dependencies or migration were added.

Integrity review found one eligibility mismatch: an unavailable classification with a historical confirmed schedule could accrue reporting obligations while the vendor report action was unavailable. The integrated fix explicitly requires schedule mode for that branch. A confirmed-schedule/unavailable regression passes.

Backend verification: `npm test -- tests/vendor-reference-dates.replica-set.test.ts tests/vendor-execution-reference.test.ts tests/vendor-execution.replica-set.test.ts tests/vendor-execution-integration.replica-set.test.ts tests/execution-timing.test.ts tests/execution-date-mode.test.ts` passed 78 tests. `npm test -- tests/project-assistant-data.replica-set.test.ts tests/vendor-execution-delivery.replica-set.test.ts` passed 53 tests. `npm run typecheck` and `npm run build` passed. Logs are `/tmp/lisno-reference-final-backend-{tests,typecheck,build}.log` and `/tmp/lisno-reference-parent-tests.log`.

Synthetic browser verification at 1440×1000 and 390×844 passed blank-date acknowledgement, finish-only acknowledgement, progress submission with no schedule, keyboard declarations/focus, no mobile horizontal overflow, and unchanged PMC required/min/max controls. No live vendor work was acknowledged. Temporary harness source was removed. Screenshots were inspected under `output/playwright/reference-dates-*.png` and removed after review.

The existing local backend/chat/OCR supervisor was reloaded using `node scripts/local-chat.mjs --with-ocr` (no-seed startup); `/api/v1/health` returned HTTP 200. Runtime log: `/tmp/lisno-reference-local-runtime.log`. No deployment, production change, seed, backfill, invitation or payment action was performed.

Frontend focused command: `npm test -- src/features/execution/ExecutionScheduleFields.reference.test.tsx src/features/execution/ExecutionDetailPanel.vendor-project.test.tsx src/features/vendor/vendorWorkflowPresentation.test.ts src/features/site-manager/ManagerWorkMonitor.test.tsx src/features/execution/ExecutionWorkspace.test.tsx src/features/vendor/VendorProgressForm.test.tsx` passed 116 tests across six files. Frontend `npm run typecheck` passed.

Mobile command: `npm test -- --runInBand src/features/execution/executionModel.test.ts src/features/execution/DeliveryNativeFlows.test.tsx` passed 30 tests. Mobile `npm run typecheck` remains blocked by existing TS7053 in unchanged `src/features/design-plans/DesignSignoffPanel.tsx:62` (missing `awaiting_designer_renders` label). No changed execution file produced a type diagnostic. No native device build was run.

The frontend dev server was started at port 5173 and returned HTTP 200; log `/tmp/lisno-reference-frontend-runtime.log`. Full monorepo suites were not run; verification focused on the changed execution, reminder, assistant and presentation paths. No lint script exists. Unrelated dirty identity/invitation work was preserved.

Frontend `npm run build` passed with Vite large-chunk advisory warnings. Final `git diff --check` passed. Total focused tests: 277 (backend 131, web 116, mobile 30). Backend/frontend typechecks and builds pass; the pre-existing mobile typecheck issue remains the verification limitation. Build outputs in ignored `backend/dist` and `frontend/dist` were generated by normal verification and not committed. No stage/commit/push performed.
