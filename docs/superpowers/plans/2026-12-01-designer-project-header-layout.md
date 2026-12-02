# Designer project header layout

[Approved specification](../specs/2026-12-01-designer-project-header-layout-design.md)

1. Trace the selected project header, project-status control and quotation approval notice. Confirm the current stage, owner and task count available to the Designer. Use these live values in the header.
2. The frontend owner implements the reference layout in the selected Designer project panel. Group project identity, assignment status, task navigation and estimate action in the header. Put Client and Next action below, followed by the approval notice. Keep existing link destinations, action eligibility and other applicable notices. Stack groups on mobile.
3. In parallel, the test owner covers estimate edit and read-only access, current task navigation and approval states using existing fixtures. Product files belong to the frontend owner. The root owner integrates and checks the result against the reference.
4. Run focused Designer tests, typecheck, production build and git diff --check. Inspect desktop and mobile rendering with long project and task names. Check keyboard focus, task navigation and the estimate link.
