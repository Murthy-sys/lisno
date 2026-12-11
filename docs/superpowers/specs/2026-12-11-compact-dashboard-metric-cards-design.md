# Compact dashboard metric cards

## Goal
Reduce the height and visual bulk of the five Super Admin dashboard summary cards shown in the user's screenshot.

## Evidence
The scoped dashboard stylesheet uses 42px icon tiles, 30px values, 16px top padding, 42px sparkline height and a separate History row. These combine with heading/context spacing to produce unnecessarily tall cards.

## Scope and requirements
- Limit changes to the five headline cards and their responsive styles.
- Target approximately25–30% less collapsed height at the same desktop viewport/zoom, without fixed heights that clip content.
- Use approximately10px card padding,30–32px icon tiles with20–22px icons,24px main values, and30px sparkline plots. Retain readable12px headings and existing small context text.
- Tighten heading/context margins, inter-card gaps and History-row padding. Keep real-data graphs, history-building context, metric labels and all controls.
- Preserve Lisno colors, all counts/calculations, history semantics, card links, keyboard focus and expandable exact-value tables.
- Preserve responsive reflow; allow headings/context to wrap and expanded History to grow naturally.

## Non-goals and impacts
No backend, API, persistence, dependency, navigation or other dashboard-panel changes. CSS-only implementation is preferred; adjust markup only if needed to remove layout-induced wasted space.

## Risks and verification
Avoid clipping long labels, larger counts and graph context at narrow widths. Compare before/after card height at equal viewport settings and inspect desktop/mobile single-point, populated and expanded-History states. Run frontend typecheck, relevant existing card tests and git diff --check; verify keyboard History and card links in the rendered UI.

## Acceptance criteria
1. All five collapsed cards are visibly shorter, approximately25–30% on desktop.
2. Counts, icons, graphs and History controls remain readable and unclipped at desktop/tablet/mobile widths.
3. History expansion and card navigation remain functional; no data or unrelated styling changes.

## Assumptions and approval boundary
Smaller means reduced height and inner spacing while retaining five columns on wide screens. No open decisions. Specification only; task plan follows approval under AGENTS.md.
