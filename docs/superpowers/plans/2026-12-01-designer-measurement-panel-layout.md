# Designer measurement panel layout

[Approved specification](../specs/2026-12-01-designer-measurement-panel-layout-design.md)

1. Trace how ProjectWorkflowProgress renders the Designer measurement stage, assigned Secondary Designer, status, configured target and completion guidance. Identify other callers before editing shared components.
2. The frontend owner adds the compact green stage header, measurement icon and assignee row. Render Project Information inline with aligned labels and values. Scope styles and rendering to the Designer measurement stage and preserve its outer disclosure and existing actions.
3. In parallel mode, the test owner verifies the title, assignee, actual configured target and expanded and collapsed states. Cover keyboard disclosure, status variants and the existing measurement actions. Keep source and test ownership separate.
4. Run focused Designer workflow and measurement tests, frontend typecheck, production build and git diff --check. Compare desktop and mobile rendering to the reference, including long names and descriptions, keyboard focus, and clipping or overflow.
