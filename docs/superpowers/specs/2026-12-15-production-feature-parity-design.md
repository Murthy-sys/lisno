# Production feature parity and release verification

## Goal
Ship the entire current local Lisno application to the existing production deployment, including all intended local application changes, not only the last week or selected features. Production must run the same reviewed application release and standard feature set as local. Make required services and deployed revisions verifiable on every release.

## Current behavior and evidence
- Worktree is clean. HEAD is `46b5a12c` (material parity fix); the reviewed December 8–15 changes are in repository history, but their live deployment is unknown.
- Material Configuration now defaults enabled in both environments. The previous isolation environment switch is retired.
- `backend/src/config/env.ts` defaults Ask Lisno, project-chat assistance, execution reminders and key-collection reminders to false. Chat attachments default true; vendor access delivery follows configured mail readiness unless explicitly paused.
- `scripts/local-chat.mjs` forces both assistant surfaces true. This masks missing production activation/configuration.
- `scripts/render-start.mjs` disables assistant surfaces when its rules-process configuration is invalid.
- `render.yaml` describes a Node-only API with a separate OCR worker, while `assistant-service/deployment/RENDER_FREE_RULES.md` describes the existing `lisno` service running Node plus Python via repository-root build/start scripts and explicitly says not to apply that blueprint. The configurations cannot safely be treated as interchangeable.
- Recent dashboard, chart, deadline, vendor, purchase-order, payment and inspection changes showed no added environment visibility gate in the prior source audit. Permissions, workflow state and data remain valid visibility conditions.
- No repository `.github` workflow directory exists. Current live service IDs, connected branch, build filters, revisions and feature readiness have not been inspected.
- Render plugin discovery found an available but uninstalled connector. No live Render access is established by this session.
- Previous verification: focused material checks and builds passed; full backend suite had 326 failures, only some investigated against baseline. Production release cannot be described as fully verified from that result.

## Recommended approach
Use the existing backend configuration and startup code with the same enabled defaults in local and production, without a separate feature-policy module, plus a release preflight that verifies required dependencies and deployed revisions. Reconcile the actual existing Render service with one documented release configuration after read-only service discovery. Avoid creating replacement services or applying the unrelated blueprint blindly.

Simply setting more production variables would leave local-only overrides and configuration drift undetected. Removing every switch would also remove useful operational pauses and development security boundaries. Standard features should be on by default; explicit operational pauses remain visible and cause a full-feature release preflight to report a mismatch.

## Scope and requirements
0. Capture the complete intended local release at implementation time: frontend, backend, shared contracts/assets, and required supporting-service code. Reconcile tracked changes and intended untracked source files into a reviewable release manifest; exclude secrets, local databases, caches, test outputs and unrelated work. Do not limit the release to the material fix or December 8–15 commits. Verify that production serves this exact release, with no intended source changes left only on the local machine. Preserve the existing source-control approval boundary.
1. Enable the standard product set consistently: Material Configuration, Ask Lisno, project-chat assistance, chat attachments, execution reminders and key-collection reminders. Vendor invitation/work delivery remains enabled when the established mail provider is ready. Remove local-only overrides that mask a different standard policy.
2. Maintain explicit operational pause controls for outbound delivery and assistant service outages. Existing false values must be detected by release checks and reconciled with the requested enabled production state, not silently ignored. No manual flag is needed for each ordinary new feature.
3. Assistant capabilities must remain truthful: built-in replies may work without the Python service, but project-answer readiness requires the existing rules service. Missing required dependencies fail the release preflight with safe diagnostics; do not claim readiness or expose unusable controls as working.
4. Reuse the existing Node/Python supervisor and service health mechanisms. Preserve service URLs, storage, database, region, plan and OCR topology. No paid service creation, model downloads, cloud-AI substitution or infrastructure migration.
5. Use regression checks comparing local and production configuration resolution. Do not introduce a separate feature-policy module. Any intentional environment exception must be named, justified and tested. Add a repository operating rule requiring equivalent local/production behavior and updated release checks when capabilities change.
6. Add a secret-safe release verification command and run it in the documented release/build process. Check feature expectations, dependency readiness and frontend/backend revision compatibility. Keep deployment-time environment validation distinct from build-time checks because build environments may not have runtime secrets.
7. Provide a safe build/release identifier for frontend and backend and an authenticated readiness view or command using existing authorization boundaries. Publish no environment values, credentials, internal URLs or tenant data. Keep public liveness lightweight and separate from full feature readiness.
8. Production rollout must verify the intended release actually serves the existing frontend and backend. Include role-appropriate smoke checks for the recent dashboard, vendor acknowledgment, purchase-order, payment, inspection, deadline and material changes. A successful build alone is insufficient.

## Side effects and invariants
- Enabling project-chat automation and reminder schedulers changes live behavior, not just visibility. Before rollout, inspect pending work read-only and report expected volume; preserve current deduplication, suppression, leases and retry rules. Do not replay historical invitations or manufacture a notification backlog.
- Test notification behavior with fake mailers and synthetic local data. Do not send a real test email, create a production record or apply a workbook merely to verify deployment.
- Keep demo identities/secrets and destructive seed tools local-only. Preserve API documentation protections, backend RBAC, recipient restrictions, tenant/workspace boundaries, immutable approvals, historical finance, upload controls and production HTTPS requirements.
- Local and production datasets are separate. Feature parity does not mean copying local records or secrets to production.
- No schema migration, seed, backfill, unrelated bug-fix campaign or mobile-store release is included.

## Data, API and UX impacts
No planned schema changes. Additive release/readiness metadata must use explicit safe fields and appropriate operation authorization. Existing role-aware UI continues to use real backend capabilities. Dependency failures should be reported as actionable unavailable states, not silently hidden or replaced with fabricated results.

## Acceptance criteria
- AC1: Table-driven tests prove the same standard feature policy across development/production and supported local/remote deployment layouts. Explicit pause states are visible and fail a full-feature readiness expectation.
- AC2: Local startup, direct app construction and production startup consistently apply the policy; missing assistant/mail dependencies are correctly distinguished from a disabled product feature.
- AC3: The selected production release configuration builds and starts all required processes without changing existing infrastructure. Readiness failures prevent a false successful feature rollout while ordinary API liveness remains meaningful.
- AC4: Release checks detect mismatched frontend/backend revisions, missing dependencies and unintended disabled capabilities. An introduced local-only flag regression is caught by automated tests.
- AC5: Focused assistant, reminder, delivery, authorization and rendered interaction tests pass. Transactional changes, if any become necessary, require replica-set coverage. Both affected builds/typechecks pass; broad failures are classified for release relevance rather than assumed harmless.
- AC6: Approved production rollout confirms that the complete reviewed local release is deployed across the actual existing services. Compare source/build identifiers against the release manifest, verify feature readiness, and collect read-only smoke evidence for the recent changes without unauthorized data writes or test communications.
- AC7: Durable release guidance and repository instructions require parity checks for future features. No guarantee is made that tests eliminate every possible deployment failure; the checks must detect the specific drift mechanisms identified here.

## Open deployment inputs and authority
The user has requested production delivery. Implementation still follows the repository specification, task-plan and execution-mode gates. The earlier Mode A applied to the completed material task; this broader task requires its own execution choice.

Before live execution, identify the exact existing services, deployment method, intended commit, dependency readiness, pending scheduler effects and last healthy rollback revision. The user will perform this discovery and deployment manually in Render; no connector access is required for the local implementation handoff. Never request secrets in chat. Do not infer authorization to commit/push from a production rollout request. Resolve any genuinely missing target/action authority only after the release is concrete and reviewable.

## Rollout and rollback
Prepare code and automated checks first. Inspect current production configuration read-only, preserve a private rollback record, validate the intended release locally, then deploy only the identified existing target within confirmed authority. Verify backend/assistant readiness and frontend revision compatibility after deployment. If readiness fails, restore the prior application/configuration revision without deleting records. Explicit scheduler pause controls remain available for recovery. No production action is performed at the specification stage.

## Latest user clarification
The user explicitly requested removing the new feature-policy files and keeping local and production in sync through existing configuration/startup code. This is an implementation simplification with unchanged enabled defaults, dependency/security protections and release checks. The user will perform Render deployment manually.
