# Expandable material selections

## Goal and scope

The Client and Designer screens currently render the entire material selections table beneath a static heading. Give the whole section one expandable header in both views. This frontend change concerns the section containing the photo options and actions.

## Interaction and acceptance

- Start collapsed on ordinary page entry. Use the existing section title as a keyboard-operable toggle, with a visible expansion indicator and an accessible expanded state. Keep the Client pending count visible in the header when available.
- Expanding reveals the table and existing role-specific actions, including Add Main Line and uploads for Designers and photo selection and approval for Clients. Collapsing hides the content and removes its controls from keyboard navigation.
- Preserve the selected photo, in-progress operations and drafts across collapse and reopen. Background refreshes respect the user's current expansion choice.
- A link to the section or a specific material opens the panel and focuses the intended destination after it is visible. This also applies to links opened before data arrives.

## Verification

Exercise pointer and keyboard toggling, focus, section and item links, and collapse/reopen during photo selection in both role views. Check narrow and wide layouts. Keep existing availability, permission, error and read-only behavior. The initial collapsed state is the proposed default; no API or data changes are required.
