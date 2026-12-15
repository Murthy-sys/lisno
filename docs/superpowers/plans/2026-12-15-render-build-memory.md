# Render build memory task plan

The [approved specification](../specs/2026-12-15-render-build-memory-design.md) defines AC1 through AC3. The initial worktree contained only the untracked specification. Preserve it and recheck the worktree and target diffs before edits.

## 1. Establish the configuration regression check (AC1)

The test owner may write only `scripts/render-build.test.mjs`. Use Node's built-in test runner and read the service blocks by name. Check that each Node service retains its install sequence and applies the 4096 MiB limit only to `npm run build`, preserving existing unrelated options. Reject a service-wide heap setting. Check API startup and frontend output. Run `node --test scripts/render-build.test.mjs` against the original Blueprint and confirm failure specifically for the missing build limits.

## 2. Update the two build commands (AC1)

After the failing check, the configuration owner edits only the two Node `buildCommand` values in `render.yaml`. Keep API `npm ci` and both frontend installs in order with their existing flags. Prefix the final command with `NODE_OPTIONS="${NODE_OPTIONS:-} --max-old-space-size=4096"` and retain the shell's `&&` failure handling. Leave all package scripts intact.

Rerun the focused test. Inspect `git diff -- render.yaml` for exactly two changed commands and unchanged OCR, startup, environment and publish settings. Check the assignment with unset options and a harmless existing option in a POSIX shell if available.

## 3. Verify production artifacts (AC2)

After step 2, the verification owner runs the following sequentially to avoid competing for memory. Use local installed dependencies and a fresh process per build with the same heap setting. Restore the original environment afterward.

1. In `backend`, run `npm run build` then `node scripts/verify-estimate-pdf-build.mjs`. Require successful compilation, asset copying and PDF verification.
2. In `frontend`, run `npm run build` and verify `dist/index.html` and its bundled assets. Confirm both package scripts still require successful TypeScript compilation before subsequent stages and propagate failures.

Record exit codes, warnings and generated paths. If a build fails, identify its failing stage before proposing further changes. Keep generated outputs out of version control.

## 4. Reconcile and report (AC1–AC3)

The primary agent reviews the integrated changes, runs `git diff --check` and `git status --short`, and reports local evidence and any unchecked steps. No push, deployment or dashboard change is included. Hosted resolution requires later authorized logs for both services showing the intended revision, effective commands and successful builds. If recovery is needed, restore the two prior build commands only.

## Parallel work

In parallel mode, read-only review of install commands and package scripts can overlap test preparation. Keep the baseline test ahead of configuration edits and the final builds sequential. In inline mode the primary agent owns every step.
