# Reconcile estimate pricing across views and documents

[Approved specification](../specs/2026-12-01-estimate-pricing-reconciliation-design.md)

1. Trace revision selection and the source of line amounts, discount, GST allocation and final rounding in the editor, internal summary, quotation and proposal PDFs, client approval and client summary. Document where consumers calculate amounts independently or drop the recorded values. The backend and frontend audits can run in parallel.
2. The root owner settles the shared pricing contract from the audit. Use integer paise and allocate GST across the complete revision in stable source order. Carry allocated amounts through filtering and grouping. Use saved values for published and approved revisions. If historical tax evidence is missing, establish the compatibility behavior before altering that path.
3. The backend owner owns projections and PDF inputs. The frontend owner owns editor and summary consumers and display precision. Implement independently after the contract is settled. Keep PMC vendor payable separate from Lisno's GST-inclusive amount and preserve existing client visibility.
4. Compare a single mixed-mode revision across every surface by stable line ID. Include fractional quantities, discounts, invoice rounding and historical revisions. Assert that the POP example shows ₹7,500 vendor payable and ₹1,770 payable to Lisno. Verify that grouped subtotals reconcile to the recorded grand total and that later configuration changes preserve historical figures.
5. Run focused pricing, publication, client and PDF tests, frontend and backend typechecks and builds, browser checks of both client screens and the editor, and git diff --check. Record any surfaces that could not be verified.
