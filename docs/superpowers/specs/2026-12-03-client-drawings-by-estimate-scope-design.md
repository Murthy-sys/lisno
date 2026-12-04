# Show uploaded 2D and 3D drawings together by estimate scope

## Goal and current behavior

In the Client’s Design Review section, after the Designer submits the drawings for Client review, group extracted drawings by the room and section they cover. Show the 2D and 3D images next to each other. Today ClientEstimateDrawings groups published drawings by room and section and has a Miscellaneous area. It does not pair images by the layout type of their source upload.

## Requirements

- Show room and section groups only for scope backed by included estimate items. Use verified room, section and item IDs from the estimate from the estimate associated with the published review. Never infer a match from a title alone.
- Within each group, show 2D and 3D images in adjacent columns when space allows, and stack those columns in order at narrow widths. Use the originating upload’s saved layout type. Preserve multiple drawings of either type and give images without a recorded type a clear place for review.
- Show drawings without a valid included estimate match in Miscellaneous. For a Kitchen-only estimate, only Kitchen should appear as an estimated room. Drawings for other rooms should remain visible in Miscellaneous with the existing Client preview and review actions as applicable.
- Use only drawings the Client is already authorized to see in the published review round. Carry the saved layout classification through the Client response if absent. Keep private drafts, unrelated or hidden estimate details, and Designer editing controls out of the Client display. Keep Client review and approval actions intact.

## Acceptance

Verify a Kitchen-only estimate with 2D and 3D images, an excluded room, an excluded item in Kitchen, a missing layout counterpart, multiple images and a legacy upload without a layout type. Verify that a drawing appears only once, narrow layouts retain previews, and private drafts stay private. Scope is the Client’s Design Review section. Assume the saved 3D layout classification identifies the rendered images for this view. No open decisions.
