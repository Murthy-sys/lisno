# PMC fees on estimates and quotation PDFs

## Goal and proposed scope

Show the Client who receives each payment. Apply the rule to every included Main Line whose selected mode is PMC, including Custom items. The proposed estimate subtotal includes the Lisno fee for each such line. Show the direct vendor payment separately as **Tentative vendor price**. These scope and subtotal interpretations are subject to approval.

## Current behavior

Configuration maps PMC Maximum to `pmcMarginBps` for the applicable tier. Custom costing reads that policy using the Main Line and tier, and supplies the Designer’s base cost to the PMC calculator. The calculator currently derives the margin from a grossed-up selling price. The estimate split validator also requires that calculation and allocates estimate tax across vendor-based line amounts. Changing labels alone would leave the stored amounts inconsistent with the quotation.

## Requirements

- Resolve the saved maximum for the specific Main Line and applicable tier. Use the existing Configuration revision lookup and the existing quantity and low-quantity pricing rules. For Custom items, use the Designer-approved cost as the source of the vendor rate.
- Calculate the maximum Lisno fee by multiplying the actual vendor line amount by the configured maximum in basis points and rounding to the nearest paise. Preserve existing applicable fee discounts. A missing maximum must surface as incomplete pricing.
- Show the actual vendor line amount as the tentative price payable directly to the vendor without GST. Show the applicable PMC percentage and Lisno fee. Include the Lisno charge in the estimate subtotal once and apply the quotation’s existing GST rules only to eligible charges. Keep non-PMC pricing rules intact.
- Capture the percentage and both amounts with the saved quotation revision. Use that same evidence for the estimate summary and PDF. Preserve issued documents, approval history and recorded payments. This change concerns quotation pricing and presentation.

## Acceptance and risks

- For a ₹100 vendor amount with no discount, a configured maximum of 15% produces a ₹15 Lisno fee. A different line configured at 20% produces ₹20 on the same base. Each shows ₹100 payable to the vendor.
- For both lines together, the estimate contributes ₹35 before applicable GST and displays ₹200 in direct vendor prices. The PDF agrees per line and in total.
- Verify a fractional percentage, quantity above one, a mixed quotation, a missing maximum, and an issued historical PDF after a configuration edit. The principal risks are double counting the vendor share and repricing historical approvals. Version the financial evidence where its meaning changes and retain historical read support.
