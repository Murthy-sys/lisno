# Material brands in Configuration and Designer selections

## Goal

Super Admin can configure multiple brands for a material type under one Main Line. At Designer kickoff, the Designer sees the material type, chooses a configured brand, uploads up to two photos, previews the thumbnails and sends that choice to the Client.

## Current behavior

The Main Line Material tab already stores a material type ID and one brand ID on each saved item, together with its description, pack size and MOQ. The selection service resolves those references for the same Main Line. The Designer table currently renders one row and approval per saved item. Multiple saved brands can therefore produce several rows labelled with the same type.

## Configuration and Designer behavior

- In Configuration → Main Line → Material, give each material type its own Brand multi-select dropdown. Show previously linked brands as selected. Super Admin can select several existing brands and use **Add brand** inside the dropdown to enter a new brand. On success, select that brand for the current type and retain the other selections. Reuse an existing matching brand to avoid duplicates.
- Saving applies the selected brands to that type on this Main Line. Deselecting a brand removes its association here and preserves its use on other types and Main Lines. Preserve existing variants, their independently editable details and historical snapshots. Verify selecting two existing brands, adding a third inside the dropdown, saving and reopening, and deselecting a shared brand from only one type.
- Within each project Main Line and room, show one Designer row per material type. Place a Brand dropdown beside the type. Populate it only with brands saved for that type on that Main Line. Preselect a sole eligible brand. With several eligible brands, require an explicit choice before uploading. When one brand has several saved variants, use the saved description or pack size to distinguish the variant.
- Keep Upload photos, the two clickable thumbnails and Send to Client on that row. Associate the draft and image pair with the selected saved item. Switching brands must never carry photos across items. Show existing photos only for the item that owns them.
- Show the chosen type and brand to the Client alongside the photos. The Client chooses one photo. The proposed completion rule is one approved brand per required material type. Other configured brands are alternatives. Preserve historical decisions and submitted snapshots, including older approvals for individual items.

## Data, safeguards and verification

Group by stable type ID within the parent selection. Persist the chosen saved item identity through the existing authenticated selection workflow. Enforce the selected-brand and completion rules on the server, including stale configuration or competing submissions. Use the current saved configuration for editable choices and captured brand/type labels for submitted evidence. If a selection becomes unavailable, require a fresh valid choice before sending.

Verify two brands on one type, different types sharing a brand, the same type on different Main Lines, single-brand and unavailable-brand states, reload after choosing and uploading, brand switching, Client approval and existing history. Scope is the Configuration Material tab and project material selections.

## Decision for approval

The Designer chooses one brand for the entire two-photo pair. A Client decision on that pair satisfies the material type's required selection.
