# Expand approved scope in the Designer assignment popup

[Approved specification](../specs/2026-12-02-designer-assignment-scope-expansion-design.md)

1. In the Designer assignment view, wrap Approved scope in a keyboard-accessible disclosure with the Main Line count and a chevron that follows its open state. Render every approved row, including repeated occurrences, and preserve empty and legacy states.
2. Enable internal vertical scrolling only when the list exceeds five rows. Keep the disclosure header and assignment actions outside the scroll region. Scope the wider desktop sizing to the Assignment requests popup and keep it within the viewport at narrower widths.
3. Run the focused Designer assignment tests and typecheck. Verify desktop and mobile sizing, keyboard expand and collapse, the five-row threshold, and access to the last row and assignment actions in a browser. Run `git diff --check`.

Frontend implementation owns the assignment view, styles and tests. Browser verification follows implementation. The API and approved scope data are reused as provided.
