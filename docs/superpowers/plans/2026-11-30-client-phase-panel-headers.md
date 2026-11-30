# Client project phase panel headers

[Approved design and acceptance criteria](../specs/2026-11-30-client-phase-panel-headers-design.md)

1. **Header markup.** The component owner inspects the initial worktree and existing icon and disclosure patterns, then updates ClientProjectPhasePanel and its three uses in ClientProject. Give each phase its approved icon subject, title and subtitle. Keep one native toggle button per header with its existing expanded state and controls relationship. Identify the button by its title and associate the subtitle as its description. Keep the approval gate, mounted content, initial open state and deep-link handling.
2. **Client styling.** Once header hooks are agreed, the style owner updates clientWorkflow.css. Align icon tile, wrapping text and one trailing chevron in each full-width header. Apply phase-specific accents, clear panel outlines and visible keyboard focus. Inspect expansion-panels.css for inherited chevrons and scope any overrides to the client phase headers.
3. **Behavior checks.** In parallel with styling, the test owner reviews ClientProjectPhasePanel.test.tsx and existing Client project tests. Add focused coverage where needed for the heading and description, keyboard toggle, expanded state and value retention. Exercise pre-approval rendering, Design flow's initial state and deep-link reveal.
4. **Integrated verification.** Run the focused frontend tests, typecheck, production build and diff check. Inspect the actual client page at desktop and narrow mobile widths. Toggle each panel and verify borders, text wrapping, chevron direction, keyboard focus and the absence of horizontal overflow. Confirm that nested disclosures retain their established appearance.

Markup, CSS and tests have separate owners when executed in parallel. Browser verification follows integration of all three.
