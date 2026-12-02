# Compact Designer project workspace

[Approved specification](../specs/2026-12-01-compact-designer-workspace-design.md)

1. Trace the selected Designer project workspace and its externally rendered tracker. Capture existing diffs and measure the current layout with representative data before editing.
2. Tighten the workspace and header spacing in the Designer page styles. Reduce padding around the identity, client and next-action row, approval notice and lower sections. Preserve readable text and current control sizes.
3. Tighten the Designer tracker, stage label gaps and workflow card spacing using Designer-specific selectors. In parallel mode, assign page styles and workflow styles to separate owners. The root owner integrates shared spacing rules and checks the combined layout.
4. Run focused Designer and workflow tests, typecheck, production build and git diff --check. Compare before and after heights for the same fixture on desktop and mobile. Check long labels, horizontal overflow, keyboard focus and existing workflow actions.
