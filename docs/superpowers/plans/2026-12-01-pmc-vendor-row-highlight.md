# PMC vendor amount highlight

[Approved specification](../specs/2026-12-01-pmc-vendor-row-highlight-design.md)

1. In `ConfiguredEstimateBuilder.tsx`, replace the included PMC row’s margin message with “Tentative vendor payable amount without GST” and the existing vendor amount formatted to two decimal places. Distinguish zero from unavailable. Use the same display for Standard and Custom items.
2. In `estimator-dashboard.css`, give that message a scoped semibold highlight that wraps on narrow screens. The frontend implementer owns the component and styles.
3. In the selling-price and workspace tier tests, update assertions for the label, amount and removal of duplicate margin text. Cover Standard and Custom rows, zero, unavailable and switching PMC off. The test owner can prepare fixtures in parallel with the UI change.
4. After integration, run the focused tests and frontend typecheck. Inspect the rendered row at desktop and narrow widths. For the screenshot example, confirm ₹82.50 in the highlight and ₹19.47 in Total.
