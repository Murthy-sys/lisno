# Highlight the PMC vendor payable in the estimate editor

The configured Main Line row currently prints the vendor price, maximum Lisno margin percentage and Lisno fee together. The Total column already shows the Lisno charge including applicable GST.

For each included Standard or Custom Main Line with PMC selected, replace that message with a single highlighted line. For the screenshot example it reads **Tentative vendor payable amount without GST: ₹82.50**. Use semibold text and a subtle contrasting background, with enough contrast for the label and amount to be legible. Allow the line to wrap on narrow screens.

Use the existing vendor amount in paise. Display an unavailable amount as “Unavailable” and preserve a recorded zero as ₹0.00. Switching PMC off removes the highlight. The percentage and Lisno fee are omitted from this message.

Scope is the estimate editor row shown. Pricing, quotation totals, PDF output and API contracts are outside this presentation change. Verify the example still shows ₹19.47 in Total, both item types show the vendor highlight, and toggling PMC updates its visibility. There are no open product decisions.
