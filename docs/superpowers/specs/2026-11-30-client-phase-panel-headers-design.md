# Client project phase panel headers

## Goal and scope

Apply the reference's stacked header layout to the three top-level panels on the Client project screen. Each header has a leading icon tile, a bold title with one short client-facing subtitle underneath, and a trailing chevron. Use existing Lisno typography, a flat surface and a clear outline around each panel. Carry the phase accent in the icon tile and border. Keep nested disclosures and other roles outside this visual change.

| Panel | Icon subject | Subtitle |
| --- | --- | --- |
| Estimation | Calculator | Review your quotation and pricing |
| Design flow | Connected stages | Review designs and material selections |
| Execution | Project progress | Follow work progress and delivery |

## Current behavior and constraints

ClientProject renders all three sections through ClientProjectPhasePanel. The component uses a heading containing a button, retains mounted children on collapse, and exposes the toggle after initial estimate approval. Design flow defaults open and can reopen for an incoming project link. Extend this component and its client-specific styles. The interaction and data contracts stay intact. No product decision is outstanding.

## Acceptance

- All three headers align in a single vertical stack, with distinct subdued icon accents, consistent spacing and readable title/subtitle hierarchy. The full header toggles the panel. Show exactly one chevron pointing down when collapsed and up when expanded.
- On narrow screens the subtitle can wrap while the icon and chevron stay aligned and visible. Verify keyboard focus and toggling with Enter and Space. Decorative icons are hidden from screen readers.
- Preserve the existing initial approval layout, open defaults, deep links and in-progress form values. Check for duplicate chevrons from shared expansion-panel styles.
- Verify the three headers in collapsed and expanded states in a rendered desktop and mobile client view and run focused Client project regression tests.
