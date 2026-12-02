# Sales sign-off styling implementation plan

[Approved specification](../specs/2026-12-03-sales-sign-off-styling-design.md)

1. **Group and render the existing fields.** In `frontend/src/features/workflow/SalesDesignHandoff.tsx`, organize the four Sales sections into the approved groups. Render the current field definitions and answer controls inside those groups and put remarks below each section. Use the same visual order for editable and acknowledged Sales states. Preserve field names, allowed values, required indicators, save and acknowledgement behavior, and the Designer presentation.
2. **Style the Sales layout.** In `frontend/src/features/workflow/salesDesignHandoff.css`, scope warm header bands, compact borders, dark green headings, and spacing to Sales. Let group widths and option layouts adapt to the available space. Keep keyboard focus, selection, and read-only values legible.
3. **Verify and integrate.** Run the existing `SalesDesignHandoff.test.tsx` tests, adding focused coverage if grouping or audience isolation is untested. Run frontend typecheck, production build, and `git diff --check`. Inspect the expanded Sales panel at desktop and mobile widths and exercise keyboard navigation, draft save, acknowledgement, and the read-only view. Confirm the Designer view retains its current presentation.

One frontend owner can make the markup and CSS changes together. Visual and behavioral checks can run in parallel after the implementation is ready. The primary agent owns final integration and verification.
