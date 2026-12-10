# Vendor execution reference match: task plan

Date: 2026-12-09
Status: Implemented and locally verified in Mode A. Native typecheck has a documented pre-existing unrelated failure. Not deployed.

Source of truth: [Approved specification](../specs/2026-12-09-vendor-execution-reference-match-design.md). The first supplied screenshot is the visual target. Existing vendor-update simplification changes are the preserved baseline, not changes to revert.

## 1. Capture baseline and lock read contracts

Owner: primary. Depends on task-plan approval and execution-mode selection.

- Capture dirty paths, target diffs and copies/hashes of untracked targets before writers. Existing dirty paths include shared execution components and vendor page/list/form/summary files; explicitly inspect their changes before assignment.
- Preserve the status/photo form, authenticated gallery, access-denial cleanup, independent priority deadline display, PM review and previous PM/Procurement/inspection work.
- Confirm vendor summary shape: optional `vendorSummary: { total: number; inProgress: number; acknowledged: number; scheduled: number }` on ExecutionPage. Compute before user filters, after vendor authorization and superseded exclusion. Count `in_progress`, recorded acknowledgedAt and confirmed schedule exactly as approved; milestone counts may overlap.
- Confirm optional sort values `due_asc`, `due_desc`, `work_name_asc`. The web vendor screen explicitly sends `due_asc`; omitted sort preserves existing consumer behavior. Confirmed finish takes precedence over proposed finish; unknown dates last, assignment ID breaks ties.
- Keep existing count fields unchanged. Do not derive totals from the current page or use issued target dates as confirmed dates.
- Record visual tokens and reference proportions for the desktop match. Use scoped CSS and inline SVG without new dependencies. Do not browse for a different design.

Acceptance: spec criteria 1–4 and 6; source semantics and ownership settled before parallel writes.

## 2. Backend summary and globally ordered pagination

Owner: backend slice. Depends on phase 1.

Owned files:

- `backend/src/contracts/vendor-execution.ts`: additive summary/read-query types.
- `backend/src/domain/vendor-execution.ts`: validate optional sort with a bounded enum; retain existing default behavior.
- `backend/src/services/vendor-execution-projection.ts`: summary/ordering helpers if appropriate, avoiding changes to existing count meanings.
- `backend/src/services/vendor-execution.service.ts`: compute vendor summary from authorized projected assignments; sort filtered items before slicing; return summary only for the applicable vendor list.
- `backend/src/openapi/vendor-execution.ts`: document query and response additions on the vendor list.
- `backend/tests/vendor-execution.replica-set.test.ts` and `backend/tests/vendor-execution-integration.replica-set.test.ts`: focused regressions. Add `backend/tests/vendor-execution-reference.test.ts` only if pure helper/query tests are cleaner in a focused file.

Review `backend/src/routes/vendor-execution.ts` and the route-operation inventory for compatibility. Existing GET route/permissions remain unchanged; route edits are needed only if a vendor-specific validation boundary is required. Do not broaden authorization. Shared query consumers such as history/notifications must not accidentally change their ordering or behavior.

This service uses the existing direct Mongoose transactional path. Preserve that architecture and replica-set semantics. No model/index migration, persistence change or new repository abstraction.

Verification:

- Two vendors with unequal assignment sets; no unauthorized totals or rows.
- More than 25 rows, mixed confirmed/proposed/unknown dates, ties and names. Verify sorting before pagination in both directions and stable page boundaries.
- Search/status/attention filtering changes table totals but not full-scope summary.
- Acknowledged/scheduled overlap, zero results, superseded exclusion, missing optional summary for old consumers.
- Omitted sort retains established behavior; invalid sort is rejected. Existing staff list/history behavior remains intact.

Acceptance: spec criteria 2–4 and 6.

## 3. Reproduce the reference page and table

Owner: frontend visual slice. Depends on phase 1 contract; can proceed with exact synthetic response fixtures alongside phase 2.

Owned files:

- `frontend/src/features/vendor/VendorWorkPage.tsx`
- `frontend/src/features/vendor/VendorAssignmentList.tsx`
- `frontend/src/features/vendor/vendorWork.css`
- `frontend/src/features/vendor/VendorWorkPage.test.tsx`
- `frontend/src/features/vendor/VendorAssignmentList.test.tsx`
- Optional new `frontend/src/features/vendor/VendorExecutionSummary.tsx` and focused test for four-card presentation.

Primary owns shared ExecutionWorkspace and API types; visual worker must not edit them. Agree component props before work: summary takes the authoritative summary/loading/error state; list takes items, offset and onOpen; header/refresh integration stays with primary where it uses shared query state. Avoid duplicate headings.

Implement exactly the approved composition:

- Execution & Work Summary header/subtitle/package icon and filled teal Refresh.
- Expanded Work Execution List disclosure with count badge.
- Four reference summary cards, aligned four-control filter row, six-column table.
- Separate numbered and location cells; project ID beneath work identity; no redundant order metadata above the fold.
- Reference status pills, calendar/location/status icons, filled primary actions and outlined View Work. Map Site Settled only to `site_verified`, retaining PM verification subtitle and existing detail semantics.
- Footer Showing X – Y of N; omit redundant disabled pagination for a single page.
- Preserve required priority/reporting/hold warnings and accessible distinct assignment action names.
- Match supplied desktop style, with responsive wrapping/scrolling rather than a different mobile product. Keep payments and notices accessible below.

Acceptance: spec criteria 1, 3–6. Rendered tests cover actual counts/unavailable state, numbering, action identity, status mapping, deadlines and accessible controls.

## 4. Shared query, shell and compatibility integration

Owner: primary. Depends on phase 1, integrates phases 2–3.

Owned files:

- `frontend/src/features/execution/executionApi.ts`: additive types and serialization; verify query keys include sort.
- `frontend/src/features/execution/ExecutionWorkspace.tsx`: vendor-only header/disclosure/filter/summary integration, vendor explicit sort default, filter offset reset, footer and project-chip removal from list.
- `frontend/src/features/execution/ExecutionWorkspace.test.tsx`: query/pagination/count/error and staff regressions.
- `frontend/src/features/execution/executionTestFixtures.ts`: only additive fixture support required by integration.
- `mobile/src/features/execution/executionTypes.ts`: additive optional shape alignment if needed. Review `mobile/src/features/execution/executionApi.ts` for serialization compatibility; no native default-sort or UI change.

Keep staff presentation and default requests unchanged. Preserve notification assignment selection, query invalidation, denied-access clearing, refresh errors, Project status access in detail, photos and completion workflow. Missing new summary data must be explicit, never presented as valid zero counts.

The vendor detail panel and photo/status form are baseline functionality and should not need redesign. Any necessary integration adjustment must stay vendor-scoped and preserve existing tests.

Acceptance: spec criteria 2–6. Verify old native/API consumers tolerate additive response fields and continue omitting sort; no mobile redesign.

## 5. Integration and integrity review

Owner: primary. Depends on all product writers stopping.

- Review incremental diff against captured dirty baseline. Confirm no overwritten untracked work or unrelated formatting/configuration changes.
- Check aggregate authorization, sort-before-pagination, date semantics, tie-breaking, race/stale refresh behavior and no fabricated counts.
- Compare visual output against screen 1; do not accept a merely similar generic layout.
- Check all existing report/upload permissions, stale-version/idempotency rules and staff branches remain unchanged.
- In Mode A, use read-only integrity_reviewer after integration, fix confirmed findings, then verification_runner. In Mode B, perform equivalent checks inline.

Acceptance: all specification criteria. Review and final verification are sequential after writers finish.

## 6. Verification and handoff

Owner: verification slice after integrity review; primary owns visual acceptance.

Focused backend checks (from backend):

```text
npm test -- tests/vendor-execution.replica-set.test.ts tests/vendor-execution-integration.replica-set.test.ts
npm run typecheck
npm run build
```

Include any new focused helper/OpenAPI tests actually added. Run Mongo integration against an isolated replica set, never live records; do not weaken transactions to accommodate the test environment. Re-run relevant route-operation/OpenAPI checks if the documented contract changes.

Focused frontend checks (from frontend):

```text
npm test -- src/features/vendor/VendorAssignmentList.test.tsx src/features/vendor/VendorWorkPage.test.tsx src/features/execution/ExecutionWorkspace.test.tsx src/features/vendor/VendorWorkflowSummary.test.tsx src/features/vendor/VendorProgressForm.test.tsx src/features/vendor/VendorWorkPhotos.test.tsx src/features/vendor/VendorReviewContext.test.tsx src/features/vendor/VendorPaymentChecks.test.tsx src/features/execution/ExecutionLiveProvider.test.tsx
npm run typecheck
npm run build
```

Include new summary tests if added. If native mirrored types change, run native typecheck and relevant execution tests; report any pre-existing unrelated failures separately without hiding them. No repository lint script exists.

Browser/visual acceptance:

- Use Playwright with synthetic data and actual components. Match reference content density and aspect ratio for the desktop comparison; inspect screenshots as images, not only DOM assertions.
- Verify reference header, four cards, section count badge, four aligned filters, six columns, row height, status colors/icons, teal primary actions and outlined secondary actions.
- Check 390, 768 and 1440 px plus a reference-sized desktop viewport. Verify long names, full table access, no unintended page overflow, keyboard controls, accessible names and contrast.
- Exercise sort/filter/pagination/refresh, collapse/expand, zero/error/access-denied states and existing action-to-detail flow. Confirm awaiting-acknowledgement, confirmed/proposed schedule and site-verified display with actual backend semantics.
- No real customer uploads, work submissions or notifications. Close task-created servers/browsers and remove only this task's temporary fixtures/screenshots after review; keep prior artifacts untouched.

Finish with `git diff --check`, `git status --short`, baseline preservation comparison and a durable verification report. Report exact passing checks, unrun checks, warnings, remaining limits and ignored outputs. Do not call partial verification complete.

## Sequence and parallel boundaries

Safest sequence: 1 → (2 + 3 + primary contract integration) → 4 final reconciliation → 5 → 6. Only one parent phase is marked active at a time; owned implementation slices may run concurrently inside that phase.

Mode A can run backend and vendor-only frontend slices independently after phase 1, with primary owning shared query/shell/native integration. Explicitly communicate any proposed contract change before writing it. No agent may edit another owner's file. Mode B uses the same order inline. No agents or implementation before the execution-choice gate.

## Rollout, rollback and decisions

Serve the additive backend read response/query support before enabling the web sort controls in a future separately authorized deployment. If the UI encounters an older response without summary, show unavailable rather than wrong counts. No write migration/index change is planned; no database rollback is required. Rollback restores only this task's changes to the captured baseline, preserving the earlier vendor photo/update implementation.

The specification's count definitions, sort rules and Site Settled presentation mapping were approved with the specification. No remaining business blocker. This plan requires approval, followed by the execution-mode choice required by AGENTS.md; deployment/commits/production actions remain separately unauthorized.

## Approved execution refinement

The user requested compact fonts and spacing during implementation. Preserve the reference composition, colors, controls and workflow, with a 24px page title, 18px section title, 12–14px table/control text and 26px summary values. Do not enlarge fonts/cards on wide screens; tighten vertical gaps and row padding without reducing practical control targets. This is a presentation refinement within the authorized implementation, not a new workflow or contract decision.

## Implementation and verification report

Implementation phases 1–6 are finished locally. The vendor page now follows the approved reference composition with compact typography and spacing. Summary counts are authorized, pre-filter aggregates; sorting occurs before pagination. Optional API/native types preserve compatibility. Existing work-update/photo flows remain intact. Integrity review found an assigned/setup-required status ambiguity, which was corrected and regression-tested; no remaining review blockers were reported.

Verification performed on the integrated result:

- Frontend: `npm test -- src/features/vendor/VendorAssignmentList.test.tsx src/features/vendor/VendorWorkPage.test.tsx src/features/vendor/VendorExecutionSummary.test.tsx src/features/execution/ExecutionWorkspace.test.tsx src/features/vendor/VendorWorkflowSummary.test.tsx src/features/vendor/VendorProgressForm.test.tsx src/features/vendor/VendorWorkPhotos.test.tsx src/features/vendor/VendorReviewContext.test.tsx src/features/vendor/VendorPaymentChecks.test.tsx src/features/execution/ExecutionLiveProvider.test.tsx` passed 105 tests across 10 files. `npm run typecheck` and `npm run build` passed, including the final compact CSS. Vite retains its large-chunk warning.
- Backend: `npm test -- tests/vendor-execution-reference.test.ts` passed 5 tests; `npm test -- tests/vendor-execution.replica-set.test.ts tests/vendor-execution-integration.replica-set.test.ts` passed 33 tests against an isolated temporary replica set. `npm run typecheck` and `npm run build` passed. The existing integration fixture's approved-estimate project ID was corrected to satisfy existing lineage validation.
- Native: `npm test -- --runInBand src/features/execution/executionModel.test.ts src/features/execution/deliveryApi.native.test.ts` passed 11 tests. `npm run typecheck` remains blocked by an unrelated existing missing `awaiting_designer_renders` label at `mobile/src/features/design-plans/DesignSignoffPanel.tsx:62`; that file was not changed.
- Browser QA used actual React components with synthetic API data at 390, 768, 1440 and 2792px. Verified filtering, empty results, sorting, keyboard disclosure and action-to-detail navigation. No page overflow at any width; narrow layouts retain horizontal table access. Final compact pass confirmed a 24px heading and 76px summary cards at all widths, with screenshots visually inspected. No application console errors were observed.
- `git diff --check` passed. Existing untracked-file baseline comparison found no differences. Earlier dirty work was preserved through incremental scoped edits.

Full repository suites, native build and live-service end-to-end checks were not run. There is no lint script. Temporary browser fixtures, task screenshots and browser logs were removed; verification logs remain under `/tmp/lisno-reference-*`, outside repository sources. No dependency, configuration, model, index or migration changes were required. No production mutation, deployment, commit or push was performed. Native typecheck remains the verification limitation described above.
