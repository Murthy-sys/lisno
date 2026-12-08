# Procurement screen redesign implementation plan

[Approved specification](../specs/2026-12-07-procurement-screen-redesign-design.md)

## Ownership and sequence

1. Capture the existing dirty paths and relevant diffs. Inspect the project header, coordination disclosure, checklist wrapper, lifecycle tabs, shared icons, and CSS tokens. The primary implementer owns the integrated frontend changes and preserves prior work.
2. Update the Procurement project header hierarchy using the current project title, status, ID, and purchase-order owner. Apply responsive alignment and text wrapping. This satisfies acceptance criteria 1 and 4.
3. Apply consistent icon-led expansion headers and trailing disclosure indicators to Project Coordination, Project Details & Workflow, and Handover Checklist. Scope presentation under the Procurement page class and retain native disclosure behavior. This satisfies criteria 1 and 2.
4. Style the three lifecycle tabs with outlined rounded controls and a solid dark-green selected state. Reuse application icons and preserve keyboard navigation, URL selection, attention counts, and horizontal scrolling. This satisfies criteria 1, 3, and 4.
5. Verify the integrated screen at desktop and mobile widths, including long titles, keyboard disclosure, tab navigation, submitted checklist downloads, and acknowledgment. Run relevant existing rendered tests, frontend typecheck and build, and `git diff --check`. Address failures caused by this change. This satisfies criteria 2 through 5.

## Affected areas

- `frontend/src/features/procurement/ProcurementProjectPage.tsx` and Procurement styles.
- `frontend/src/features/procurement/lifecycle/LifecycleWorkspace.tsx` and lifecycle styles.
- Shared coordination/header and material checklist components only where a scoped presentation hook is needed.
- Existing Procurement and material checklist tests where changed markup requires adjustment.

## Parallel work

Header, disclosure, and tab styling share the page composition and CSS, so one writer owns implementation. In parallel execution mode, a separate read-only reviewer can inspect responsive and accessibility risks. Final verification follows completed edits.

## Completion evidence

Report the implemented visual changes, test and build results, desktop/mobile browser evidence, and any remaining verification limitation. Temporary browser artifacts remain outside tracked product files.
