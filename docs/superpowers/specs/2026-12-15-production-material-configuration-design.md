# Production Material Configuration parity

## Goal
Make Material Configuration a standard application feature in local and production environments, so the workbook toolbar and structured material features are available after deployment without a separate environment enablement flag.

## Current behavior and evidence
- Initial worktree is clean.
- `backend/src/server.ts:234` enables the material engine automatically only for development with loopback MongoDB; an explicit `MATERIAL_CONFIGURATION_WORKSPACE_ISOLATED=true` enables it in any environment.
- `render.yaml` declares the API service but omits that setting.
- `backend/src/routes/ai-estimator-knowledge-admin.ts:561` returns `materialWorkbookEnabled` only when the engine is enabled and the workbook service exists.
- `frontend/src/features/procurement/ProcurementMaterialConfigurationPage.tsx` hides the entire catalogue workbook panel when that capability is false or absent. This matches the supplied production screenshot, but the live environment and deployed commit have not been inspected.
- Catalogue models such as `AiEstimatorKnowledgeMainLine` do not carry a tenant key. The existing deployment contract requires one workspace per database.
- This engine flag also affects material demand and Procurement basket/enquiry behavior. It is not only a toolbar visibility flag.

## Requested behavior
Material Configuration is a standard application feature in local and production environments. Remove its environment-dependent rollout gate rather than adding a production opt-in. No manual Render variable is required. This supersedes the earlier proposal to configure the isolation flag in Render.

## Scope and non-goals
- Scope: runtime material-engine wiring, obsolete environment setting and active deployment guidance, capability reporting, and affected regression tests.
- Apply the user's parity requirement to Material Configuration and its existing downstream consumers. Do not remove unrelated development-only identity, security, email or external-service safeguards.
- No UI redesign, permission expansion, tenant schema redesign, data migration, or workbook-format change.
- No commit, push, deployment or production data operation is authorized by this specification.

## Requirements and invariants
1. Enable the material engine through normal application composition regardless of NODE_ENV or MongoDB hostname. Direct application construction must not silently default to a different feature set from server startup.
2. Retire MATERIAL_CONFIGURATION_WORKSPACE_ISOLATED as a feature switch. Its absence or a legacy true/false value must not disable normal Material Configuration. Remove its active environment-schema/example dependency and explain that old deployment values are obsolete.
3. Keep capability response shapes compatible and truthful about service availability. The frontend must continue to respect backend operation permissions; do not merely force a toolbar visible while endpoints are disabled.
4. Preserve actor identity, scoped permissions, transactional workbook apply, revision checks, immutable approvals and issued artifacts.
5. Internal service/test injection may remain where needed to verify legacy compatibility, but normal runtime paths must consistently enable the feature.
6. Deploying matching frontend/backend revisions must suffice for feature availability; no separate material-feature activation step.

## Assumptions, constraints and risks
- Existing catalogue architecture is workspace-wide, with no tenant key. Removing an environment switch does not introduce multi-tenant isolation. This change retains the existing one-workspace database architecture; supporting multiple independent workspaces in one database is outside scope.
- Live deployed revisions and environment have not been inspected. Stale builds remain an alternative cause of the supplied screenshot.
- The flag affects material-demand, basket and enquiry branches as well as the toolbar. Review those branches and verify historical issued artifacts remain stable while new operations use current behavior.
- MongoDB transaction support remains required for workbook application.
- Existing deployments intentionally using false will adopt standard feature behavior after updating. Document that compatibility change explicitly.

## Data, API and UX impact
No persistence shape or API shape changes. Normal runtime basket responses advertise workbook availability when its service is present. Authorized users see Download template, Export saved items, Upload workbook and the existing template filter. Backend role restrictions remain authoritative. No saved records or historical amounts are rewritten.

## Acceptance criteria and verification
- AC1: Development and production startup, with local or remote MongoDB addresses, resolve the same enabled material feature behavior.
- AC2: Missing and legacy true/false isolation settings no longer alter feature availability. Normal app composition and server startup agree.
- AC3: Capability and rendered toolbar checks pass; unauthorized roles remain denied and absent-service capabilities remain truthful. Include rendered interaction/accessibility checks for the toolbar.
- AC4: Relevant material demand, basket and enquiry regression checks pass for standard enabled behavior and historical artifact compatibility. Use replica-set integration checks for exercised transactional paths.
- AC5: Active environment examples and deployment guidance no longer require material-feature opt-in. Document the obsolete flag and revision-based rollback.
- AC6: Run focused tests, affected workspace typechecks/builds, and git diff --check; record unavailable checks explicitly. No lint script exists.

## Open decisions
No further product decision is needed for this scope: the user explicitly requires environment parity. Live deployment details remain verification inputs for a separately authorized rollout.

## Rollout and rollback
After a separately authorized deployment of matching revisions, inspect the authenticated basket capability response and toolbar, then verify workbook preview before any separately authorized catalogue write. Roll back to the prior application revision if necessary; the retired flag is no longer a runtime rollback switch. Do not delete saved material records. A repository change alone does not establish that production is fixed.
