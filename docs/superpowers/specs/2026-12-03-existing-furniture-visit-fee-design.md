# Existing Furniture assistance visit fee

## Goal

When the Client confirms **Need Lisno assistance** for Existing Furniture, add a **Lisno furniture measurement visit** line to the project estimate at ₹3,000 per visit. Today the Client form shows the ₹3,000 notice, but the saved choice records assistance and room selection only.

## Estimate behavior

- Treat the confirmed assistance request as one planned visit. Add one line at quantity 1 across all rooms in that request. A draft choice or self-measurement does not add a fee. Adding rooms, reopening the screen, and retrying the request do not add another visit. Additional visits require a separately recorded visit and are outside this change.
- Use a server-owned fee and link it to the project and current furniture assistance request. Apply the estimate's existing service tax and rounding rules consistently. Use ₹3,000 as the service rate before any applicable GST.
- If the Client switches to self-measurement or withdraws assistance while the fee is still in a draft, remove the draft fee. Preserve published and approved quotation history. For an already approved estimate, put the adjustment through the existing revision and Client approval flow.
- Show the line and consistent totals in Estimation and the corresponding quotation summary and PDF. Show the confirmed rate in Existing Furniture in place of “Additional charges: to be determined.” Quote approval determines when revised totals become current.

## Acceptance

Verify one assistance request produces one fee across multiple rooms, stays at one on retries or room edits, and does not charge for self-measurement. Verify draft withdrawal, preservation of approved totals until revision approval, correct tax and rounding, and matching estimate and quotation amounts. Existing requests and issued invoices should not be changed by a bulk update.
