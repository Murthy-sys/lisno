# Widen the Designer costing popup

[Approved specification](../specs/2026-12-01-designer-costing-popup-width-design.md)

1. Inspect the shared Dialog sizing and viewport constraints. Apply a dedicated class to the Designer costing popup and use approximately half the viewport width on desktop, with nearly full width on narrower screens.
2. In the costing stylesheet, keep the Quantity heading and values on one line and right-aligned. Let Main Line names wrap within the remaining space.
3. Run the focused Designer costing tests and `git diff --check`. Check desktop and mobile popup width, the Quantity header and keyboard dismissal in a browser.

The frontend implementation owns the popup and costing stylesheet. Browser verification follows the styling change. Existing estimate data and backend behavior are outside scope.
