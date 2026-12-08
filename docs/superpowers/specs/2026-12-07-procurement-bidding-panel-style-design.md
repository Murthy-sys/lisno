# Compact Bidding & awards panel

## Goal
Match the Procurement Bidding & awards expansion panel to the compact Project coordination header already implemented.

## Current behavior and evidence
`frontend/src/features/procurement/lifecycle/LifecycleWorkspace.tsx` renders Bidding & awards through the shared `LifecycleDisclosure`. It currently uses the generic rectangular disclosure header with a left chevron, as shown in the supplied screenshot. `procurementProjectPage.css` contains the compact Project coordination treatment.

## Requirements and scope
- Apply the same compact header height, typography, spacing, Lisno colors, and border treatment as Project coordination.
- Use an existing appropriate Lisno icon and a right-aligned expansion chevron.
- Keep content neatly inset when expanded, without introducing excess space.
- Scope this treatment to Bidding & awards in the Procurement project page.
- Preserve opening/closing, initial expanded state, deep-link behavior, all content and actions, keyboard operation, and focus visibility.

## Non-goals and impacts
No changes to bidding, awards, permissions, APIs, data, other lifecycle panels, or workflow. No new dependencies or icon library.

## Assumptions and constraints
Reuse the existing panel appearance and icon system. Preserve unrelated work in the dirty workspace. This is a presentation-only change.

## Risks
The disclosure component is shared. Use an explicit styling hook for this panel rather than changing every disclosure. Ensure narrow-screen text wrapping and no clipped focus indicators.

## Acceptance criteria
1. Bidding & awards visually matches the compact Project coordination header.
2. Desktop and mobile layouts have no horizontal overflow or excessive padding.
3. Disclosure keyboard and mouse interaction and existing bidding actions remain unchanged.
4. Other lifecycle panels and role screens retain their presentation and behavior.

## Verification
Run focused lifecycle tests, frontend typecheck, and diff hygiene. Check rendered desktop/mobile disclosure states and keyboard behavior. Report any inability to inspect the live project.

## Open decisions
None.
