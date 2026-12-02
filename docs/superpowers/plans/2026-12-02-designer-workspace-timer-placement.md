# Move Design and stage timers in the Designer workspace

[Approved specification](../specs/2026-12-02-designer-workspace-timer-placement-design.md)

1. Move the existing Design Workdays and overall countdown component immediately below the workspace heading and above the workflow. Preserve its data, refresh and lifecycle behavior.
2. In the Designer progress header, place the active stage title and stage countdown together beside the Project workflow heading. Let them wrap on narrow screens. Keep other presentations and stage selection behavior intact.
3. Verify one overall timer and one active-stage timer, placement, the transition from Internal Kick off to Key Collection, and responsive rendering. Run focused frontend tests, typecheck, desktop and mobile browser checks, and `git diff --check`.

The frontend slice owns the Designer workspace, progress presentation, and related styles and tests. No API or backend changes are needed.
