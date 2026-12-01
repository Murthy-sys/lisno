# Client Estimation summary layout

[Approved specification](../specs/2026-12-01-client-estimation-summary-layout-design.md)

1. Trace the ClientEstimationWorkspace entry point and all callers of ClientPublishedEstimate. Identify the existing review actions, disclosures, totals, and approval notices. Scope the new presentation to the client Estimation panel.
2. The frontend owner implements the summary heading and metadata, aligns quotation actions, and styles the section disclosures, item rows, tier labels, totals and approval notice using existing design tokens. Keep the revision data, visibility and action eligibility intact. On narrow screens, stack pricing beneath item context and allow header actions and metadata to wrap.
3. In parallel, the test owner updates focused component and workspace coverage for the heading, approved and pending states, disclosure interactions and action availability. Verify recorded GST, PMC amounts and hidden-line handling against existing fixtures.
4. Run the focused frontend tests, typecheck, production build and git diff --check. Inspect the actual client panel at desktop and mobile widths against the reference. Exercise keyboard disclosures, focus, quotation actions and long item names. Report any unverified states.
