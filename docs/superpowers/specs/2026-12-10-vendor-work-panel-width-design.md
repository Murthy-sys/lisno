# Vendor View Work panel: 60% width

Status: Approved and implemented
Date: 2026-12-10

## Goal and scope

Make the vendor View Work side panel occupy 60% of the browser viewport on desktop, from both My work and All Projects. Preserve compact typography and all existing interactions.

## Current behavior and evidence

`ExecutionDetailPanel.tsx` uses the shared wide contextual drawer and the vendor-only `vendor-execution-panel` class. `frontend/src/styles/shell.css` sizes this drawer using `min(var(--panel-width-wide), 100%)` and uses full width below 768px. Previous rendered verification measured a 720px desktop panel.

## Requirements

- At viewport widths of 768px and above, use exactly `60vw` for the vendor View Work drawer, without the existing fixed wide-panel cap.
- Below 768px, retain the existing full-width mobile behavior. This follows the established drawer breakpoint rather than introducing a new responsive policy.
- Apply the override only in `frontend/src/features/vendor/vendorWorkPanel.css`, scoped to the vendor contextual wide drawer. Shared drawer defaults and staff panels remain unchanged.
- Preserve right alignment, full height, internal scrolling, responsive content, focus management, close controls and draft protection.
- No font, spacing, workflow, API, data, dependency or configuration changes. Preserve all existing dirty/untracked work.

## Risks and constraints

Use the logical `inline-size` property because the shared drawer uses it. Ensure selector specificity and the mobile rule prevent the 60% override from shrinking the mobile drawer. Check that existing form fields and long content fit the narrower tablet panel.

## Acceptance and verification

- At 1440px viewport width, the vendor panel measures approximately 864px; at 1920px, approximately 1152px.
- At 768px, it measures approximately 461px; at 390px, full viewport width.
- No page overflow, clipped controls or change to staff drawer sizing.
- Verify rendered width and basic panel open/close behavior with synthetic data, run frontend build/typecheck as appropriate and `git diff --check`. No new behavior-mirroring unit tests are required for this CSS-only edit.

## Open decisions and rollback

None. Mobile full width is retained as the existing responsive convention. Rollback removes only the task-added vendor width override; no migration or external action is involved.
