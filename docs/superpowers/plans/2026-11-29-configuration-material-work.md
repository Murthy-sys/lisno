# Configuration Material / Work implementation plan

Date: 2026-11-29
Status: Implemented and verified in Mode A. No deployment or backend restart performed.

## Execution record

- Baseline captured in `/tmp/lisno-material-work-baseline/`: dirty paths, tracked diff and source/test archive.
- Shared contract settled: revision `category` and `material`; versioned `PUT .../revisions/:revisionId/material-configuration`; reusable `GET/POST .../material-options`. Missing category remains Work. Material fields are optional in drafts.
- Shared TypeScript contracts/API adapters implemented by primary agent. Backend and frontend implementation are running in separate owned paths.
- Read-only audit identified three direct pricing readers requiring category guards: estimator catalogue, purchase-order mode resolution and Main Line vendor links. An independent bounded agent owns these guards and their regression tests. They preserve existing workflows and prevent retained Work data being interpreted as current Material pricing.
- No service restart, live data write or migration is authorized or performed.
- Backend and frontend implementation finished. Integrity review confirmed CAS, identity, immutable revisions and Work pricing isolation. Two findings fixed: delayed dropdown focus restoration and sync compatibility for default Work revisions.
- Existing offline estimator synchronization does not carry the new Material option collection. Default Work revisions remain compatible; Material-bearing revisions now fail explicitly before sync writes rather than transferring incomplete references. Extending that separate tool is outside this feature.
- Integrated focused checks: backend Material replica-set + registry + sync integrity, 75 passed; frontend Material + workspace + API + Work regressions, 157 passed. Broader existing backend focused suites had 333 passes and two vendor failures reproduced identically against the captured pre-change source.
- Browser component QA with synthetic API data: desktop 1440px and mobile 390px; arbitrary pack text and exact paise payload; saved values after reload; Add item and returned keyboard focus; retained edits after a failed save; no horizontal overflow; no axe violations in Material Mode; no runtime exceptions during final interactions. This does not claim live-backend deployment verification.
- Temporary browser harness/screenshots moved out of the repository to `/tmp/lisno-material-qa/artifacts`; test browser and test-only Vite server stopped. Existing backend service was not restarted.
- Final independent integrated verification: **451 tests passed**, backend/frontend typechecks and production builds passed, `git diff --check` passed. Three pricing projection replica-set suites contributed 219 passing tests. Integrity reviewer confirmed both findings resolved with no residual confirmed defects.

### Exact final checks

All commands below exited 0:

```sh
cd backend
npm test -- tests/ai-estimator-knowledge-material.replica-set.test.ts tests/route-operation-registry.test.ts tests/estimator-sync-integrity.test.ts
npm test -- tests/estimator-catalogue-estimate.replica-set.test.ts tests/main-line-vendor-links.replica-set.test.ts tests/project-purchase-order-mode.replica-set.test.ts
npm run typecheck
npm run build
```

```sh
cd frontend
npm test -- src/features/ai-estimator-knowledge/KnowledgeMaterialModePanel.test.tsx src/features/ai-estimator-knowledge/KnowledgeItemWorkspace.configurationModes.test.tsx src/features/ai-estimator-knowledge/knowledgeApi.test.ts src/features/ai-estimator-knowledge/KnowledgeModePanelPendingChanges.test.tsx src/features/ai-estimator-knowledge/KnowledgeModeSpecificationsSave.test.tsx src/features/ai-estimator-knowledge/knowledgeSectionPayload.test.ts
npm run typecheck
npm run build
```

Repository checks: `git diff --check`, `git status --short`. Final status snapshot: `/tmp/lisno-material-work-verification-status.txt`. Principal changed paths are the Material Mode panel/workspace, Configuration Material service/model/domain, revision lifecycle/contracts, shared API/types and three narrow pricing-reader guards. Existing-path comparison is recorded at `/tmp/lisno-material-work-baseline/changed-existing-paths.txt`.

Build warnings: existing Mongoose deprecated `new` option and Vite chunks above 500 kB. Ignored build outputs: `backend/dist/`, `frontend/dist/`, `frontend/node_modules/.tmp/`. No dependencies added. Full repository suites were not run; no lint script exists. Two additional vendor test failures were confirmed in the pre-change archive and left untouched. Live runtime loading requires the user's normal service reload/restart; no production verification or data operation was performed.

Source of truth: [Approved specification](../specs/2026-11-29-configuration-material-work-design.md).

## Outcome and boundaries

Add a persisted Material / Work choice to each Configuration revision. Existing records default to Work and retain the current Overview, Mode, tiers, pricing and activation behavior. Material uses a dedicated Mode form with all approved fields, saved through authenticated Configuration APIs.

Pack size accepts arbitrary bounded text. Price is INR per selected pack before GST, persisted in integer paise; MOQ is a positive whole-number pack count. Stock check is a requirement flag. This task adds configuration data, not ordering enforcement or live inventory.

Only Configuration, its API/contracts and focused coverage are in scope. Preserve existing Work data and immutable revisions. No Designer, Client, Estimation or Procurement workflow changes, dependencies, live migrations, service restarts, commits or deployment.

## Evidence informing the implementation

- `backend/src/services/ai-estimator-knowledge-item.service.ts` owns section updates, revision creation, activation, content digests and response serialization. Changes must cover those lifecycle paths rather than merely adding form fields.
- `backend/src/domain/ai-estimator-knowledge-completeness.ts` derives completeness and revision digests. Material completeness must be category-aware while Work remains unchanged.
- `backend/src/routes/ai-estimator-knowledge-admin.ts` already protects revision/section operations and registers reusable master routes. Extend established conventions with explicit request validation.
- `frontend/src/features/ai-estimator-knowledge/KnowledgeItemWorkspacePage.tsx` selects draft before active revision and coordinates saving, activation and unsaved navigation. Category switching belongs at that boundary.
- `KnowledgeModePanel.tsx` remains the Work editor. A separate Material panel limits regression risk.
- `shared/knowledge/knowledgeApi.ts` and frontend API/type adapters require coordinated contract changes; do not assume all contracts are frontend-local.
- The worktree contains extensive prior edits and untracked files. Existing changes must be understood before assigning any target to a writer.

## Execution and ownership

Keep one parent task in progress at a time. Tasks 3 and 4 are independent children of the implementation task after Task 2 freezes their contract.

- Primary agent: baseline, contract decisions, shared API/types, cross-layer integration and final reconciliation.
- Backend owner: Configuration models/domain/services/routes, applicable authorization/OpenAPI additions and backend tests. No frontend/shared-file edits after the contract is frozen.
- Frontend owner: Configuration workspace, separate Material panel, adapters/styles and rendered tests. No backend/shared-file edits after the contract is frozen.
- Review and verification: inspect the integrated work after writers finish. Report findings before final handoff.

If execution Mode A is selected, use separate backend and frontend agents for Tasks 3 and 4, then `integrity_reviewer` and `verification_runner`. All writers must preserve other agents' edits and notify the primary agent before changing the agreed contract. If Mode B is selected, the primary agent performs these tasks sequentially, including equivalent review and verification. No agents run before the execution choice.

## Task 1: Capture baseline and trace Configuration consumers

Dependencies: task-plan approval and execution-mode selection.

1. Capture `git status --short`, existing per-target diffs and copies of relevant untracked targets in temporary local artifacts. Do not stage or revert anything.
2. Trace revision copying, duplication, serialization, digest generation, completeness, option lookup and Configuration-owned price projection paths.
3. Identify existing reusable-choice storage and brand conventions. Reuse supported mechanisms where semantics match; avoid changing Work brand relationships.
4. Identify focused tests and replica-set setup. Record pre-existing failures separately from changes introduced here.

Acceptance: clear file ownership and known existing modifications; verified paths for missing-category compatibility and prevention of Material-to-Work pricing leakage. If isolation requires an out-of-scope workflow change, report it before expanding scope.

## Task 2: Settle and implement the shared contract

Owner: primary agent. Depends on Task 1. Acceptance criteria: AC1–AC7.

1. Define `work | material` revision category with absent values interpreted as Work. Keep existing `main_line | temporary` identity independent.
2. Define a separate Material configuration payload: description, stable brand reference, pack-size text, MOQ, two verification flags, lead-time enum, stock-check flag, stable material-type reference and price in paise. Optional draft fields remain distinguishable from explicit No/zero.
3. Specify exact category/material read-save shapes, expected-version handling, error responses, option list/create shapes and query keys before parallel writers start. Prefer existing revision operations where their semantics fit; do not implement category updates as unversioned main-line metadata.
4. Define how switching persists category while retaining saved Work and Material branches, including draft copying and conflict responses. Include category/material values in revision digests and detail responses.
5. Define reusable option normalization and uniqueness for material types and brands, and text-preserving pack-size suggestions. New option persistence must be atomic and duplicate-safe.
6. Extend shared/frontend/backend types and API adapters under primary ownership. Publish exact operation names and file boundaries to both writers.

Acceptance: both writers can implement against one typed contract; Material values cannot be treated as Work rates. No implicit numeric parsing of pack size or rupee/paise ambiguity.

## Task 3: Implement Configuration backend persistence and validation

Owner: backend owner. Depends on Task 2; may run alongside Task 4. Acceptance criteria: AC1, AC3–AC7, AC9.

Affected areas: `backend/src/models/AiEstimatorKnowledgeRevision.ts`, Configuration section/model extensions as required, `backend/src/contracts/ai-estimator-knowledge.ts`, Configuration validation/completeness domain, item/reference services, admin routes, operation registry, audit definitions and OpenAPI inventory where needed.

1. Persist the approved category and Material payload through the existing draft lifecycle. Preserve stable IDs, actor audit, transactions, CAS/version checks and immutable active history.
2. Implement strict server validation, including bounded text, valid references/enums, positive integer MOQ, explicit booleans and nonnegative safe-integer paise. Preserve incomplete drafts; require all Material fields at the appropriate completeness boundary.
3. Ensure category switching, draft creation and duplication retain both branches without updating historical revisions or Work rates.
4. Provide reusable choice APIs using existing Configuration authorization conventions. Normalize equivalent additions and handle concurrent duplicate creates deterministically. Reuse saved brands without changing Work associations; support authorized entry when there are no choices.
5. Make Material completeness independent of Work-only requirements. Prevent Material revisions from being published as Work pricing through Configuration projections. Preserve latest-draft/active selection semantics and do not fall back to an old Work revision when the current category is Material.
6. Synchronize protected operations, response allowlists and OpenAPI for added routes. Keep permissions operation-specific.
7. Add focused service/route/domain tests and replica-set coverage for transactional saves, conflicts and concurrent reusable-option creation.

## Task 4: Implement Material Mode UI

Owner: frontend owner. Depends on Task 2; may run alongside Task 3. Acceptance criteria: AC1–AC4, AC8–AC9.

Affected areas: `KnowledgeItemWorkspacePage.tsx`, a separate Material Mode panel and supporting controls, Configuration adapters/query hooks, scoped styles and rendered tests under `frontend/src/features/ai-estimator-knowledge/`.

1. Add semantic Material / Work radios above the existing section navigation. Work renders the current editor unchanged. Material renders its Mode tab and common item/save controls.
2. Implement all nine requested field groups using existing Mode styling. Use accessible dropdowns for brand/material type and an editable pack-size dropdown. Put Add item inside the material-type dropdown and return focus/selection after successful creation.
3. Display exact lead-time choices, explicit Yes/No controls, pack-unit price and MOQ labels. Validate rupee input before converting to paise.
4. Integrate save/discard and navigation guards for category changes. Retain edits after failed saves, handle conflicts, and clear stale local data when the item/revision/role changes.
5. Invalidate detail, completeness and affected choice queries after mutations. Do not treat optimistic choices as persisted after a failed request.
6. Cover loading, empty, retry, forbidden, read-only, saving and stale-version states. Stack fields on mobile without introducing a new design system.
7. Add rendered tests for Work preservation, category switching with dirty edits, free-form pack sizes, add/reuse material type, exact price payload, save/reload, failures and keyboard names/focus.

## Task 5: Integrate and review

Owner: primary agent with reviewer in Mode A. Depends on Tasks 3 and 4.

1. Inspect the full target diff against the captured baseline, preserving unrelated edits.
2. Verify end-to-end payload compatibility, saved category restoration, branch retention and option cache refresh.
3. Review authorization with unequal identities, stale revisions, duplicate option creation and readonly active history.
4. Use paired Work/Material items with unequal prices to prove Material prices cannot affect Work calculations or approved artifacts. Check activation/completeness and revision copying explicitly.
5. Fix review findings within scope, then pass the integrated worktree to verification.

## Task 6: Verify and hand off

Owner: primary agent; verification runner in Mode A. Depends on Task 5. All acceptance criteria must have evidence.

Start with focused checks; broaden only where contract impact or failures justify it:

- Backend: run new Material validation/service/route tests plus existing `ai-estimator-knowledge-validation.test.ts`, `ai-estimator-knowledge-item.service.test.ts`, `ai-estimator-knowledge-routes.test.ts` and `ai-estimator-knowledge-models.test.ts` using `cd backend && npm test -- tests/<file>.test.ts`.
- Transactions: run the applicable Configuration replica-set integration tests and new Material transaction cases using the repository's replica-set setup. A missing replica set is a verification limitation, never a reason to bypass transaction semantics.
- Frontend: run new Material interaction tests plus `KnowledgeItemWorkspace.configurationModes.test.tsx`, `KnowledgeModePanelPendingChanges.test.tsx`, `KnowledgeModeSpecificationsSave.test.tsx` and affected API/payload tests using `cd frontend && npm test -- <test-path>`.
- Run `npm run typecheck` and `npm run build` in backend and frontend after integration. Run broader affected suites where shared-contract changes require them; separate unrelated baseline failures.
- Browser checks where runtime/tooling permits: Work and Material at desktop and narrow mobile widths; keyboard category/select/add/save interactions; save/reload and unsaved-switch behavior; error/empty states; console and request failures. Do not restart the user's backend. Report if the running service is stale or unavailable.
- Run `git diff --check` and `git status --short`. There is no lint script; do not report lint as passed.

Acceptance evidence map:

| Spec criteria | Required evidence |
| --- | --- |
| AC1–AC2 | Legacy Work defaults, unchanged Mode regression tests, category save/reload and dirty-switch tests |
| AC3–AC4 | All fields round-trip, arbitrary pack values, exact paise, reusable option selection and concurrent duplicate handling |
| AC5 | Invalid payload/reference, denied identity and stale-version tests |
| AC6–AC7 | Work/Material isolation, immutable history, digest/copy and category completeness/pricing availability tests |
| AC8 | Rendered accessibility/interaction checks plus available browser width/state checks |
| AC9 | Focused suites, transaction evidence, typechecks/builds, baseline reconciliation and diff hygiene |

Final handoff states what changed, key files, exact checks/results, any unrun checks and remaining limitations. No migration/backfill is planned; legacy category compatibility is read-time. Report ignored temporary artifact paths and remove unnecessary outputs. Do not claim completion if acceptance criteria remain unverified.
