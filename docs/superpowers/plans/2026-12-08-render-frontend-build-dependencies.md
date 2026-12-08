# Render frontend dependency build fix — task plan

Date: 2026-12-08
Status: Approved; implemented and locally verified in Mode A. Remote build pending.

Approved specification: [Render frontend dependency resolution](../specs/2026-12-08-render-frontend-build-dependencies-design.md).

## Scope and ownership
One implementation owner changes only the lisno-frontend build command in render.yaml and adds a concise comment explaining the shared-contract dependency and equivalent manual dashboard command. Preserve all unrelated changes, package manifests, lockfiles, backend and OCR service settings. Capture initial git status and target diff before editing.

## Ordered tasks
1. Confirm frontend service rootDir frontend, staticPublishPath dist and existing build command. Inspect backend dependency declarations and the shared type-import chain (acceptance criteria 1–2).
2. Change the frontend build command to `npm ci --prefix ../backend --include=dev && npm ci --include=dev && npm run build`. Document that manually configured Render services need the same command. No remote service modification or deployment (criteria 1, 4).
3. Verify resolution of zod, express and @types/express from the backend directory. Run `cd frontend && npm run typecheck` and `cd frontend && npm run build`. Check the diff contains no backend-service, package or application changes; run `git diff --check` and `git status --short` (criteria 2–4).
4. Report local verification, any build warnings, and the remaining remote verification: a Render build using the updated command. Do not claim a successful remote deployment from local checks.

## Execution and verification boundaries
This is one bounded configuration edit, so implementation tasks are sequential. In Mode A, an independent read-only reviewer may verify service isolation after the writer finishes; do not split ownership of render.yaml. In Mode B, perform review inline. No new tests that merely mirror the command. Existing local dependencies may be used for typecheck/build; explicitly distinguish these checks from a clean remote installation. Do not reinstall local dependency trees unnecessarily or change running services.

No dependencies added, lockfile changes, migrations, live data mutations, commits, pushes or deployments.

## Results
- Updated only frontend build command and explanatory comments in render.yaml. Backend/OCR settings, manifests and lockfiles unchanged.
- Backend-context resolution of zod, express and @types/express passed.
- Frontend npm run typecheck and npm run build passed; git diff --check passed. Independent reviewer confirmed scoped changes.
- Existing Vite warning: chunks exceed 500 kB (largest JS 4,283.24 kB). Ignored outputs: frontend/dist/ and TypeScript cache under frontend/node_modules/.
- Checks used existing local dependencies; no npm ci reinstall, remote settings change, commit, push or deployment performed. Clean Render build with updated command remains required.
