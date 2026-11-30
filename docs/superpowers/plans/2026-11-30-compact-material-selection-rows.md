# Compact material selection rows: task plan

Date: 2026-11-30
Status: Specification and task plan approved; user selected Mode A. Implementation, integrity review and scoped final verification complete.

Source: [Approved specification](../specs/2026-11-30-compact-material-selection-rows-design.md).

## Scope

Frontend layout only. No backend, API, dependency, or unrelated feature changes. Preserve existing material bindings, upload/retry safeguards, permissions, and approval history. Add no extra UI content.

## Tasks and ownership

1. **Capture baseline — primary.** Record dirty paths and current affected files before editing; preserve earlier work.
2. **Compact rows — row owner.** Update `MaterialSelectionDetail.tsx`, `MaterialSelectionImage.tsx`, `ConfiguredMaterialChoices.tsx` and `material-selections.css`. Show two inline upload buttons with adjacent clickable thumbnails; Client gets radios and approval. Remove repeated summaries and large placeholders. Keep secondary actions/history collapsed and preserve existing guards. Covers acceptance criteria 1–3 and responsive behavior in 5.
3. **Panel/dropdown — panel owner.** Update `ProjectMaterialSelectionsPanel.tsx`: show rows directly and place Add Main Line dropdown top-right. Filter existing selection IDs, add on selection, preserve single-flight/retry and query refresh behavior. Maintain hash navigation and focus after adding. Covers criterion 4.
4. **Integrate and verify — primary.** Update affected workflow tests after both UI slices settle. Check desktop/mobile layout, thumbnail popup/keyboard/focus, single Client choice, read-only approval, duplicate exclusion and upload/add retries. Review the final diff and preserve all unrelated changes. Covers criteria 1–5.

In Mode A, tasks 2 and 3 may run in parallel on their separate files. Row owner owns all scoped CSS; primary owns shared tests and integration. Agree row composition before writers start. Use proportional read-only integrity review, then final verification after writers finish. In Mode B, perform tasks sequentially inline. Keep one parent task in progress.

## Verification

```sh
cd frontend
npm test -- src/features/workflow/ProjectMaterialSelectionsPanel.test.tsx src/features/workflow/materialSelectionsApi.test.ts src/features/workflow/ProjectDesignRequirementsPanel.test.tsx src/features/workflow/ProjectWorkflowPanel.test.tsx --maxWorkers=2
npm run typecheck
npm run build
cd ..
git diff --check
git status --short
```

Use the existing real-component browser harness with synthetic data for desktop and narrow-mobile checks. Keep temporary screenshots/logs outside source and stop only task-owned previews. No backend restart or live data changes. Report exact checks and any remaining limitations; no lint claim because the repository has no lint script.

Baseline: `/tmp/lisno-compact-selection-baseline/`. Row owner owns Detail/Image/Choices/CSS; panel owner owns only Panel; primary owns tests, integration and browser QA.


## Execution record

- Rows and panel implemented in the assigned frontend files; no backend/API/dependency changes.
- Existing image loading, source/version checks, retry identities, approval guards and history were preserved.
- Integrity review found one missing-value display regression in collapsed Details; restored `Not set` for null pack size/MOQ and added a rendered assertion. Re-review found no remaining confirmed defects.
- Focused four-suite run: 82 passed after integration and again in final verification.
- Browser checks used real components with synthetic APIs on task-owned port4192: compact desktop rows, direct file chooser upload, adjacent thumbnails, popup Escape/focus return, Add Main Line exclusion and focus, Client single radio choice/approval/read-only result, desktop1440/mobile390/narrow320 overflow checks.
- Axe WCAG2A/2AA/2.1AA found zero violations in desktop Designer, mobile Designer and mobile Client checks. Screenshots visually reviewed. Live project data was not used.
- Temporary evidence will be retained at `/tmp/lisno-compact-selection-qa/`; task preview artifacts are removed from repository source during handoff.


## Final result

- Exact focused command above: **82 tests passed across four suites**.
- `npm run typecheck`: passed. `npm run build`: passed with the existing >500kB chunk warning.
- `git diff --check`: passed. Baseline comparison confirms only the six scoped frontend files changed, plus the approved spec/plan documents.
- Browser preview and task browser closed; evidence moved to `/tmp/lisno-compact-selection-qa/`. No preview files remain in repository source.
- Full repository suites and live-user-data verification were not run; backend tests were unnecessary for this frontend-only change. No lint script exists.
- No backend restart, dependencies, migrations, live data changes, commit, or deployment. Refresh the frontend to use the new layout.
