# Simplify the Procurement source banner

The banner in `ProcurementEstimateSource.tsx` currently stacks a source and version label, a preparation heading, general instructions, a work-order status, and a second explanation when release is ready.

Show the source and version in one line, followed by the work-order status when available. Remove the preparation heading and explanatory paragraphs from this banner. Keep specific release blockers and the refresh warning visible. Scope this change to the banner so order-level release controls retain their own guidance.

Verify that a ready banner has only the source and status, and that blocked and refreshing states still explain what needs attention. This is a frontend copy and layout change with no open decisions.
