# Client Design Flow layout

[Approved specification](../specs/2026-12-01-client-design-flow-layout-design.md)

1. Trace the client presentation from ClientProject through ProjectWorkflowPanel. Identify the existing sources for designer identity, key collection status and prerequisites, execution choice, kickoff documents and material approvals.
2. The frontend owner implements the reference layout using client-scoped styles. Compose the designer header and key collection strip, add responsive execution choice cards, and align kickoff document actions and the material selection disclosure. Preserve deep links, role checks, recorded dates, document actions and the irreversible execution choice.
3. In parallel, the test owner checks the client integration and prepares focused coverage for prerequisites, saved and pending choices, missing documents, pending material counts and existing action eligibility. Keep product source changes with the frontend owner.
4. After integration, run focused frontend tests, typecheck, production build and git diff --check. Compare desktop and mobile rendering to the reference. Check long filenames, keyboard operation, radio and disclosure focus, and role isolation. Report any live actions that were verified only through fixtures.
