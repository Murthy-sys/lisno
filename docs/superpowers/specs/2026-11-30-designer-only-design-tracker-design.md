# Designer-only design stage tracker

## Goal and scope

Show the design stage timeline and its countdown only on Designer screens. The shared ProjectWorkflowPanel currently shows ProjectWorkflowProgress to several roles. ClientProject places its navigation inside the Design flow section alongside material selections and submitted design reviews.

## Acceptance criteria

- Designers with existing workflow access see the stage names, current stage, countdown and navigation under the existing project eligibility rules.
- Client and other non-Designer project screens omit the tracker, its stage count, countdown and tracker-only placeholder space.
- Keep each role’s authorized workflow actions reachable, including Client kickoff and key collection where applicable. Material photo approval and submitted design review remain accessible from the Client project and their existing deep links.
- Verify Designer, Client and staff views, including a Designer workspace using the shared panel. Check both inline and externally positioned timelines.

## Implementation constraints

This change affects frontend presentation. Use the authenticated role for tracker visibility. Stage navigation currently also selects action content, so hiding the timeline must preserve access to those actions. The Client Design flow section also contains review tools and remains their container. Existing workflow data, permissions and decisions continue to govern access. There are no open product decisions.
