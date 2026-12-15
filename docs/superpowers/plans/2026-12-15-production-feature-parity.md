# Complete production release and feature parity task plan

Approved specification: [Production feature parity and release verification](../specs/2026-12-15-production-feature-parity-design.md).

## Execution boundaries
- Specification and task plan approved; user selected Mode A. Implementation proceeds with bounded parallel ownership and sequential integrated review/verification.
- Initial status: only the approved specification is untracked; HEAD is `46b5a12c`. Recheck status and relevant diffs before writing. Preserve unrelated edits and explicitly reconcile intended untracked application files.
- Release scope is the complete reviewed local application, not selected commits or only the material fix. Production data, secrets, uploaded files and local runtime outputs are excluded.
- No dependency addition, schema migration, seed, backfill, replacement hosting service or mobile-store release is planned.
- User requested production delivery. Identify the existing services before rollout; do not infer commit/push authority. Finish concrete release preparation before requesting any missing action authority.
- Keep one parent task in progress. In Mode B all work is inline. In Mode A use the non-overlapping ownership below, then an independent integrity review and final verification.

## 1. Establish release inventory, deployment evidence and contracts
Owner: primary agent. Dependencies: none. Acceptance: AC1, AC3, AC4, AC6.

- Capture source status and the complete intended release inventory: frontend, backend, shared sources/assets, required assistant sources and deployment tooling. Record the revision and any reviewed uncommitted source changes without recording secrets.
- Read-only discovery of the current production frontend/API and supporting services: stable service IDs, repository/branch, current deployed revisions, root directory, build/start commands, build filters, assistant topology, mail readiness and rollback revision. Use a connected Render tool if available; otherwise identify a supported existing mechanism. If access is unavailable, continue local implementation and record the live rollout blocker.
- Reconcile the documented `lisno` service and observed `lisno-1` frontend with actual services. Do not assume the paid Singapore blueprint describes the existing deployment.
- Trace normal startup, direct app creation, local supervisors, reminder scheduling, assistant readiness and delivery pauses. Identify which feature states depend on configuration versus dependency readiness.
- Use the existing backend environment configuration for standard defaults, explicit operational pauses and dependency states. Keep launchers from overriding those defaults; do not add a separate policy module.
- Settle a common safe release identifier, a complete source/build manifest and preflight input/output format. Bind identity to reviewed build inputs; an arbitrary environment label or Git SHA with undisclosed dirty sources must not falsely attest parity.
- Prefer an administrative CLI readiness command over adding an application route. Reuse existing health and authenticated capabilities; public metadata contains at most a safe release identifier, never dependency configuration or secrets.
- Record bounded baseline checks and the existing broad-suite failure evidence. Do not blindly repeat the prior 15-minute run before focused verification.

Mode A: independent read-only runtime and deployment audits may run here. Primary owns the settled cross-layer contract and shared files before parallel writers start.

## 2. Implement the standard feature policy and runtime wiring
Owner: backend slice; primary owns cross-layer configuration contracts. Depends on task 1. Acceptance: AC1, AC2, AC5.

Affected areas: `backend/src/config/env.ts`, `backend/src/server.ts`, `backend/src/app.ts`, focused environment/server/app tests and existing assistant/reminder/delivery boundaries as necessary.

- Apply the same enabled standard product defaults to local and production: material configuration, both assistant surfaces, chat attachments, execution reminders and key-collection reminders.
- Preserve explicit operational pauses and distinguish enabled intent from actual assistant/mail capability. Vendor access delivery remains dependent on valid configured mail; never fabricate readiness or delivery success.
- Preserve local demo restrictions, role authorization, suppression, idempotency, scheduler leases and historical invitation behavior.
- Ensure direct app construction resolves consistently while allowing explicit test/compatibility injection. Tests must inject inert/fake transports and must not send real messages because defaults changed.
- Add a table-driven environment/override/dependency matrix. Cover omitted and explicit true/false values, production/development, unavailable assistant/mail, duplicate scheduling and permission-denied actions.
- Review and update stale environment examples/comments to describe actual behavior. This owner controls `backend/.env.example` to avoid overlapping deployment edits.

## 3. Unify launcher and deployment behavior
Owner: deployment-tooling slice. Depends on task 1 contract. Acceptance: AC2, AC3, AC7.

Affected areas: `scripts/local-chat.mjs`, `scripts/render-start.mjs`, `scripts/render-build.sh`, their tests, `assistant-service/deployment/LOCAL_RULES.md`, `assistant-service/deployment/RENDER_FREE_RULES.md`, and `render.yaml` only as justified by verified topology.

- Consume the shared feature policy. Remove local-only automatic feature overrides and expose invalid dependency configuration as a readiness failure rather than silently presenting a full release as ready.
- Retain supervisor health, controlled startup/shutdown and API liveness behavior. Do not force a missing Python dependency to be reported as healthy.
- Document one release procedure for the actual existing deployment. Clearly scope any retained alternate blueprint so it cannot be accidentally applied to the live service.
- Ensure backend, shared, assistant and deployment-script changes are covered by the intended deployment inputs/build filters; frontend must include its shared build inputs too.
- Preserve current service topology, plan, region, storage and public URLs. Live configuration changes belong only to task 8.

Parallelism: tasks 2 and 3 can run concurrently in Mode A once the primary has settled the shared contract. Neither writer edits the other's paths or shared contracts. All writers must preserve concurrent work.

## 4. Add release identity, parity preflight and future-change enforcement
Owner: primary agent/integration slice. Depends on tasks 1–3 contracts; final integration after writers finish. Acceptance: AC3, AC4, AC7.

Affected areas: release tooling under `scripts/`, configuration/readiness/manifest contract, backend build/start metadata, frontend build configuration and deployment guidance, repository `AGENTS.md`. Avoid dependencies unless existing tools cannot satisfy the requirements.

- Generate a complete reviewed source/build manifest and one release identifier consumed by backend and frontend artifacts. Exclude secrets, uploads, test output and local databases. Validate that actual built artifacts correspond to the manifest.
- Expose safe version metadata without adding user-facing implementation clutter. Keep existing public health semantics stable; readiness diagnostics run through the administrative command and existing authorized access.
- Add separate build-time parity and runtime readiness checks. Build checks must not require production secrets. Runtime checks must detect paused standard features, missing required services, stale frontend/backend builds, incomplete source inventory and incompatible release identifiers.
- Never write credentials into command arguments/logs or fetch private data without existing authorization. Return safe named failure states and nonzero exit codes.
- Integrate parity checks into the established build/release commands. Add focused tests that deliberately introduce mismatched feature defaults or release IDs and prove checks fail.
- Add a concise repository rule requiring every new feature gate to update the policy, local/production matrix and release checks. Document legitimate safety exceptions separately.

## 5. Review the integrated change
Owner: primary; `integrity_reviewer` in Mode A after writers finish. Depends on tasks 2–4. Acceptance: AC1–AC5, AC7.

- Review every normal launch path and the selected deployment configuration against the existing backend defaults.
- Check that no credential, internal URL, private project information or pending-recipient list leaks in readiness output or build metadata.
- Review assistant visibility, role boundaries, scheduler startup side effects, pending-work handling, duplicate delivery protection and rollback behavior.
- Inspect the complete release manifest against the worktree, including intended untracked source. Confirm unrelated changes and runtime artifacts are excluded.
- Resolve findings before final verification; reopen the specification only for a material behavior/scope change.

## 6. Verify locally and classify release risk
Owner: primary in Mode B; `verification_runner` in Mode A after integration/review. Depends on task 5. Acceptance: AC1–AC5, AC7.

Run focused checks first, using exact test paths present at execution time:
- Backend: environment/server/app policy tests; `project-assistant-app`, `project-chat-assistant`, Python-provider/readiness tests; key-collection scheduler and reminder tests; vendor delivery tests; release metadata/health tests.
- Launchers: `node --test scripts/local-chat.test.mjs scripts/local-chat-topology.test.mjs scripts/render-start.test.mjs` plus new parity/preflight tests. Use repository-supported invocation for `.mts` tests if affected.
- Transactional behavior: local replica-set tests for `vendor-execution-delivery`, `key-collection-reminder-scheduler`, assistant and vendor-work delivery paths affected by the change. Confirm suites execute, not skip silently.
- Python rules: run the repository's non-model rules/bridge checks when packaging or readiness changes require them. Do not install model weights or run OCR model tests.
- Frontend: focused rendered assistant/capability tests and release mismatch/unavailable-state tests if UI changes; include keyboard and accessible-name checks. For build-only metadata changes, validate the built artifact rather than inventing a UI test.
- Backend and frontend: typecheck and production build. Run the backend full suite after focused checks; run the frontend full suite if application behavior changes. Use retained baseline evidence and focused original-revision reproductions to classify release-relevant failures; do not label all broad failures pre-existing.
- Exercise parity preflight success and failure cases against local fixtures/stub servers. Verify missing services, paused features, stale artifacts and invalid identifiers produce safe actionable failures.
- Finish with `git diff --check`, status and release-manifest reconciliation. No lint script exists.

Record exact commands/results in this plan, along with unavailable checks and ignored build/log outputs. Repair regressions caused by this change. Unresolved release-relevant failures block production rollout; unrelated failures must be explicitly reported.

## 7. Prepare the concrete production release
Owner: primary. Depends on task 6; requires live read-only access. Acceptance: AC6.

- Reconcile the verified local source manifest with the intended deployable revision. If the release requires a commit/push or unavailable access, prepare the exact reviewed files, branch/target and commands before requesting the missing authority/access.
- Confirm the existing service IDs and deployment mechanism from task 1, required runtime configuration, dependency readiness and frontend/backend release compatibility.
- Inspect pending assistant/reminder work read-only and report aggregate volume and effects without personal data. Do not send a test notification or replay a backlog.
- Record the last working release and configuration privately for rollback; preserve existing secrets. Determine safe deployment order and compatible frontend/backend overlap from actual contracts.
- Reconcile old explicit false settings with the approved enabled feature set. Operational pauses must not silently survive as a claimed complete rollout.
- Present concrete remaining blockers, if any. The user has requested production delivery, so do not reopen authority already established for an identified action/target; obtain only genuinely missing action-specific authority.

## 8. Deploy and verify the existing production application
Owner: primary. Depends on task 7 and confirmed authority/access. Acceptance: AC6.

- Deploy the complete verified release to the identified existing services using the established process. Do not create replacement services or alter infrastructure scope.
- Verify safe release IDs and full feature readiness on the served frontend/backend, including the assistant dependency. Confirm the complete manifest's intended sources were included.
- Perform authorized read-only smoke checks for Material Configuration, dashboard/charts, vendor acknowledgment, purchase orders, payments, inspections, deadlines and assistant availability. Verify role-specific access with existing authorized test identities; do not invent customer interactions or mutate production for testing.
- Verify reminders/delivery readiness and scheduler health without synthetic mail or unapproved historical processing.
- If deployment/readiness fails, restore the recorded application/configuration revision under established rollout authority and verify recovery. Never delete saved records as rollback.
- Final handoff: deployed service/revision evidence, features verified, exact local checks, unresolved failures, rollback record location, and any incomplete live verification. If access or authority prevents deployment, explicitly say production remains unchanged and identify the concrete remaining action.

## Execution record
- Task 1 complete locally: initial dirty set was the approved spec/plan only. Read-only runtime/deployment audits completed; Render connection requested but not yet confirmed. Actual production service configuration remains unverified.
- Tasks 2–4 implemented: shared feature defaults, runtime wiring, launcher consistency, read-only readiness command, release/source/artifact identities, build hooks, served API-target verification and future-change policy.
- Focused evidence before final verification: 47 launcher tests passed; 177 runtime-focused tests passed, followed by readiness additions; 11 release-tooling tests passed; backend/frontend typechecks passed at their respective checkpoints.
- Task 5 complete: independent review identified and then closed four release-evidence gaps (process identity, artifact equality, expired assistant leases and runtime target/config binding), with regression coverage.
- Local implementation and final bounded verification complete. User owns manual publication/deployment; live production verification is outstanding. No production actions, commits or pushes performed.

### User rollout decision
The user will deploy manually in Render. Tasks 7–8 are now a prepared release handoff and user-executed rollout; do not request connector access or perform deployment. Supply exact commands and post-deployment checks, and report live configuration/revisions/readiness as unverified until the user runs them. This steering does not authorize a commit or push.

### Final verification in progress
- Integrated Node launcher/release tests initially 58 passed; a local HTTP-loopback build compatibility correction added another regression. Final release-tool tests: 12 passed; unchanged launcher tests: 47 passed.
- Integrated backend focused tests: 12 files, 190 passed.
- Focused replica-set behavior: 5 files, 90 passed (execution delivery, key-collection scheduler, assistant/runtime and vendor onboarding).
- Frontend rendered assistant recovery/rules and material configuration: 3 files, 50 passed.
- Backend/frontend typechecks and normal-environment builds passed. `node scripts/release.mjs verify-local` passed with common source release ID `4910e9cab32d7b67cfba97d6a6215b8808560579bc53f238b6eb8b02c5cc8323`. Full backend suite is still running.
- Targeted local environment audit found only explicit true assistant flags; no local false standard-feature overrides were observed. No environment file changed.

- Initial frontend release finalization rejected the existing local HTTP-loopback API. Corrected the validator to allow local loopback artifacts while preserving the production HTTPS/target check; independent review confirmed no production-gate weakening. Both components were rebuilt afterward.
- Frontend verification build retains the local API target. User must build on Render with the intended public HTTPS API or verified same-origin proxy; this local artifact is not falsely certified for production.
- Existing rules-runtime Python imports passed. Its environment does not have pytest, so Python test suites were not run; no dependencies installed.
- Frontend build reports existing large bundle chunks. No dependencies or lockfiles changed.

### Final simplification requested by user
- Removed the new feature-policy `.mjs` and declaration files. Existing `env.ts` now holds enabled defaults; both launchers pass environment configuration unchanged. Readiness still reports effective settings and detects deployment drift.
- The obsolete full backend run was stopped after approximately 13 minutes when this steering arrived (exit 130, no final summary). Its results cannot certify the final source. Existing broad-suite failures remain unresolved; no new failing file had been identified before stopping.
- Final validation will use focused affected suites, both typechecks/builds and release reconciliation. Do not repeat the superseded 15-minute broad run without a new failure requiring it.

## Final simplified implementation verification
- Removed `backend/src/config/feature-policy.mjs` and its declaration; no runtime/build imports or copy hooks remain. Defaults reside in existing `backend/src/config/env.ts`; normal local/production startup uses the same enabled defaults.
- `node --test scripts/release.test.mjs scripts/local-chat.test.mjs scripts/local-chat-topology.test.mjs scripts/render-start.test.mjs`: 58 passed.
- Backend affected focused suite: 8 files, 92 passed (server, development env, assistant app, production readiness, runtime identity, release metadata/health and health).
- Backend and frontend `npm run typecheck` and normal-environment `npm run build`: passed.
- `node scripts/release.mjs verify-local`: passed. Final common source release ID: `a8e315e9a28dd79119afebde79358808b9ec46a7201ada024c695724c364ee06`. Earlier IDs above are superseded by this simplified source.
- `git diff --check`: passed. Final status contains only intended source/config/test/document changes. No dependency or lockfile changes.
- Prior 90 replica-set and 50 rendered frontend tests passed before the final policy-layer removal; business/transaction/UI code was unchanged by that removal, so those suites were not repeated.
- The broad backend suite was interrupted on user steering after ~13 minutes, without a final summary. Earlier repository failures remain unclassified in full; do not claim a green full suite.
- Existing Python rules runtime imports passed; pytest unavailable. No full frontend suite, model tests, live smoke checks or production readiness probe performed.
- Ignored outputs retained for verification: `.release/`, `backend/dist/`, `frontend/dist/`. Logs under `/tmp/lisno-parity-*`; the interrupted full log is `/tmp/lisno-parity-final-backend-full.log`.
- Manual rollout instructions are in `docs/production-release.md`. Frontend local verification artifact uses its existing local API target; Render must rebuild with the intended public API target. Existing explicit false operational overrides must be reconciled by the operator, and dependency readiness must be verified.
- Source remains local and uncommitted/unpushed. Production is unchanged by this session.
