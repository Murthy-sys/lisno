# Designer material type and two-attachment upload

The Designer needs one row per saved material item, identified by the Type of material selected in the Main Line’s Material tab. The panel currently prints the Main Line name separately. MaterialSelectionDetail takes an older two-option rendering path when the response lacks material rows and its preparation mode is not material_rows. That layout matches the screenshot. The live project response has not been inspected.

| Material type | Upload photos | Uploaded images | Action |
| --- | --- | --- | --- |
| Laminate | Upload photos | Two clickable thumbnails | Send to Client |

Use the linked Main Line ID and saved material item ID. Resolve the type label from current Configuration for editable work and the submitted snapshot for historical evidence. Show the type as the row heading. Omit the standalone Main Line name and description from the requested Designer table. Preserve Main Line and room identity internally. If a type is missing, identify the missing configuration explicitly.

One file picker per editable row accepts one or two supported images. Two selected files populate the two slots in selection order. A single file fills the first empty slot. Preserve the existing replacement capability with an explicit slot choice when needed. Reject more than two files before writing. Sequence writes using the returned row version. If the second upload fails, retain the first thumbnail and retry the failed upload. Each thumbnail opens its own image. Enable the row’s Send to Client action once both images are saved and publication is allowed.

Verify through the Designer kickoff entry with the screenshot-shaped older response and the current row response. Trace editable legacy data to the current row-capable API; surface an actionable compatibility error if the running API cannot support the operation. Preserve submitted legacy decisions and Client choice semantics. Test two different saved types, simultaneous selection of two attachments, partial failure, row-specific send, preview and narrow-screen layout. No open product decisions.
