# Existing Furniture assistance visit fee

[Approved specification](../specs/2026-12-03-existing-furniture-visit-fee-design.md)

1. **Trace the estimate contract.** Locate the supported service charge representation and verify how it flows through working estimates, approval snapshots, PDFs and Client summaries. Define the stable furniture request reference and server-owned ₹3,000 rate in paise. Reuse existing tax, rounding and quotation revision logic.
2. **Backend.** Apply one visit line when the linked Client confirms assistance. Update the draft and request consistently, with version checks and duplicate protection. Cover request changes and draft fee withdrawal. Preserve published and approved versions, and use the current Client revision approval flow for commercial changes. Keep the workflow authorization and API documentation aligned.
3. **Frontend.** Replace the confirmed-request placeholder with the server-provided fee. Show the line and resulting totals through the normal estimate and quotation surfaces. Refresh affected queries after a request changes.
4. **Integration and verification.** Use replica-set tests to verify multiple rooms, retries, concurrent edits, withdrawal, and approved baseline preservation. Compare totals across the estimate, summary and PDF, including GST and rounding. Run focused frontend and backend suites, typechecks, builds, rendered checks for the estimate and furniture views, and git diff --check.

Backend and frontend can work in parallel once the estimate and workflow contracts are agreed. The primary agent owns contract alignment and verifies the integrated result.
