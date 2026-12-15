# Complete application releases

Standard enabled defaults live in the existing `backend/src/config/env.ts`; no separate feature-policy file is used. Local and production startup share these defaults. Explicit false overrides pause a feature; the full-release checks report that pause rather than silently certifying parity. Required dependencies remain separate from intended feature availability.

## Prepare the complete local source

Review `git status --short` and reconcile all intended source changes, including new untracked files. The release inventory includes backend, frontend, shared, scripts, assistant-service and OCR source plus root deployment/package configuration. It excludes environment files, credentials/key files, uploads, dependency folders, caches and build output. Review ignored source files separately: Git-ignored application code cannot be included in a Git-based deployment and is intentionally not treated as deployable source. Docs and mobile store artifacts are outside this web/service release fingerprint.

Do not copy local databases or credentials into production. Commit/push only under explicit authority for the intended repository and branch. Preserve unrelated work.

## Build and verify

From the repository root:

```sh
node scripts/release.mjs parity-check
npm --prefix backend run typecheck
npm --prefix frontend run typecheck
npm --prefix backend run build
npm --prefix frontend run build
node scripts/release.mjs verify-local
```

Each normal build records the source inventory before compilation, removes the component's previous build output, then refuses to certify the result if source changed during compilation. `.release/manifest.json` records source paths and hashes privately; backend/frontend `dist/release.json` contain only build identity. The frontend additionally records its public browser API target. Vite environment changes can change artifact hashes without changing source identity; post-deployment checks verify the actual public API target too.

Local builds may use an HTTP loopback API address. A production build must use the intended HTTPS API or same-origin path; deployed preflight rejects a local API target. Both components must have the same source release ID. Edits after a build, altered build files and missing components fail `verify-local`. Rebuild both components when the reviewed source changes. Run the focused tests appropriate to the changes, and classify release-relevant broader failures before deployment. Checks do not override unresolved regressions.

Build-time checks require source control metadata but no production credentials. The build machine must receive the complete monorepo source, including intended supporting-service inputs; a reduced checkout cannot attest the same release.

## Verify the existing deployment configuration

Inspect the actual Render services and connected branch before making changes. The root `render.yaml` is an alternate topology; it is not proof of the existing service configuration. The documented Node/Python supervisor uses repository-root build and start commands in `assistant-service/deployment/RENDER_FREE_RULES.md`. Preserve the current service IDs, URLs, region, plan, storage and OCR topology.

Record the last working application revision and relevant configuration privately for rollback. Check build filters cover backend/shared/assistant/scripts and frontend/shared changes. Deploy the complete intended source revision; local changes are not automatically sent to Render.

For the existing native Node/Python service described by the deployment guide, use these settings together after confirming that service topology. Keep the existing service, plan, region, database and storage:

| Service | Root directory | Build command | Start / publish |
| --- | --- | --- | --- |
| Backend with rules assistant | Empty (repository root) | `bash scripts/render-build.sh` | `node scripts/render-start.mjs` |
| Static frontend | Empty (repository root) | `npm ci --prefix backend --include=dev && npm ci --prefix frontend --include=dev && npm --prefix frontend run build` | Publish `frontend/dist` |

Backend health path stays `/api/v1/health`. Keep the frontend SPA rewrite to `/index.html`. The full repository root is needed for the release inventory and shared source; do not copy these native settings onto a Docker service without reconciling its packaging.

Keep the existing mail/database/authentication secrets. For the rules assistant, retain or configure `ASSISTANT_MODE=rules`, `ASSISTANT_RULES_PORT=8080`, `ASSISTANT_SERVICE_URL=http://127.0.0.1:8080`, and a server-only `ASSISTANT_SERVICE_TOKEN` managed as a secret. The frontend `VITE_API_URL` must be the public API URL including `/api/v1` (or the verified same-origin proxy path). Changing it requires rebuilding the frontend.

Standard feature switches can be omitted because defaults are enabled. Review existing explicit false values for `ASK_LISNO_ENABLED`, `PROJECT_CHAT_AI_ENABLED`, `EXECUTION_REMINDERS_ENABLED`, `KEY_COLLECTION_REMINDERS_ENABLED`, `CHAT_ATTACHMENTS_ENABLED` and `VENDOR_ACCESS_DELIVERY_ENABLED`; intentional pauses remain respected and full-release readiness will report them. Review the pending effects described below before activating schedulers. No material isolation flag is required.

## Runtime readiness and pending effects

In the actual service environment, with credentials supplied securely by the host:

```sh
node backend/dist/operations/production-readiness.js
```

Use `node dist/operations/production-readiness.js` if the working directory is `backend`. This administrative command does not load arbitrary `.env` files or initialize the application. It performs read-only database and private assistant probes, reports feature intent, configured mail availability and aggregate pending candidates, and returns nonzero if the full feature set is not ready. It does not send email or start schedulers. Mail configuration is not proof of external delivery success.

Inspect pending counts before activation using the prepared code in the target runtime environment. Execution scheduling retains its existing bounded historical catch-up; counts are candidates, not a guaranteed delivery forecast. Preserve deduplication, human-reply suppression and explicit dispatch authorization. Do not replay old invitations or use real customer communications as a smoke test.

For post-deployment evidence, save the safe JSON output to a private temporary report file. Run it against the newly deployed build with its actual runtime environment, not an unrelated local database. Reports expire after 15 minutes. The report must include Render-provided service identity and public origin; its opaque configuration fingerprint must match the running backend, so a different local environment or launcher-stripped dependency cannot certify production. No private configuration values are returned.

## Confirm what production serves

After deployment, with a current runtime report copied securely to the verification machine:

```sh
node scripts/release.mjs preflight \
  --frontend-url https://your-frontend.example \
  --backend-url https://your-api.example \
  --service-id srv-yourverifiedserviceid \
  --readiness-report /private/tmp/lisno-runtime-readiness.json
```

Pass the verified existing Render API service ID and HTTPS origins without paths, credentials or query strings. Runtime reports must carry matching Render-provided service identity and public origin; a report from an unrelated local process cannot certify the target. Build locally with the intended public Vite API setting so the reviewed artifact hashes match production, not merely the source ID. Use the same origin for both only when it is also the backend service’s reported public origin. An additional proxy or custom-domain mapping must be reconciled with that service identity; the check does not silently trust an unverified alias. The command compares the reviewed local manifest, served frontend `/release.json`, backend `/api/v1/health`, the frontend's built API target and recent runtime report. It rejects redirects, missing services, mismatched releases and paused standard features. Public health remains lightweight; it is not full feature readiness. Do not publish the runtime report.

Perform authorized read-only role-based checks for the affected workflows. Never claim a complete rollout solely from a green build or a healthy Node process.

## Rollback

Restore the prior application/configuration revision on the same services and verify recovery. Explicit operational pause controls can contain delivery problems while recovering. Do not delete saved records, seed, migrate data or revert customer actions as part of an application rollback.

Ignored output locations are `.release/`, `backend/dist/` and `frontend/dist/`. Keep temporary readiness reports and logs private and remove them when no longer needed.
