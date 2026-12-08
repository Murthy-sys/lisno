# Inspection card styling

## Goal
Restyle the content inside Procurement's Inspection schedule and visits expansion panel using the supplied Inspection Schedule reference and existing Lisno styling. Keep it compact and consistent across its nested expansion panels.

## Current evidence
`frontend/src/features/procurement/lifecycle/InspectionsPanel.tsx` renders an inline schedule form, a plain definition list, recent changes, an always-visible visit history and an action-history disclosure. `lifecycle.css` supplies basic spacing. The outer panel already uses `LifecycleDisclosure` in `LifecycleWorkspace.tsx`.

## Scope and requirements
- Add the reference's concise Inspection Schedule heading and supporting text within the existing panel.
- Arrange interval and assigned Project Manager controls alongside a compact next-inspection/status summary on wide screens; stack them on narrow screens.
- Place Reason underneath, with right-aligned Save and Cancel controls. Cancel resets only unsaved local edits to current saved values; it does not cancel the schedule.
- Show saved interval, owner, next inspection and latest completed visit in a compact summary row, matching the reference's hierarchy.
- Use consistent Lisno colors, typography, borders, padding and disclosure headers for Recent schedule changes, Visit history, and Inspection plan and action history. Show actual counts/empty states, with readable expanded content.
- Reuse existing icons/components and theme tokens. Avoid large gaps, new dependencies and global style changes.
- Preserve current 2/3-day intervals, Project Manager preselection, permissions, pending/error/stale-draft states, evidence links and history pagination.
- The screenshot's dates, person, status and count are illustrative. Render real API values only. Preserve the existing 2,000-character reason limit; any character counter must reflect that actual limit.

## Non-goals
No backend, assignment, scheduling, notification or approval changes. No changes to other Procurement panels, legacy planned-visit controls or the PM inspection recorder.

## Constraints and risks
The working tree contains the previously implemented inspection workflow. Extend those changes without replacing them. Scope styles to the compact Procurement inspection panel so shared forms and legacy views remain unaffected. Moving history into disclosures must preserve keyboard access, target-record navigation and pagination.

## Acceptance and verification
1. Desktop form and summary follow the supplied visual hierarchy with compact spacing; mobile has no horizontal overflow.
2. All nested inspection disclosures share consistent header and content styling and work with keyboard navigation.
3. PM owner, save payload, validation, stale-state protection and displayed API-derived values retain their behavior; Cancel performs no API write.
4. History and attachments remain accessible, including targeted records.
5. Focused rendered interaction tests, frontend typecheck/build and desktop/mobile browser checks pass; report any limitations.

## Open decisions
None. This is a frontend presentation change, with Cancel interpreted as resetting the unsaved form.
