# Non-PMC total selling price

[Approved specification](../specs/2026-12-01-non-pmc-total-selling-price-design.md)

1. Trace the shared non-PMC calculation and its callers for Sub Vendor, In-house, and Custom pricing. Identify where each mode obtains its base and markup, and where estimates switch from live pricing to saved revision amounts.
2. The backend owner updates the shared paise calculation and backend consumers so the selling amount includes base plus markup before GST. Preserve discount rules and immutable revision amounts. Cover tier-specific rates, zero markup, fractional quantities and the ₹177 example.
3. In parallel, the frontend owner audits labels and prepares editor and summary regression tests. Once the shared calculation is ready, verify that rate, line amount and displayed totals use it consistently. The root owner coordinates shared exports and reconciles any API or PDF differences.
4. Verify draft preview, save, summaries, PDFs and client approval against the same revision. Check that older published amounts and the PMC payment split are preserved. Run focused frontend, backend, revision and PDF tests, both builds, and git diff --check.
