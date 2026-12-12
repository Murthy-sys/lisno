# Initial workflow timeline save: task plan

Status: specification and task plan approved; Mode A selected. Implementation and scoped verification completed; real configuration save remains an explicit Super Admin action.

Source: [approved specification](../specs/2026-12-12-save-initial-workflow-timelines-design.md).

## Scope and ownership

Primary owns integration and this plan. Preserve prior dirty work and capture relevant diffs before implementation. No default-value changes, autosave, historical deadline changes, dependencies, migration, live configuration write, commit or deployment.

## 1. Enable explicit initial save

Owner: frontend implementation slice. Acceptance criteria 1–2.

- Inspect `WorkflowTimelinesPage.tsx` and its tests; distinguish version0 initial configuration from an unchanged saved revision.
- Enable initial save for authorized updaters when displayed values are valid, even without edits. Use the same condition in button enablement and submit validation.
- Label the initial-save action clearly; send the exact displayed bases with expectedVersion0 through the existing API.
- Preserve read-only, pending, validation, stale-state, conflict and failure handling. Saved unchanged revisions remain disabled.
- Add rendered regressions for unchanged initial save, resulting saved state, request contents, and protected/error states.

## 2. Refresh dependent duration reads

Owner: same frontend slice; depends on Task 1. Acceptance criterion 3.

- Inspect established PM overview/portfolio/workflow query-key factories and invalidate affected reads after successful configuration save.
- Refresh project duration through backend responses; perform no frontend duration arithmetic and no mutation of existing snapshots.
- Add focused coverage proving successful save refreshes dependent queries while failed saves do not.
- Reuse the existing backend duration regression coverage for saved-revision calculation; add a focused assertion only if initial save-to-read behavior is not already covered.

## 3. Review and verify

Owner: primary. Depends on Tasks 1–2. Acceptance criteria 1–4.

- Review exact request values, initial/saved state distinction, actor permissions, conflict handling and query invalidation boundaries.
- Run affected Workflow Timelines/rendered query tests, frontend `npm run typecheck`, `npm run build`, and `git diff --check`.
- Inspect the initial-save interaction using synthetic browser transport, including keyboard operation and saved feedback. Do not save real organization configuration during verification.
- Report exact checks, remaining limitations and how the Super Admin can perform the explicit initial save. No promise of a numeric project duration if approved source inputs are independently missing.

## Execution modes and parallelism

This is one tightly coupled frontend slice; keep implementation ownership together. In Mode A, use one implementation agent, then independent integrity review and verification after writing ends. Primary owns browser inspection and final reconciliation. No overlapping writers. In Mode B, perform the same work inline.

## Approval boundary

After task-plan approval, ask the required execution-mode choice. Begin implementation after selection. No additional product decision is pending.


## Execution evidence

- Initial dirty work preserved; captured at `/tmp/lisno-initial-timelines-status.txt` and `/tmp/lisno-initial-timelines.diff`. Interruption occurred before writer changes; resumed same approved scope and Mode A.
- Only product/test changes for this slice: `frontend/src/features/workflow-timelines/WorkflowTimelinesPage.tsx` and its test. Shared `canSave` guard allows valid authorized version0 save unchanged, retains saved-version dirty requirement and pending/conflict/stale restrictions. Success invalidates `pmKeys.all`; failure does not.
- Writer: 13 focused rendered tests, frontend typecheck and whitespace check passed. Independent integrity review found no confirmed defect.
- Browser reproduced disabled default-save before correction, then keyboard-submitted unchanged synthetic defaults after correction. Exact values before/after: Design15/20/25/30, Execution40/50/70/80. Synthetic revision advanced0→1, success feedback appeared and unchanged saved action became disabled. 1440px/390px had no document overflow; screenshots under `/tmp/lisno-initial-save-{1440,390}.png`.
- Browser limitation: existing synthetic transport has no working-calendar route and reports501 in that unrelated panel. No live configuration was saved. One automation wait used an overly exact success-text locator; inspection proved PUT200 and combined success status, and the corrected locator passed on a fresh synthetic run. Browser/server closed after QA.
- No default-value/formula/backend changes, dependencies, live data mutation, migration, seed, commit or deployment. The Super Admin must explicitly save the real initial configuration; this implementation does not invent the original project deadline.


## Final checks

Independent verifier: `cd frontend && npm test -- --maxWorkers=1 src/features/workflow-timelines/WorkflowTimelinesPage.test.tsx` passed13tests; `npm run typecheck` and `npm run build` passed. Build retains >500kB chunk warning. `git diff --check` and status inspection passed. Logs `/tmp/lisno-initial-save-final-{tests,typecheck,build}.log` and status `.txt`. Full suites/backend/OCR not repeated for this two-file frontend correction.

The user's subsequent screenshot still reports no saved configuration. The implemented button does not itself persist real values until an authorized Super Admin uses it. User instructed to open Configuration → Design & execution timelines, explicitly Save initial timelines, wait for Timelines saved, and reopen the project. Historical deadline recovery remains separate; no real configuration was saved by the agent.
