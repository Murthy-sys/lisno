# PM detail estimate and Super Admin rollback

[Approved specification](../specs/2026-12-12-pm-only-execution-estimate-design.md). Approved. Mode A selected.

## 1. Establish the baseline and PM contract

Primary owns integration. Capture current dirty paths and affected diffs. Reconstruct the two WorkflowTimelinesPage files from the pre-save diff in /tmp/lisno-initial-timelines.diff against its matching base. Compare with the current files to isolate the recent change and preserve later unrelated edits. Trace PM detail versus portfolio callers. Freeze optional detail-only preview fields for recorded start, estimated finish, timezone, calculation source and unavailable reason. Keep original deadline fields and scheduling permissions independent.

## 2. Restore Super Admin

Frontend rollback owner, after step 1. Reverse only the initial-save button, submission guard changes, PM query invalidation and associated tests in WorkflowTimelinesPage.tsx and WorkflowTimelinesPage.test.tsx. Preserve the earlier calendar and explanation. Compare restored files with the reconstructed baseline and run the Configuration suite. Confirm unchanged values cannot be submitted and edits retain the original save behavior. No organization settings are written.

## 3. Calculate the PM detail preview

Backend owner, after step 1. Extend the detail read path in project-execution-timing-read.ts and project-manager/workspace.ts. Primary owns shared types and OpenAPI. Reuse approved immutable lines, Designer selection, Execution bases and the applicable 30% maximum. Use built-in defaults only for an absent configuration record. Preserve tentative results and explain invalid or missing inputs. Prefer valid recorded timing and preserve completed records.

Use verified actual start and existing execution calendar rules for the estimated finish. Retain duration if the date cannot be calculated. Keep preview data out of portfolio, workflow history, recovery, stage allocation, operational deadlines, risk and purchasing. Test missing settings, saved overrides, malformed inputs, unequal projects, missing start, timezone and calendar boundaries, no writes and unchanged original timing.

## 4. Render Project Manager details

PM frontend owner, after step 1. Wire ProjectManagerWorkspace and its deadline display to the detail-only preview. Show working days, recorded start, estimated finish, calculation breakdown and default or saved source above all four stages. Distinguish historical review from current estimates. Preserve standalone execution and other screens. Test navigation, refresh, project switching, unavailable reasons and saved baseline precedence.

## 5. Integrate and verify

Primary after steps 2–4. Review the scoped diff and confirm no unrelated Super Admin changes. Run focused Configuration, PM detail, timing, replica and contract tests, both workspaces’ typechecks and builds, git diff --check and status inspection. Check desktop and mobile layouts, keyboard disclosure and the screenshot scenario with no saved settings. Report the test data source, any unverified live inputs and remaining failures. No live save, backfill, commit or deployment.

Steps 2–4 can run in parallel after step 1 with exclusive file ownership. In Mode A use independent implementation agents, then integrity review and final verification in sequence. In Mode B perform the same work inline.

## Execution evidence

Captured initial paths and diff under /tmp/pm-only-status and /tmp/pm-only-before.diff. The Configuration source and test match the earlier file hashes 7d935dbd and 634786fe. Ten restored tests passed. No organization settings changed.

The optional executionPreview is returned by the overview only. Its local dates and estimate are separate from workflow authority. Configuration revision zero identifies built-in defaults. The browser used synthetic pm-garden inputs at 1440 and 390 pixels, with keyboard disclosure, no document overflow, zero console errors and no axe violations. Screenshots are in /tmp/pm-only-1440.png and /tmp/pm-only-390.png. These are synthetic examples. The live inputs of Lisno000013 were not inspected.
