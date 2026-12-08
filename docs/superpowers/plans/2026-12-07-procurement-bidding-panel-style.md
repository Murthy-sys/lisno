# Compact Bidding & awards panel task plan

Approved specification: [Specification](../specs/2026-12-07-procurement-bidding-panel-style-design.md)

## 1. Confirm baseline and styling hook
Owner: primary implementer.
- Capture dirty paths and existing diffs for the target files.
- Inspect `LifecycleDisclosure`, its bidding usage, and the current Project coordination header styles and icon.
- Identify a dedicated optional presentation hook that leaves other disclosure instances unchanged.

## 2. Match the compact panel treatment
Owner: one frontend implementer, owning only the relevant presentation changes in:
- `frontend/src/features/procurement/lifecycle/LifecycleWorkspace.tsx`
- `frontend/src/features/procurement/procurementProjectPage.css`
Depends on task 1.
- Add a dedicated Bidding & awards style hook and reuse an appropriate existing Lisno icon.
- Match Project coordination header height, spacing, typography, border treatment, and right-aligned chevron.
- Keep expanded content neatly inset and responsive.
- Preserve initial open state, deep-link handling, existing content/actions, keyboard behavior, and focus visibility.
Acceptance criteria: specification 1–4.

## 3. Review and verify
Owner: primary implementer or verification agent after edits finish.
Depends on task 2.
- Run the existing focused lifecycle tests and frontend typecheck.
- Check rendered desktop/mobile expanded and collapsed states, keyboard toggling, focus, and overflow.
- Inspect other lifecycle disclosure instances for unintended styling changes.
- Run `git diff --check` and review the scoped diff against the captured baseline.
- Report exact results and any live-project verification limitation.
Acceptance criteria: specification 1–4.

## Parallel work and ownership
Keep the two-file implementation with one writer because markup and styling depend on each other. In Mode A, a separate read-only reviewer may inspect shared disclosure risks concurrently. Final integrated verification follows the completed edits. In Mode B, perform all work sequentially in the primary thread.

No API, backend, workflow, dependency, or data changes. Preserve all unrelated existing edits.
