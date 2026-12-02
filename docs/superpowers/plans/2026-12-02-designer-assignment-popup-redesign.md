# Redesign the Designer assignment popup

[Approved specification](../specs/2026-12-02-designer-assignment-popup-redesign-design.md)

1. **Reference and artwork.** Inspect the existing Dialog and Lisno styles. Use a compact floor-plan illustration suited to the reference, with decorative accessibility semantics and a narrow-screen layout that prioritizes the assignment details.
2. **Popup layout.** Style the workflow tag and heading, then build the pale green project summary strip with name, location, language and workdays. Limit the changes to the assignment popup. Preserve request actions, status, error and empty states.
3. **Approved scope.** Restyle the expansion header, move the chevron to the right, and style the table header, row index and quantity pills. Preserve Main Line, Room and Quantity, the five-row scroll threshold, and action placement below the scope.
4. **Verify.** Run focused Designer assignment tests, frontend typecheck and `git diff --check`. Inspect desktop and mobile browser rendering against the reference. Check expanded and long tables, blocked and actionable requests, keyboard operation and layout overflow.

Artwork and frontend implementation can proceed independently after agreeing the asset placement. Browser verification follows integration. No backend or deployment changes are in scope.
