# PMC total label in the estimate editor

[Approved specification](../specs/2026-12-01-pmc-gst-total-label-design.md)

1. The frontend implementer updates the visible heading in ConfiguredEstimateBuilder.tsx to “Lisno total incl. GST” when the line is included and PMC is selected. Use the existing total output and vendor highlight for Standard and Custom items.
2. In parallel, the test owner updates ConfiguredEstimateBuilder.sellingPrice.test.tsx. Cover both item types, the ordinary Total heading after switching PMC off, and the quantity-100 example with ₹1,947 in the Lisno total and ₹8,250.00 in the vendor highlight.
3. After integration, run the focused tests, frontend typecheck and git diff --check. Inspect the rendered heading on desktop and mobile for wrapping, clipping and overlap with the amount.
