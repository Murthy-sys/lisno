# Render build memory

## Goal and evidence

Keep both Node builds within Render's build resources while preserving the full production checks. The supplied log shows V8 aborting near 2,025 MB after garbage collection. The excerpt omits the service and preceding command, so the exact failing process remains unknown.

At be4f2edb, render.yaml runs npm run build after installation in each Node workspace. Local Node v24.19.0 TypeScript checks with --noEmit --extendedDiagnostics passed and reported the following memory use.

| Service | Build stages | Local check | Memory reported |
| --- | --- | --- | --- |
| lisno-api | tsc, asset copy | backend tsconfig, 3584 MiB old space | 2,276,337 KiB |
| lisno-frontend | tsc -b, Vite | tsconfig.app.json, 4096 MiB old space | 3,342,170 KiB |

Both readings exceed 2 GiB. They support compiler memory pressure as a likely cause. They do not measure peak process memory or verify production builds. [Render documents 8 GB RAM for the default build pipeline](https://render.com/docs/build-pipeline).

## Scope and requirements

Set NODE_OPTIONS=--max-old-space-size=4096 for npm run build only in both render.yaml build commands. Preserve unrelated Node options where configured, installation order, dev dependency flags, strict checking, output paths, asset copying, bundling and failure propagation. Keep npm scripts portable and unchanged. A service-wide variable would also affect the running API. A pipeline upgrade adds cost without evidence that the builder exhausted its RAM.

No changes to runtime settings, OCR, application behavior, permissions, data, APIs, UI, dependencies or service plans. No migration or deployment.

## Assumptions, risks and recovery

Assume Render uses the checked-in Blueprint commands. Dashboard overrides or a failure during installation would require checking the actual command in the log. Old space limits apply per process and exclude native allocations. If memory pressure persists, identify the failing stage and measure total memory before increasing limits further. Roll back by restoring the prior two build commands.

## Acceptance criteria

1. A configuration check verifies the build-only heap limit on both services and preserves the existing install and start commands and OCR configuration.
2. Both production builds pass locally with the proposed limit, including backend asset verification and frontend bundling. Type errors still fail the build.
3. Report local results separately from hosted verification. A later authorized Render build must finish both affected pipelines without heap exhaustion before declaring the hosted issue resolved.

## Open decisions

No product decision is pending. The failed service, deployed revision and effective Render commands remain unconfirmed.
