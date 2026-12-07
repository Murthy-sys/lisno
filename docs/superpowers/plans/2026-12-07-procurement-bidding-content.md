# Procurement bidding content redesign task plan

Approved specification: [Bidding content design](../specs/2026-12-07-procurement-bidding-content-design.md)

## 1. Capture baseline and confirm composition
Owner: primary implementer. First and only initial active task.
- Capture dirty paths and existing diffs for all proposed targets before assigning writers.
- Inspect the rendered hierarchy and existing source/readiness, vendor access, scope, enquiry, and later bidding-stage components.
- Confirm available variation/rework content and actual data fields. Retain truthful labels and do not invent unavailable reference controls or values.
- Confirm presentation hooks so shared components retain behavior and other consumers retain their styles.
Acceptance criteria: specification 2 and 6.

## 2. Compact disclosure composition
Owner: frontend writer A.
Depends on task 1.
Owned files:
- `frontend/src/features/procurement/ProcurementProjectPage.tsx`
- `frontend/src/features/procurement/lifecycle/LifecycleWorkspace.tsx`
- `frontend/src/features/procurement/procurementProjectPage.css`
Work:
- Add the descriptive subtitle to the single outer Bidding & awards header.
- Wrap existing approval/source/readiness and vendor access content in compact disclosures above the basket workspace.
- Preserve existing permissions, mounting behavior, queries, and actions. Keep existing variation/rework content where applicable without adding a workflow.
- Match the compact treatment for induction, inspection, and work-update disclosures below the workspace.
- Keep deep links and keyboard behavior intact.
Acceptance criteria: specification 1, 2, 3, 5, 6.

## 3. Basket and vendor workspace presentation
Owner: frontend writer B.
Depends on task 1. Can run alongside task 2 after the shared scope is settled.
Owned files, only where needed:
- `frontend/src/features/procurement/ProcurementBasketDetailView.tsx`
- `frontend/src/features/procurement/ProcurementBasketScopePanel.tsx`
- `frontend/src/features/procurement/ProcurementBasketEnquiry.tsx`
- `frontend/src/features/procurement/ProcurementBasketSuggestions.tsx`
- `frontend/src/features/procurement/procurementBasket.css`
- `frontend/src/features/procurement/procurementBasketScope.css`
Work:
- Scope changes beneath the Procurement bidding panel.
- Adapt the wide item/enquiry split toward 58% / 42%, retaining issued-stage positioning and later-stage usability.
- Refine table header, item text, existing imagery/chips, financial alignment, and total row.
- Align the existing step indicator, suggestions, supported controls, vendor rows, pagination, and invitation footer with the reference hierarchy.
- Preserve all existing state, data sources, calculations, action availability, and labels with financial meaning.
- Stack at narrower widths and use local table scrolling where necessary.
Acceptance criteria: specification 1, 2, 4, 5, 6.

## 4. Integrate and review
Owner: primary implementer; read-only integrity reviewer in Mode A.
Depends on tasks 2 and 3.
- Review the combined markup and CSS for selector collisions, duplicate headings, inherited spacing, and unrelated changes.
- Confirm unchanged approved quantities/prices, custom-item identity, rate permissions, source freshness, vendor eligibility, and bidding actions.
- Confirm work updates and all existing supporting panels remain reachable.
- Fix findings within the assigned ownership boundaries before final verification.
Acceptance criteria: specification 2, 3, 5, 6.

## 5. Verify and hand off
Owner: verification runner in Mode A; primary implementer in Mode B.
Depends on task 4 and all writers finishing.
- Run focused existing basket workspace, suggestions, comparison, lifecycle, and vendor-access tests. Add or adjust only meaningful interaction coverage needed by changed markup.
- Run `npm run typecheck` and `npm run build` in `frontend`.
- Check rendered layouts at desktop, tablet, and mobile widths with empty/populated records, long names, expanded execution controls, and later bidding stages.
- Check keyboard disclosure toggling/focus, search, selection, pagination, stage navigation, and no unintended page overflow. Use safe fixtures without sending real invitations.
- Inspect loading, error, stale-source, and disabled states for retained explanations and usable layout.
- Run `git diff --check`, inspect final status, and reconcile the final diff against the baseline.
- Report exact results, temporary artifact paths, and any unavailable live-project verification. Do not equate fixture checks with live integration verification.
Acceptance criteria: specification 1–6.

## Execution and boundaries
In Mode A, writers A and B may run in parallel only after task 1 establishes selectors and confirms their dirty target changes. Neither writer edits the other's files. The primary agent owns integration decisions and these documents. In Mode B, execute the same tasks sequentially inline. Keep one parent task active and do not run final verification while files are changing.

No backend/API changes, dependencies, migrations, commits, deployment, or external actions are included.
