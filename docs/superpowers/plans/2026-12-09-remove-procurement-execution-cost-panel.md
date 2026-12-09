# Remove Procurement execution-cost panel: task plan

Date: 2026-12-09
Status: specification and task plan approved; Mode A selected. Local implementation and verification complete.

Source: [approved specification](../specs/2026-12-09-remove-procurement-execution-cost-panel-design.md).

## 1. Preserve the current work

Owner: implementer. Capture dirty/untracked paths and the current target-file diffs before edits. The earlier bidding and automatic-mode changes remain uncommitted and must be preserved. No reset, staging, commits or deployment.

## 2. Remove the page section

Owner: implementer. Depends on 1.

File: `frontend/src/features/procurement/ProcurementBasketScopePanel.tsx`.

Remove only the Project-only execution cost details block, including explanatory text, editor and adjusted execution total. Remove its now-unused base-rate-editor import and `showRateEditor` variable. Retain permission checks, enquiry/award locking and the `adjustedTotal` variable used by PMC rows. Preserve automatic radios, pending-price handling, configured bidding totals and approved customer amounts.

Do not delete the shared `ProcurementBasketBaseRateEditor.tsx`, its API, saved overrides or shared CSS. No backend/native/configuration changes.

## 3. Align existing regression coverage

Owner: same implementer. Depends on 2.

Files: `frontend/src/features/procurement/ProcurementBasketWorkspace.test.tsx`; `ProcurementBasketScopePanel.test.tsx` only if its existing assertions require adjustment.

Current workspace tests open this details section to test the reusable rate editor. Update page assertions to require the section/Edit action to be absent while radios and bidding amounts remain. Preserve the editor's existing save/clear/validation/conflict coverage using a direct component test harness rather than keeping a removed page interaction or weakening the underlying assertions. Reuse the existing fixture setup where practical; do not alter runtime component behaviour for tests.

## 4. Verify and hand off

Depends on 2–3.

- In `frontend`: `npm test -- src/features/procurement/ProcurementBasketScopePanel.test.tsx src/features/procurement/ProcurementBasketWorkspace.test.tsx --maxWorkers=2`.
- In `frontend`: `npm run typecheck`.
- Inspect the rendered scope panel when local browser tooling permits: removed section absent; automatic radios and bidding totals visible. No real invitations or data writes.
- Run `git diff --check` and compare final status/diffs with the captured baseline. Report checks and any limitations.

## Execution and boundaries

This is one small, coupled frontend slice; runtime removal and test adaptation share ownership and should run sequentially. No useful parallel implementation split exists. If Mode A is chosen, delegate the bounded implementation slice and perform a proportionate independent review afterward; Mode B executes inline. Do not start implementation until the plan is approved and execution mode selected.

No migrations, dependencies, live database changes, financial changes or deployment. Rollback is restoration of the removed presentation block only, preserving other edits. No open business decisions.

## Execution record

Baseline captured at `/var/folders/8j/zd8v148d3qs4hdqtz2sncbjm0000gn/T/lisno-remove-cost-baseline-_ntmkjfw`. One bounded frontend implementation owner; primary owns review and rendered QA.

- Removed the details block, editor import and unused visibility variable in ScopePanel. Runtime changes are limited to this removal; permission/award locking, automatic radio flow and PMC totals remain intact.
- Updated Workspace tests to assert absence and exercise the preserved reusable editor via a direct test harness. Save/update/clear, validation, conflict and frozen-bid refresh coverage retained.
- Focused ScopePanel + Workspace tests: 68/68 passed. Final permission/award assertions: 2/2 passed. Frontend `npm run typecheck`: passed. `git diff --check`: passed.
- Primary independently inspected the changes and rendered the actual ScopePanel with synthetic authenticated Procurement access. Desktop1440px: removed section/Edit action absent, two enabled radios and ₹100/₹1,50,000 bidding amounts present. Phone390px: no page overflow. No real mutation/invitation sent.
- Temporary harness/screenshots/logs removed; task browser and local server stopped. Baseline comparison found no missing files and only the two assigned source/test files plus this plan modified. All earlier dirty/untracked work preserved.
- Full build/repository suites were not repeated for this bounded presentation removal. No backend, configuration, database, dependencies, migration, commit or deployment changes.
