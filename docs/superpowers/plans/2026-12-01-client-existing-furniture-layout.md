# Client Existing Furniture layout

[Approved specification](../specs/2026-12-01-client-existing-furniture-layout-design.md)

1. Trace the Client Kick off disclosure, ExistingFurnitureWorkflow form, approved room source and furniture confirmation mutation. Identify reusable checkbox, radio and room picker patterns.
2. The frontend owner styles the client-only disclosure and form to match the reference. Add the room checkbox dropdown and removable chips using stable room IDs. Preserve validation, saved values, version checks, fee notice, and later measurement steps. Stack controls on narrow screens.
3. In parallel, the test owner covers the disclosure, keyboard controls, Yes and No paths, multiple rooms, removal, empty lists, assistance notice and confirmation payload. Check the Designer workflow for regressions.
4. After integration, run focused tests, typecheck, production build and git diff --check. Compare desktop and mobile browser rendering to the reference and verify focus, long room names, picker interaction and submission feedback.
