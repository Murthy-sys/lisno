# Render frontend build dependency resolution

Date: 2026-12-08
Status: Approved; implemented and locally verified in Mode A. Remote build pending.

## Goal
Fix the reported Render frontend build failure without changing application behavior.

## Current behavior and evidence
The frontend Render service uses rootDir frontend and buildCommand npm ci && npm run build. Frontend lifecycle consumers import shared/procurement/materialVerification.ts and projectLifecycle.ts, which re-export backend contracts. These contracts transitively reference backend domain files, including material-verification.ts and procurement-lifecycle.ts. Those files require backend-installed zod and Express types. Frontend-only installation does not supply dependencies at the backend module resolution location. Missing module diagnostics cause downstream implicit-any errors. Backend npm run build passed locally on 2026-12-08, where backend dependencies are installed.

## Scope and requirements
- Update only the frontend Render build command to install backend dependencies, including development type declarations, before installing and building the frontend.
- Keep rootDir frontend and publish directory dist.
- Proposed command: npm ci --prefix ../backend --include=dev && npm ci --include=dev && npm run build.
- Preserve existing package versions and lockfiles; do not suppress TypeScript diagnostics.
- Do not change backend service settings, application code, APIs or workflows.
- Document the equivalent dashboard command for services managed manually.

## Constraints, assumptions and risks
Render must have the sibling backend source and lockfile available, consistent with the reported ../backend/src diagnostics. Installing backend packages increases frontend build time but preserves existing canonical contracts. Local builds have both dependency trees and do not alone prove remote settings are corrected. No remote deployment or service-setting mutation is authorized by this specification.

## Acceptance criteria
1. Frontend deployment configuration installs both dependency trees before TypeScript runs.
2. Dependency resolution from backend source finds zod, express and Express declarations.
3. Frontend typecheck/build pass; existing unrelated warnings are reported.
4. Backend root/start settings and application behavior remain unchanged.

## Verification
Inspect package declarations/lockfiles and the changed deployment command. Check module resolution from backend and run frontend typecheck/build. Run git diff --check. A fresh Render build must subsequently confirm the deployed service uses the updated command.

## Open decisions
None. No data, API or UI changes.
