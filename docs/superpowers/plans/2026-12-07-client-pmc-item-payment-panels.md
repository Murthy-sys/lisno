# Client PMC item payment panels: task plan

Status: Approved; Mode A selected. Tasks 1–5 complete; integrated verification passed.

Baseline: `/private/tmp/lisno-pmc-panels-baseline` contains initial status, tracked diff and backend/frontend source/test copies.

Approved specification: [Client PMC item payment panels](../specs/2026-12-07-client-pmc-item-payment-panels-design.md).

## Scope
Deliver separate PMC Main Line/order payment and approval panels, plus one Non-PMC panel retaining the existing Lisno collection workflow. Preserve all financial formulas, immutable approvals, permissions and mutation contracts. The Lisno form explicitly includes Non-PMC charges plus PMC fees; historical receipts remain project-level.

## Dependency-ordered tasks

### 1. Establish baseline and grouping contract
Owner: primary agent. Dependency: approved execution mode.
- Capture initial dirty-path set and relevant target diffs before writers start; preserve prior changes.
- Trace approved PMC source lines through award/proposal and issued order/revision to requests and receipts.
- Settle the minimal additive response fields for stable Main Line, award and order links, unawarded lines, shared orders and unresolved historical links.
- Choose the existing-compatible group listing/pagination approach that exposes every request without deriving partial totals.
- Document the agreed contract in this plan before parallel writers begin. No names used as join keys.
Acceptance: all specification identity, pagination and source invariants have a concrete mapping; no financial allocation or migration introduced.

### 2. Expose scoped grouping data
Owner: backend implementer, backend paths only. Depends on task 1.
Affected areas: PMC payment contracts and read services, client award read response, their OpenAPI definitions and focused tests. Locate exact award service paths during task 1; do not create duplicate services.
- Resolve Main Line/source linkage on the server using approved and issued records.
- Include unawarded approved PMC lines and retain existing request/order identifiers.
- Represent a shared order once with its covered lines; keep incomplete historical links explicitly unassigned.
- Preserve existing client scoping, permissions, version checks and receipt mutation behavior.
- Test different vendors, same vendor on different Main Lines, multiple orders/milestones, shared orders, missing links, pagination and cross-project isolation.
Acceptance: every award/request belongs to exactly one displayed payment context; amounts and recipients remain unchanged.

### 3. Compose the client payment panels
Owner: frontend implementer, frontend paths only. Depends on task 1; integrate task 2 responses before completion.
Affected areas:
- `frontend/src/features/client/ClientProject.tsx`
- `frontend/src/features/client/ClientPmcAwards.tsx`
- `frontend/src/features/procurement/procurementBasketApi.ts`
- `frontend/src/features/pmc-payments/PmcPaymentsPanel.tsx` and its API types
- `frontend/src/features/workflow/SignoffPaymentPanel.tsx` and existing scoped styles
- Corresponding client, PMC and signoff payment tests

Work:
- Reuse existing approval and payment controls inside one PMC expansion panel with Main Line/order subpanels.
- Show payable vendor, award approval details, GST/order totals, milestones, individual receipt forms/history and acknowledgement in the matching context.
- Keep separate Main Lines separate even for the same vendor. Render shared orders and unresolved order contexts once.
- Keep forms/uploads and errors independent by request ID; preserve values after failed submission.
- Put the current Lisno form/history in one Non-PMC panel with an explicit Non-PMC plus PMC fee breakdown and a reference from PMC.
- Use compact existing styles and accessible expansion controls, including loading/empty/error/stale states.
- Refresh every affected award/payment/history query after mutations.
Acceptance: specification UX criteria pass without new calculations, duplicate forms or unrelated styling.

### 4. Integrate and review financial integrity
Owner: primary agent; in Mode A use an integrity reviewer after writers finish. Depends on tasks 2 and 3.
- Inspect final diff against the captured baseline.
- Verify approved-estimate versus issued-order labels and paise values, one-time display of shared order amounts, correct receipt recipient and request ID, unchanged Lisno totals and history.
- Verify existing Procurement and vendor consumers still work with additive data.
- Resolve review findings before final verification; do not expand scope into ledger changes or historical allocation.
Acceptance: no cross-project/vendor leakage, duplicate payable, hidden paginated request or incorrect Non-PMC-only total label.

### 5. Verify integrated behavior and hand off
Owner: primary agent; in Mode A use a verification runner after review fixes. Depends on task 4.
- Run focused backend tests for grouping, client awards, PMC payments, signoff breakdown and authorization. Use replica-set integration for changed Mongo orchestration and any transactional path affected.
- Run focused frontend tests for client grouping, award decisions, PMC receipt submission and Lisno receipt regression.
- Run `npm run typecheck` and `npm run build` in backend and frontend.
- Perform rendered desktop/mobile and keyboard checks: expansion state, independent forms/uploads, no overflow, empty/error states and refresh behavior.
- Test two unequal projects, different clients/vendors, same-vendor multiple Main Lines, multiple request pages, partial payment and awaiting acknowledgement.
- Run `git diff --check` and `git status --short`; report actual commands/results and unrun checks.
Acceptance: every specification acceptance criterion is evidenced; no live receipt/approval, restart, migration, dependency change, deployment or external message performed.

## Ownership and safe parallelism
Only one parent task is in progress. Task 1 is sequential. After its contract is settled, tasks 2 and 3 may run concurrently in Mode A with exclusive backend/frontend ownership. The primary owns both durable documents and cross-layer contract decisions. No writer reverts another writer’s or pre-existing changes. Review and final verification are sequential after integration. Mode B performs the same tasks inline.

## Acceptance trace
- Different/same vendor Main Lines and multiple orders: tasks 1–3, verified in 5.
- Shared orders and no double counting: tasks 1, 2 and 4, verified in 5.
- Unawarded, missing-link and payment states: tasks 2–3, verified in 5.
- Pagination completeness: tasks 1–2, verified in 5.
- Lisno Non-PMC plus PMC fee reconciliation: tasks 3–4, verified in 5.
- Project/identity isolation: tasks 2 and 4, verified in 5.
- Responsive, keyboard and independent form behavior: task 3, verified in 5.

## Rollback and operational limits
Changes are code-only and additive where contracts change. No data rewrite is planned. Roll back only this task’s isolated diff if needed, preserving the existing dirty worktree. Do not restart services or exercise real client/vendor financial actions for verification.

## Settled implementation contract

Presentation metadata stays separate from persisted routing and source digests. Shared scope type: `PmcScopeLine { sourceLineItemKey: string; mainLineId: string | null; mainLineName: string }`. Client award reads add `scopeLines` and `issuedPurchaseOrderId`. Client payment pages add optional `clientScope { approvedLines, orders, sourceAvailable }`, where orders contain `orderId`, `orderNumber`, `vendorId`, `vendorName`, `awardId`, `scopeLines`, and full `requestCount`. The index is complete and client-scoped regardless of pagination. An optional `orderId` query filters authorized requests before pagination. Existing mutation payloads, routing snapshots and digests are unchanged. Frozen BOQ/source records establish scope; unresolved links remain explicit. Remove the silent 100-award cap on the existing scoped array read.

Frontend uses Main Line IDs to place contexts, never vendor IDs alone. Shared orders render once. Existing award details supply labelled quote/schedule amounts; no totals are synthesized from request pages. Request editors use independent state and a single aggregated unsaved-navigation guard, retaining drafts across expansion/refetch/pagination. Keep notification anchors. Backend writer owns backend paths; frontend writer owns frontend paths; primary owns documents and integration.

## Implementation evidence (before final verification)
- Backend focused scope/OpenAPI/allocation tests: 22 passed; award routing/completeness/isolation selected tests: 3 passed (74 not selected). Backend typecheck passed.
- Frontend five focused files: 45 tests passed; typecheck passed. New panel tests cover independent uploads, retry/idempotency, appended pages, shared orders, unawarded lines, stale records, matching award decisions and revoked access.
- Both writers stopped before integrated integrity review. Browser fixture QA underway.

## Integrated integrity review
- Review found the estimated PMC direct-vendor amount had been hidden by the reorganized breakdown. Restored it once under PMC using the existing authorized signoff payment query, explicitly labelled as an estimate and distinct from actual order payments. No formula or allocation changed.
- Re-review confirmed project/actor/review-session query scoping and permission-loss/error handling; no outstanding blocking findings.
- Nested expansion controls now have visible chevrons and inline submit controls keep compact height. Final rendered checks and integrated tests/builds are underway.

## Final verification
- Backend focused financial, grouping, authorization and OpenAPI regression command: `npm test -- tests/signoff-payment-breakdown.test.ts tests/signoff-payment-breakdown-openapi.test.ts tests/signoff-payments.replica-set.test.ts tests/estimate-pmc-payment-split.test.ts tests/project-finance.test.ts tests/project-finance-rounding.test.ts tests/pmc-client-payments.replica-set.test.ts tests/pmc-client-panels-openapi.test.ts tests/pmc-payment-allocation.test.ts tests/route-operation-registry.test.ts --maxWorkers=2`: 116 passed.
- Backend award command: `npm test -- tests/procurement-basket-tender.replica-set.test.ts -t 'returns every client award|routes an over-budget PMC|rejects cross-project Client' --maxWorkers=1`: 3 passed, 74 unselected.
- Frontend: `npm test -- src/features/client/ClientPaymentPanels.test.tsx src/features/client/ClientProject.test.tsx src/features/client/ClientPmcAwards.test.tsx src/features/pmc-payments/PmcPaymentsPanel.test.tsx src/features/workflow/SignoffPaymentPanel.test.tsx --maxWorkers=1`: 46 passed.
- Both workspaces: `npm run typecheck && npm run build` passed. Frontend retains Vite large-chunk warning (main JS approximately 4.19 MB).
- `git diff --check` passed; final status inspected and unrelated changes preserved.
- Isolated rendered fixture checks at 1440px and 390px: no horizontal overflow, keyboard expand/collapse, independent drafts retained after refresh. Final desktop screenshot inspected at `/private/tmp/pmc-panels-final-desktop.png`; final mobile full-page screenshot has fixture stitching artifacts, so responsive assertions were used. Temporary fixture/server/browser cleaned up.
- Full workspace suites and large-project performance testing not run. Complete scope reconstruction repeats per order page and remains a performance consideration. No lint script exists.
- No dependencies, live financial actions, migration, restart, deployment or external communication. Ignored build outputs: `backend/dist/`, `frontend/dist/`, TypeScript caches. Screenshots remain temporary QA outputs, not product deliverables.
