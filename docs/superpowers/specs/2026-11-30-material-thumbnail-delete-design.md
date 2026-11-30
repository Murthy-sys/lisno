# Delete a Designer material photo from its thumbnail

## Goal and scope

In Designer material selections, place a delete icon in the top-right corner of each editable uploaded photo. The current screen puts text buttons under More actions. MaterialSelectionDetail already removes photos by option ID and assigns new uploads to empty slots. Reuse those operations and the existing upload button. This is a frontend change.

## Acceptance criteria

- Show a keyboard-accessible delete button on each removable thumbnail with an accessible name identifying its option. Keep image preview and deletion as separate click targets.
- Clicking either icon removes only that option’s photo. The other photo retains its slot. Uploading a replacement fills the vacant slot and restores its preview.
- Respect existing edit permissions, busy states, error reporting and send eligibility. Client and read-only views expose only the permitted preview and review actions.
- Remove the old text buttons. Show More actions only when another action belongs there.

Verify both slot positions, preview clicks, replacement upload and read-only rendering. The main interaction risk is accidentally opening the preview when deleting. The existing two-slot model and API support this behavior. No open product decisions.
