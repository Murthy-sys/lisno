# Identify the GST-inclusive Lisno total

The estimate editor displays the GST-inclusive line payable under “Total”. ConfiguredEstimateBuilder uses the allocated payable when supplied and otherwise calls estimatePriceIncludingGst. The accessible name mentions GST, but the visible heading omits it.

For included Standard and Custom PMC items, label the existing total “Lisno total incl. GST”. Keep the separate vendor payable highlight. This is a label change confined to the estimate editor, using its existing pricing, rounding and pending states.

Acceptance requires the screenshot example to show ₹1,947 under the PMC heading (₹1,650 Lisno margin plus ₹297 GST), with ₹8,250 separately payable to the vendor. Use the configured maximum PMC percentage for each item. Check the label fits at desktop and mobile widths and that switching PMC off restores “Total”. No open decisions or data changes.
