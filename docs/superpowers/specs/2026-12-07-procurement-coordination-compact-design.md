# Compact Procurement project coordination

## Goal
Align the expanded Project coordination content with the Lisno theme while using space efficiently.

## Current behavior and evidence
`PMCounterpartPanel.tsx` renders `PMRequestsPanel` and the vendor operations panel inside the disclosure. Shared styles in `project-manager.css` give empty states 25px vertical padding. The screenshot shows headings against the outer edge, large empty-state blocks, and an inconsistently aligned footer. `procurementProjectPage.css` already scopes the Procurement header and disclosure styling.

## Scope and requirements
- Add consistent, compact inner padding for Procurement & deliveries and Vendor control.
- Align section headings and their actions, with muted descriptions and existing Lisno colors and typography.
- Reduce empty-state padding and vertical gaps while keeping all messages readable.
- Align record content and pagination within the same inset.
- Allow headings, actions, and pagination to wrap on narrow screens without horizontal overflow.
- Retain keyboard focus and accessible controls.

## Non-goals and constraints
No API, permission, data, workflow, copy, or pagination behavior changes. Do not change other roles’ coordination panels. Reuse existing styles and tokens with Procurement-scoped CSS. No dependencies.

## Acceptance criteria
1. Expanded coordination has consistent inner alignment and compact spacing.
2. Empty, populated, loading, and error content remain visible and usable.
3. Refresh, record actions, and pagination retain their behavior.
4. Narrow layouts wrap cleanly and keyboard controls remain accessible.
5. Changes remain confined to Procurement presentation.

## Verification and risks
Check rendered desktop and mobile layouts, including empty and populated content, and run relevant existing tests plus diff hygiene. Shared CSS specificity is the main risk, mitigated by scoping overrides beneath the Procurement page and coordination panel.

## Assumptions and open decisions
Keep the two sections stacked and preserve current functionality. No open product decisions or data/API impacts.
