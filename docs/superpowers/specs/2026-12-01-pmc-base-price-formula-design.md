# Estimate pricing from the configured base

The estimate currently calculates the PMC fee on a revised vendor amount. For the Signature POP example, a configured ₹75 becomes ₹82.50 per unit, producing a Lisno total of ₹1,947 at quantity 100 and a 20% margin. The non-PMC calculation currently uses a gross-margin selling-price formula in the configured margin calculation.

For new and editable estimates, multiply the configured PMC base unit price by quantity and the configured maximum PMC percentage to calculate Lisno’s fee before GST. Apply GST to that fee. Display the vendor amount separately without GST, using the configured PMC base price times quantity. At ₹75, quantity 100 and 20%, the vendor amount is ₹7,500 and Lisno’s fee is ₹1,500 plus ₹270 GST, totaling ₹1,770.

For non-PMC, interpret the requested formula literally as configured base times quantity times the applicable maximum profit percentage, then GST on that result. This assumption requires confirmation in specification approval because it omits base-cost recovery from the client total. The applicable percentage comes from the selected mode and tier configuration.

Keep monetary arithmetic in integer paise, retain authorized discount treatment and preserve immutable published and approved prices. Trace the calculation through the current estimate preview, save and publication so the amounts reconcile across visible totals and generated documents. Verify both modes with different rates and percentages, quantity changes, missing configuration and rounding. No production data update is in scope.
