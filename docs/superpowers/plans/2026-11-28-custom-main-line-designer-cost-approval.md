# Custom Main Line Designer costing: task plan

Date: 2026-11-28
Specification: approved by the user on 2026-11-28.
Plan status: approved by the user; Mode A selected on 2026-11-28. Complete: the local save error was resolved by the user restarting the older backend; compact Main Line assignment and visible Designer tasks are implemented and verified. Existing backend matching and contracts remain unchanged.
Source of truth: [Approved specification](../specs/2026-11-28-custom-main-line-designer-cost-approval-design.md).

## Intended result

Selecting Custom on an included Main Line requires an estimate-scoped Designer costing request. The Designer accepts, checks each line, enters its base cost and explicitly approves it. Lisno applies the existing mode, margin, quantity-impact, discount and tax rules. Every new Client publication requires current approval for all included Custom lines.

Reuse the existing Designer matching and request/accept experience. Keep this costing assignment separate from later project Design appointment and the existing Designer signoff before Procurement. Preserve Standard pricing, immutable published estimates and issued artifacts. Do not start the application backend.

This plan makes the approved specification executable without changing its product scope. All approval gates are complete for local implementation and verification.

## Baseline and working boundaries

- The worktree already contains the previous Designer-signoff implementation. Initial status and tracked diff for this task are under `/tmp/lisno-custom-cost-approval/`. Before writers start, capture a fresh status, tracked per-target diffs and copies/hashes of relevant untracked files. Preserve all earlier work; reconcile any intervening changes before assigning a dirty path.
- Previous test reports are background, not evidence for this change. Prior whole-suite failures must be reproduced or compared against the actual pre-implementation baseline when relevant. Do not loosen assertions or attribute new failures to baseline without evidence.
- No dependency or lockfile change is planned. No OCR change is needed.
- Local implementation and isolated tests will be authorized only after plan approval and execution-mode selection. Do not run backend `dev`, `start` or orchestration scripts. Test-managed HTTP servers and temporary Mongo replica sets are permitted verification tools after that gate; stop them afterward.
- Do not commit, push, deploy, seed, backfill, execute a production index/migration operation or send real external messages. Future production rollout needs its own authorization.

## Architecture decisions and contract checkpoint

1. Use separate estimate-costing persistence. The existing `DesignerAssignmentRequest` has project/designer pending uniqueness and an approved-quotation source; changing its purpose in place risks collisions and normal-assignment regressions. Reuse pure matching/sorting and suitable presentation, not its post-Client-approval permission gate.
2. Keep one costing state per estimate, purpose-specific request records, and append-only line decisions. Costing state holds the current accepted assignment and private working drafts; decisions retain exact actor, source, inputs, policy fingerprint and timestamp. Requests retain terminal outcomes. Do not store private base costs on broadly serialized estimate line DTOs.
3. The estimate line carries only the allowed selling snapshot and an explicit server-owned custom approval reference/provenance. Extend the pricing-source union deliberately, such as `designer_approved`; general estimate saves cannot supply approval authority or a trusted selling amount. Omitted fields preserve stored Custom metadata, while relevant edits trigger server-side invalidation.
4. Resolve eligibility and source from the current saved estimate and its authorized lead/project context. Do not require initial Client approval, normal Design assignment or an existing project-only UI route to request costing. Handle estimates that do not yet have a linked Project without creating one merely for costing; use existing authorized lead location/language when available and represent missing matches explicitly.
5. Reuse the actual mode calculators. Sub-Vendor/PMC use the approved custom unit base cost. In-house uses selected-component labour/material inputs and their existing rounding/policies. Configuration remains authoritative for the surrounding rules. Costs remain integer paise and are clearly labelled per UOM before GST.
6. Approvals bind to stable estimate/room/line/Main Line IDs plus relevant scope and pricing-policy fingerprints. A general estimate version is a concurrency guard, not a reason to invalidate every unrelated line. Approval commands and publication use transaction/CAS and applicable authorization/source fences.
7. At T0, settle exact operation names, route shapes, DTOs, error codes, source-token semantics, private/public projections and index definitions before web/native writers begin. This checkpoint is an implementation handoff within the approved scope, not another user gate. Material product changes still require updating the affected approved document.

## Dependency order and ownership

Logical owners below become agents only if Mode A is selected. In Mode B the primary performs all slices inline. Each writer must be told they are not alone, must preserve others' edits, and must return cross-boundary changes to their owner. A path can have only one writer at a time.

Keep one parent phase in progress: **contract/baseline → implementation → integration/review → final verification**. Child slices may run concurrently inside implementation.

| Task | Dependency | Owner and exclusive scope | Completion evidence |
| --- | --- | --- | --- |
| T0. Baseline, source audit and contract | Execution choice | Primary: plan, canonical custom-cost contract, shared re-export, shared estimate/pricing-source types, `Estimate` schema additions and central authorization/inventory surfaces listed below | Written API/state/permission matrix, dirty-file preservation record, additive contract scaffold and runnable baseline checks; AC1–AC9 mapped |
| T1. Assignment and costing commands | T0 | Backend writer: new custom-cost models/domain/services/routes, narrow candidate reuse in existing assignment service if needed, focused tests | Request/accept, private draft, explicit approve/request-changes, immutable evidence, auth and real race tests; AC1–AC4, AC6, AC9 |
| T2. Pricing, editing and publication enforcement | T1 core service; same backend writer | Backend writer: existing estimate/quotation/pricing/publication/read-projection services and routes, corresponding tests; no central files owned by T0 | All new publication and edit paths enforce the same resolver; arithmetic, history, privacy and retry tests; AC1, AC4–AC7, AC9 |
| T3. Web requester and Designer workflow | T0 frozen contract; T1/T2 integration before completion | Web writer: `frontend/src/features/leads/`, affected Designer/Admin/Client feature consumers, scoped CSS and web routing/navigation, related tests; excludes central API/authorization types | Complete request → acceptance → costing → approval → send workflow and responsive rendered checks; AC1–AC2, AC5–AC6, AC8–AC9 |
| T4. Native workflow and preservation | T0 frozen contract; T1/T2 integration before completion | Native writer: `mobile/src/features/estimate-authoring/`, relevant Designer/review entry points, native navigation and feature API/models/tests; excludes canonical contract mirrors | Native saves preserve provenance; costing requests/decisions and blockers work with access/retry handling; AC1–AC2, AC5–AC6, AC8–AC9 |
| T5. Cross-layer integration | T1–T4 | Primary: central registries/types, service/router wiring, shared files and integrated diff | Runtime schemas, OpenAPI, permissions, client parsers and query invalidation agree; all ACs reviewed |
| T6. Integrity review and fixes | T5, all writers finished | Mode A: read-only `integrity_reviewer`; findings returned to explicit owners. Mode B: primary review | No unresolved confirmed blocker in auth, source lineage, money, privacy, races, history or compatibility |
| T7. Final verification and handoff | T6 fixes finished | Mode A: `verification_runner` on frozen integrated tree; Mode B: primary | Exact check/results manifest, AC mapping, visual evidence, remaining limitations and hygiene |

Safe parallelism in Mode A: after T0, one backend writer executes T1 then T2 while one web writer executes T3 and one native writer executes T4. The primary owns central integration files throughout. This uses the four available slots. Frontend mocks must match the frozen contract, and integration must verify actual server projections. Reviews and final verification follow writers sequentially.

Central files reserved to the primary include `backend/src/contracts/estimate-custom-costing.ts` (new), applicable `shared/estimation/` exports/types, `backend/src/models/Estimate.ts`, `backend/src/domain/estimate-line-item.ts` if its shared shape needs changes, `backend/src/repositories/{types,memory,mongo}.ts`, `backend/src/domain/{authorization,route-operations,audit-actions}.ts`, `backend/src/services/auth.service.ts`, `backend/src/app.ts`, `backend/src/openapi.ts`, `frontend/src/api/{types,authorization-contract}.ts`, and `mobile/src/contracts/`. Primary owns corresponding central inventory/provenance tests. Backend may own a new dedicated OpenAPI fragment and route module; primary mounts/registers them. Any extra shared target needs an explicit ownership transfer before editing.

## T0: baseline and frozen interface

- Trace all save, import/copy, refresh, Client-choice, send and customer-PDF paths that consume `customizationType`, `rateSource`, component pricing or immutable snapshots. Record the implementation checklist in this plan so alternate entry points cannot be missed.
- Confirm authorized Sales owner, post-phase primary Designer and Super Admin requester access; personal Designer acceptance/approval; safe invitation preview; accepted scope access; completed-project and inactive-account behavior. Preserve operation-specific Super Admin denial for personal actions.
- Define request, assignment, per-line draft/approval and summary projections. Include allowed actions, pending/stale reasons, current version/source tokens and immutable decision references. Missing cost is an incomplete price, never a valid zero/default price.
- Define strict commands: request/cancel, accept/decline, save draft, approve/request changes and authorized reassignment recovery. Carry expected source/assignment versions and command idempotency; derive identity/time and price server-side. A request cannot choose arbitrary project membership or send private source documents.
- Specify semantic replay versus new commands, changed-payload key rejection, source changes during acceptance, one effective accepted assignment, line-only invalidation and deactivated/former-assignee behavior.
- Capture baseline focused tests for affected existing features before edits when feasible. Log any environmental limits. Declare exact new test filenames for later focused commands.

## T1: estimate costing assignment and decision service

- Add narrow request/state/decision models with strict validation and indexes for effective assignment, pending Designer request and scoped command uniqueness. Preserve prior decisions instead of overwriting approvals. Prove actual unique indexes in isolated replica-set tests.
- Reuse candidate search/pagination, active-Designer filtering, workload count, preferred/known language and saved-location comparison from `designer-assignment.service.ts` and `domain/designer-assignment.ts`. Extract only genuinely shared query/matching behavior; do not duplicate or weaken the existing Super Admin assignment API.
- Implement safe inbox previews and current request statuses. Concurrent acceptances must produce one accepted assignment and close competing requests in the same transaction. Costing acceptance must leave normal project assignments, Design tasks, kickoff, signatures and Procurement unchanged.
- Resolve Custom lines by stable identity and current source. Implement private draft saving, reasoned changes-request decisions, explicit approval and protected history. Enforce positive paise amounts, finite bounds, valid current components and required configuration rules.
- Serialize approvals with source, current assignment and authorization changes. Test duplicate commands, changed-payload key reuse, lost-response retry, simultaneous different commands and losing transactions. Do not substitute a standalone Mongo instance for transaction tests.
- Use existing internal inbox/audit patterns with deduplication and safe payloads. Do not add external mail. Failed validation creates no partial cost, request, approval or success notification.

## T2: pricing and publication coverage

Primary backend targets: `routes/estimates.ts`, `services/quotation.service.ts`, `estimate-component-pricing.service.ts`, `estimate-publication.service.ts`, `estimate-collaboration-policy.service.ts`, `quotation-draft-pdf.service.ts`, and affected Client/staff projection, revision, tier and pricing helpers. Review broader consumers before deciding which require edits; do not mechanically reformat them.

- Custom saves may remain incomplete. General save, refresh and reprice paths must preserve approved custom provenance only when its current source matches; never accept client-supplied approval/cost authority or fall back to the configured base rate. Add relevant Custom/source changes to commercial comparison.
- Apply approved inputs through existing Sub-Vendor, PMC and In-house calculations, including low-quantity effects, separate component rounding, PMC payment split, GST and aggregate round-off. Reconcile at least two unequal projects and repeated Main Lines in different rooms. Shared Configuration and other occurrences must remain untouched.
- On relevant staff/Client edits, invalidate only affected costing and transition quotation review as required. Unrelated display changes preserve valid costing. Test exclusion/re-inclusion, copied rows, Custom → Standard, changed components/mode/tier/UOM, configuration refresh and old-client omitted fields.
- Add the central readiness resolver before new customer artifact generation and inside the publication transaction with source fences. Cover initial direct submit, threshold/manager branch, send-client, revised publication, direct service entry and Client-edit/approval paths. Cost approval never substitutes for Sales/commercial/Client approval.
- Protect customer draft/proposal/PDF downloads and exports against presenting incomplete Custom prices as final. Inspect explicit response projections and rendered PDF input for private base-cost leakage; avoid spreading internal state into customer payloads or broad notifications.
- Preserve historical committed publication replay and delivery of the exact stored artifact. Keep delivery disabled/failed/successful and concurrent-retry behavior independent from publication commit. Preserve compensating cleanup if artifacts were stored before a transaction fails.
- Confirm existing approved estimate finance/Procurement sources consume frozen selling values and remain distinct from project-only Procurement overrides and the separate Designer-signoff requirement.

## T3 and T4: web and native interaction

Web anchors: `LeadEstimateWorkspace.tsx`, `configuredEstimate.ts`, estimate submission/checklist and row components, `DesignerAssignmentInbox.tsx`, `designerAssignmentApi.ts`, and the existing `DesignAssignmentPanel.tsx` presentation. Native anchors: `StaffEstimateWorkspace.tsx`, `StaffEstimateLifecycle.tsx`, `EstimateItemEditor.tsx`, `configuredEstimate.ts`, `staffEstimateModel.ts`, `staffEstimateApi.ts`, `types.ts`, and the applicable Designer/review navigation.

- Show Custom status per line and one actionable summary near Send. Request costing after saving scope; display pending/accepted/declined/cancelled assignment and clear next action.
- Reuse available-Designer matching presentation and request interaction. Keep costing and project Design assignment distinct in labels and navigation. Show missing profile matches, no eligible candidates and scoped permission denials accurately.
- Provide an accepted Designer workspace with room/Main Line/specification, UOM/quantity/mode, cost inputs, draft save, approve and reasoned request-changes actions. Respect role-based cost disclosure. Do not give the costing Designer a general-purpose estimate editor through this route.
- Preserve controlled cost drafts on failures and uncertain responses; replay the same command when appropriate. Source/permission conflicts refresh current data and require review before a fresh decision. Disable stale actions and prevent cross-estimate/actor cache reuse.
- Invalidate relevant costing summary/detail, suggestions, Designer inbox, estimate detail/list/totals and readiness queries after mutations. Do not clear unrelated local estimate edits silently or overwrite saved costing on catalogue refresh.
- Native serializers/parsers must retain Custom metadata and new provenance. Render backend blockers rather than manufacturing a price when old/unknown fields are encountered. Add native request, acceptance, costing and approval interactions, not merely a web-only redirect.
- Verify loading, incomplete/empty, awaiting acceptance, changes requested, approved, stale source, no permission and uncertain-save states. Use existing design primitives, responsive layouts, accessible labels, keyboard focus and contrast without introducing decorative redesign or new dependencies.

## T5–T7: review and verification

Integrate before final checks. Review the final diff against the baseline, inspect every central registry/mirror and verify UI fixtures against actual backend DTOs. In Mode A, run the integrity reviewer after writers finish, resolve its confirmed findings, then run the verification runner. Do not describe tests run during concurrent edits as final verification.

| Verification | Commands or evidence | Acceptance criteria |
| --- | --- | --- |
| New domain/service/route tests | From `backend`, focused `npm test -- tests/<new-custom-cost-test>.test.ts` files declared in T0; include real replica-set assignment/approval/publication races | AC1–AC6, AC9 |
| Existing assignment and mode calculations | `npm test -- tests/designer-assignment.test.ts tests/designer-assignment-routes.test.ts tests/designer-assignment-mongo.replica-set.test.ts tests/ai-estimator-knowledge-mode-calculation.test.ts tests/estimate-mode-pricing.test.ts tests/estimate-price-ownership.test.ts tests/estimate-component-pricing-contract.test.ts` | AC2–AC4, AC7 |
| Publication, Client edits and source/history | `npm test -- tests/estimate-publication.test.ts tests/estimate-publication-mongo.replica-set.test.ts tests/quotation-edits.replica-set.test.ts tests/quotation-approvals.replica-set.test.ts tests/estimate-collaboration.replica-set.test.ts tests/client-quotation-projection.test.ts tests/client-quotation-rendition.replica-set.test.ts tests/estimate-pdf-routes.test.ts tests/estimate-proposal-pdf.test.ts` | AC4–AC7 |
| Authorization/inventory | Focused route-operation registry, authorization policy, Super Admin personal-operation, OpenAPI and web/native provenance tests; asymmetric identities and projects | AC2–AC3, AC9 |
| Prior feature compatibility | Existing Designer-signoff tests plus affected finance/Procurement approved-source tests selected from the consumer audit | AC7 |
| Web rendered interactions | Focused new costing tests plus `LeadEstimateWorkspace` catalogue/checklist/first-submit, `configuredEstimate`, Designer inbox and Super Admin assignment tests | AC1–AC2, AC5–AC6, AC8–AC9 |
| Native interactions/contracts | From `mobile`: focused authoring/Designer-costing API/model/rendered tests; `npm run test:contracts` | AC1–AC2, AC5–AC6, AC8–AC9 |
| Backend integrated lane | From `backend`: `npm run typecheck`, `npm test -- --maxWorkers=1`, `npm run build` | AC1–AC7, AC9 |
| Frontend integrated lane | From `frontend`: `npm run typecheck`, `npm test -- --maxWorkers=2`, `npm run build` | AC8–AC9 |
| Native integrated lane | From `mobile`: `npm run typecheck`, `npm test -- --runInBand`, `npm run export:android` | AC8–AC9 |
| Browser behavior | Actual components/styles at 390, 768 and 1440px; requester and Designer paths, keyboard/focus, cost labels, incomplete totals, conflict/retry and accessibility scan; inspect console/network errors | AC8 |
| Hygiene | Root `git diff --check`, `git status --short`, baseline comparison and final owned-path review | All |

Use `backend/tests/helpers/mongo-replica-set.ts` and create required indexes explicitly in tests because the helper disables automatic index creation. Include successful competing source/assignment mutations, not only preloaded stale fixtures. Test privacy by inspecting actual customer projections/artifact inputs, and test financial output against independently calculated expected paise values.

Run focused suites first, then the integrated lanes once on finished code. Repeat only affected checks after fixes or to resolve failures. Limit worker counts to avoid the prior resource oversubscription. If a command is unavailable or blocked, report that exact limitation; do not silently replace the required check with a weaker one. There is no repository lint script and no lint-success claim.

Browser QA can use an isolated fixture-backed frontend while the application backend stays stopped. Read the Playwright skill before automation, exercise real components with the final API shape, and clearly distinguish this from authenticated full-stack E2E. Native interaction tests and Android JS export do not constitute physical-device validation.

## Rollout readiness and handoff

- Additive collections/index definitions must be proven against isolated test data. Document precise index names and the release dependency; do not silently build live indexes at startup or execute a write migration. A production rollout, if later requested, needs scoped dry-run/conflict evidence and a backup/rollback plan.
- No historical custom-cost approval is fabricated. Existing drafts with Custom lines require review before a new publication; historical issued artifacts and exact committed retries remain available under existing access rules.
- Coordinate compatible backend/web/native deployment in the eventual release. Rolling back enforcement must not delete costing decisions or corrupt frozen snapshots; any policy rollback is a separate operational decision.
- Keep logs and synthetic screenshots under `/tmp/lisno-custom-cost-approval/`. Builds may create ignored `backend/dist`, `frontend/dist` and `mobile/dist/android`; report outputs and remove task-owned temporary servers/files when no longer needed. Do not commit runtime artifacts.
- Final handoff reports implemented behavior, principal files, exact check results and AC coverage, baseline failures versus new regressions, unrun checks, remaining risks and external actions not performed. Do not mark the feature complete while a required acceptance criterion is unresolved.

## Execution record

The user approved this plan and selected Mode A. Initial execution snapshot: `/tmp/lisno-custom-cost-approval/execution-baseline.tar.gz`, SHA-256 manifest and initial status/diff in the same directory (4,882 files; 160 dirty paths). No baseline work is to be discarded.

The backend, web and native writers completed independent read-only audits before contract handoff. Canonical DTOs are in `backend/src/contracts/estimate-custom-costing.ts`, re-exported through `shared/estimation/estimateCustomCosting.ts`. The line provenance field is `customCostApproval: { decisionId, sourceFingerprint }`; private inputs use a unit/components union and are only available through authorized costing projections.

Frozen HTTP surface: GET `/estimates/:estimateId/custom-costing`; GET its `/designer-suggestions`; POST its `/requests`; POST its `/requests/:requestId/cancel`; GET `/designer/custom-costing-requests` (pending and accepted by default, optional status); POST `/designer/custom-costing-requests/:requestId/decision`; PUT `/estimates/:estimateId/custom-costing/lines/:lineId`; POST the latter's `/decision`. Line mutations return the refreshed workspace. Request creation/cancel return the request; inbox decisions return the inbox item. Responses retain the established `{ data }` envelope. Incomplete price is null and `readyToSend` means the custom-cost gate only, not a bypass of other estimate gates.

Audit checklist: ordinary configured/PMC/in-house refresh; staff save and omission compatibility; V3 Client mode/tier/dimension updates; submit/threshold/send; direct publication before artifact and in transaction; draft/customer PDF; published/retry snapshots; all private-cost projections. Native V3 parsing and dedicated accepted-Designer workspace avoid the existing normal-Design assignment access cycle.

Baseline checks recorded before edits: backend focused 115 passed / four failed (three sandbox listener restrictions and one existing PDF expected-value mismatch); web focused 94 passed / four existing catalogue-save failures. Logs are in the task temporary directory. These reports do not substitute for final verification.

Backend baseline listener rerun passed 3/3, leaving the selected baseline at 118 passed / one existing PDF assertion failure. Native baseline passed 67/67 across authoring API/model/workspace. Canonical inventory now contains 253 permissions, 588 protected operations and 251 routed permissions; new permissions are limited to requester roles and personal Designer actions. Root authorization/provenance checks passed 66 backend assertions and four native assertions. These are intermediate contract checks.

### Integrated implementation and review checkpoint

- Web and native request/accept/cost/approve flows are implemented and frozen. The costing assignment remains separate from the later project Designer appointment. Backend pricing, immutable decision evidence, private-cost projections and publication fences are integrated.
- Root integrated all eight operations, runtime route tests, OpenAPI, permission mirrors, shared pricing sources and client types. Backend/shared pure component and aggregate pricing files match exactly. No dependency or lockfile change was needed.
- Real-component browser verification passed 27 viewport/state combinations (390, 768 and 1440 pixels), request and acceptance actions, keyboard draft-save/approval, and exact failed-request replay. Three axe WCAG A/AA views reported no violations and no page errors. Evidence and verified source hashes: `/tmp/lisno-custom-cost-approval/browser/`. These tests use synthetic API responses; the application backend remains stopped.
- Independent integrity review identified a stale persisted PMC payment summary when a previously approved Custom price becomes pending. The backend owner is applying explicit unset semantics and a replica regression before freezing.
- Four router failures reproduce on the exact pre-task baseline (`web-router-baseline.log`); four catalogue and six checklist failures were also reproduced by the web owner. Final suite results will distinguish these from any new failures.

Backend freeze: 13/13 custom replica scenarios pass, including unequal projects with separate identities, all three publication modes, source-change rollback and stale PMC summary removal. Final backend typecheck passes. The explicit summary unset resolves the confirmed integrity finding.

### Final verification record (in progress)

The independent integrity reviewer completed its frozen-tree review with no unresolved confirmed defects. No product/test source changed during final verification; the source manifest is `/tmp/lisno-custom-cost-approval/final-source-hashes.json`.

| Check | Result | Evidence |
| --- | --- | --- |
| Backend frozen feature routes and replica tests | 35/35 passed (22 route, 13 replica) | `final-backend-*.log` |
| Backend typecheck/build | Passed | Verification runner logs |
| Web typecheck/build | Passed; build reports its large-chunk warning | `final-web-typecheck.log`, `final-web-build.log` |
| Native typecheck | Passed | `final-native-typecheck.log` |
| Native full suite | 199 suites, 1,985 tests passed | `final-native-tests.log` |
| Android JavaScript export | Passed | `final-native-export.log`; output `mobile/dist/android` |
| Web browser interaction/responsive/accessibility | Passed 27 viewport/state combinations; no axe violations/page errors; request, accept, keyboard save/approve, exact retry passed | `browser/report.json`, matching component source hashes |
| Dependency/lockfile and shared mirror checks | No dependency/lockfile changes; pure pricing mirrors match | Frozen source manifest |

All log names are relative to `/tmp/lisno-custom-cost-approval/`. Full backend/web suite results are pending failure comparison against the saved pre-task source. Browser verification used synthetic API responses and real components; no live authenticated backend journey or physical-device Android test was performed.

Acceptance evidence: AC1/AC4 cover current scope, paise arithmetic and unequal projects in the replica suite; AC2/AC3 cover invitation/acceptance, asymmetric identity, active assignment, replay and immutable decision history; AC5/AC6 cover all-mode publication, source invalidation and rollback after PDF rendering; AC7 covers immutable snapshot/provenance regression suites and downstream source review; AC8 covers web/native rendered interactions and browser checks; AC9 covers canonical contracts, route tests, mirrors, typechecks and builds.

No application backend startup, production mutation, deployment, migration/index operation, seed, commit, push or real external message was performed. Temporary browser fixture server has been stopped. Ignored build outputs: `backend/dist`, `frontend/dist`, `mobile/dist/android`.

Web full-suite reconciliation: `npm test -- --maxWorkers=2` finished with 7,933 passed and 146 failed across 493 files. Of those failures, 143 reproduce by exact test name on the pre-task source. Two obsolete expectations were corrected (54 protected routes and Custom prices remaining pending); focused reruns passed 7/7 and 1/1 respectively. One accessibility test timed out in the broad run and passed unchanged in a focused rerun. No unresolved new web failure remains; the full suite is still red due to existing failures. Full classification: `web-full-failure-classification.json`. Only test files changed after the product freeze, so successful browser/source-hash/build evidence remains applicable.

The Android export modified a tracked runtime log; `mobile/.expo/dev/logs/export.log` was restored byte-for-byte from the pre-task archive, preserving the original contents. No product data was restored or reverted.

Late PDF verification: two timeouts were caused by active-user validation missing from memory-auth test fixtures. The narrow follow-up review also identified a genuine published-PDF role regression: the default staff route called an admin-only historical reader for owning Sales users. Designer access remains through the existing revision-PDF route; the default PDF permission already excludes Designers. The backend owner is adding a separately scoped staff historical reader and regression coverage; the admin reader will remain unchanged. The earlier no-open-findings verdict is superseded until this fix is reviewed. No application backend was started.

### Final handoff, 2026-11-29

The late PDF issue is resolved by using the existing staff-scoped revision reader for historical default PDF downloads. The admin review reader and permission registry remain unchanged. Default stored-PDF coverage is Sales/Super Admin; assigned Designer coverage uses the existing revision-PDF endpoint. Costing-only Designers gain no general PDF access. The route also retains current actor/version checks around newly rendered PDFs.

Post-fix verification: PDF routes **16/16 passed**; custom replica, publication and revision companions **99/99 passed**; backend typecheck and production build passed. Evidence: `backend-pdf-corrected-final.log`, `backend-pdf-historical-fix.log`, `backend-pdf-historical-types.log`, `backend-pdf-historical-build.log`. The product change after the earlier freeze was one historical-reader call; the other follow-up edits only correct/extend test fixtures and assertions.

Backend full suite completed with **8,626 passed, 68 failed, 30 skipped** across 438 files. Failure reconciliation found **58 pre-existing failures** reproduced on the exact saved baseline, **8 timing failures** passing unchanged isolated reruns, and **2 PDF fixture timeouts** addressed by the corrected active-user fixtures and covered in the final passing PDF suite. A separate Mongo suite-level timeout passed all **6/6** on isolated rerun. The follow-up PDF review also caught and fixed historical Sales access, as described above. Full suite was not rerun after this focused fix; affected suites, typecheck and build were rerun.

Web full suite completed with **7,933 passed, 146 failed**; **143 failures** reproduce on the saved baseline, the two outdated assertions now pass, and the accessibility timeout passed unchanged. Mobile full suite is **1,985/1,985 passed** across 199 suites. Web/native typechecks, web build and Android JavaScript export passed. Browser fixture checks passed 27 viewport/state combinations, keyboard/request/retry interactions and three axe checks.

The full repository suites remain red because of documented baseline failures. No known unresolved new failure remains after focused reconciliation. The browser used synthetic API responses; no authenticated live-backend end-to-end journey or physical-device Android verification was run. No lint script exists. No production migration/index operation, deployment, seed, commit, push or real external message occurred; the application backend was not restarted.

Principal files: `backend/src/contracts/estimate-custom-costing.ts`; new custom-cost models/domain/services/routes/OpenAPI fragment; existing estimate pricing/publication/projection and PDF route integrations; `frontend/src/features/leads/CustomCostingPanel.tsx`; `frontend/src/features/designer/DesignerCustomCostingPage.tsx`; `mobile/src/features/custom-costing/`; canonical authorization and shared pricing mirrors. No dependency or lockfile changes.

Verification manifests and complete logs are under `/tmp/lisno-custom-cost-approval/`: `root-final-checks.json`, `web-full-failure-classification.json`, `final-backend-verification.json`, and `handoff-source-hashes.json`. Ignored build artifacts remain `backend/dist`, `frontend/dist`, `mobile/dist/android`; temporary visual evidence is in `browser/`.

### Save-regression follow-up, 2026-11-29

The user reports `ESTIMATE_PRICE_READ_ONLY` when saving after this feature. This is a failure of the already-approved save behavior (AC1/AC6), not a new product requirement, so the existing approvals and Mode A remain applicable. Initial current status, full diff, SHA manifest and target copies are saved under `/tmp/lisno-custom-save-regression/`.

One backend owner is tracing and reproducing the actual configured-save route and owns its narrow fix/regression tests. An independent read-only frontend trace is checking the actual serializer and generated identities against that route. The root owns integration, this record and final reconciliation. Preserve Standard price ownership, server-owned Custom approvals, pending/null Custom prices, stable room/line IDs and unrelated saved work. Verify through actual save requests, then run focused affected checks and typecheck/build as appropriate. Do not restart the application backend or repeat unrelated full suites.

Runtime diagnosis: the user confirmed the error occurred after selecting Custom. The web serializer sends the intended pending Custom payload (`main_line`, `customizationType: custom`, Configuration source and null price); it does not invent persisted IDs for new rows. The running local backend on port 3000 had **zero** custom-costing OpenAPI paths and had been launched roughly 22 hours earlier without watch mode. The code/build on disk contained the new workflow.

The user chose to restart the service personally. After that restart, a read-only public-schema request returned **eight** custom-costing paths, confirming the current workflow is loaded. No application process was started or stopped by Codex, and no pricing guard was loosened. A page refresh is needed before retrying the save; the user's actual estimate save has not been performed by the agent.

Save follow-up verification completed: three actual configured-route scenarios passed across Sub-Vendor, PMC and In-house. They cover pending save/resave, approved unchanged save, Standard → Custom → Standard, other Standard rows in the same request and forged-price rejection. No backend product code changed. Evidence: `/tmp/lisno-custom-save-regression/backend-save-final.log`; typecheck passed.

### Assignment-picker parity follow-up, 2026-11-29

The user reiterated the original requirement: use the same available-Designer assignment/request experience as Super Admin project Design assignment, including language, location and availability/workload. This corrects the existing AC2/AC8 implementation without changing approved product scope. The backend already uses identical active/non-deleted filtering, distinct non-completed project counts, shared language/location matchers, sorting, search and pagination. Purpose-specific assignment and pre-Client-approval costing eligibility remain separate. No calendar availability or preferred-work-location data is invented.

Latest user clarification places a compact Assign Designer control directly under each selected Custom Main Line. Open the reused Super Admin-style candidate picker from that control; do not place a large assignment panel above the estimate. Reuse a small stateless presentation component for the candidate rows, search and pagination. Show Projects handling, preferred/known languages, location/match descriptions, Send assignment request, Request sent and Cancel request, plus total active Designers. Retain explicit replacement selection after acceptance and all current permissions, unsaved-change locks, source/version checks and uncertain-response retries. Existing Super Admin eligibility and behavior remain unchanged.

Ownership: web writer owns the shared presentation and the two panels plus focused tests/styles; root owns this plan, integration and rendered browser checks. Backend remains unchanged. Baseline status/diff/hashes and target copies are in `/tmp/lisno-custom-assignment-parity/`. Verify both panels, request/cancel/pending states, permission/stale/unsaved behavior, responsive/keyboard/axe checks, typecheck/build and diff hygiene. Reuse the existing approvals and Mode A; no new gate is required for this parity correction.

Latest UI clarification: keep the Main Line UI simple. Show inline Designer/request status and Assign Designer only for Custom rows, with a save-first explanation when the scope is unsaved. Open the shared available-Designer picker on demand. Retain the approved estimate-scoped costing assignment; the picker explains that it covers Custom items in the estimate.

The user also confirmed Designer delivery as a task. A separate frontend owner integrates actual pending/accepted costing tasks into the Designer's screen using the existing costing queue and acceptance APIs, including when no project Design tasks exist. Pending requests expose Accept/Decline; accepted tasks open the existing cost-and-approve workspace. This changes visibility, not backend Task records or authorization. Owners are non-overlapping: requester/picker writer owns lead builders and shared candidate presentation; Designer-task writer owns Designer queue/workspace/home integration; root owns browser QA and final reconciliation.

### Compact assignment and Designer tasks: completed verification

- Custom Main Lines show one compact inline action/status. Unsaved scope shows the save-first state. One shared Assign Designer dialog reuses the Super Admin candidate presentation and the existing parent workspace query; no additional per-line reads or assignment APIs were added.
- The Designer home dashboard displays actual costing tasks independently of project/design-plan loading, empty or error states. Designers accept/decline a request, then open the existing costing workspace to enter and approve costs. Existing role/actor/version/idempotency rules remain authoritative.
- Independent integrity review found no confirmed defect in permission loss, stale data, unsaved scope, stable identity, request/cancel behavior, uncertain retries, focus return or existing Super Admin parity.
- Final integrated frontend tests: **148/148** passed across five affected files. The owner's additional actual-workspace tests **5/5**, Super Admin costing entry **1/1**, and focused Designer accessibility **1/1** passed. Frontend typecheck and production build passed; Vite retains its existing large-chunk warning. No full-suite rerun was performed for this bounded UI follow-up.
- Final real-component browser fixture passed **24 viewport/state combinations** across 390/768/1440 pixels, request/cancel, Custom/Standard visibility, exact uncertain retry, modal focus return, and keyboard task acceptance. Two axe checks reported zero violations; no page errors. Visual screenshots use the actual Main Line builder, assignment dialog and embedded task component with synthetic API data and application styles. The user's actual estimate was not mutated by this verification.
- The final scoped CSS adjustment keeps controls square despite role-theme overrides; the build and browser checks include it. All 14 frontend owner hashes were reconciled, and no package/lockfile changed. `git diff --check` passed.

Evidence: `/tmp/lisno-custom-assignment-parity/final-verification.json`, `final-browser-report.json`, owner handoff manifests and browser screenshots. Save-path evidence remains `/tmp/lisno-custom-save-regression/backend-save-final.log` (3/3 actual route scenarios, no backend product changes). Source/worktree baselines remain preserved. No deployment, migration, seed, commit or push was performed. The user restarted the real local backend; Codex only started/stopped the isolated frontend verification fixture.

### Designer header label contrast correction, 2026-11-29

The user reported an unreadable action label on the Designer costing screen. A Custom-costing link selector incorrectly applied dark green text to the header reminder's dark background. Removed only that header selector from `frontend/src/features/leads/customCosting.css`, restoring the shared reminder's light text without changing the task workflow or permissions.

Verified the real header-link and queue components in an isolated fixture at 390px and 1440px: computed text is `#fffdf6`, minimum contrast across the existing gradient endpoints is **7.79:1**, hover/focus keep the label readable, and keyboard acceptance exposes the existing Open costing action. Axe reported zero violations and no page errors. Evidence: `/tmp/lisno-custom-costing-header-contrast/browser-report.json` and screenshots. No dependencies, backend changes, new tests, application restart or deployment; typecheck/build/full suites were not repeated for this one-selector CSS correction.
