# Client material selection table

## Goal and current behavior

The Client material selection table currently offers Approve and Request changes on eligible pending rows. Request changes opens a reason field and a Send request button. The Client needs only to choose a photo and approve it.

## Client experience and acceptance criteria

- Use the columns **Material type**, **Brand**, **Photo options** and **Action**. For a submitted material pair, show its recorded type and brand once. Present the two thumbnails side by side, each with a radio button. Opening a photo previews it. Selecting a radio chooses one option for that row.
- Make **Approve** the sole Client decision action. Enable it once the Client chooses a photo and the existing approval checks pass. Remove the Request changes button and its reason form from the Client material table, including when the API lists that permission.
- Omit the Details and More actions disclosures, repeated descriptions, pack sizes and MOQ from the Client rows. For completed decisions, identify the chosen photo and show the status. Render controls according to existing permissions and read-only state.
- Support older submitted pairs, including pairs with different materials and image-only options. Associate any distinct recorded labels with the corresponding photo. Keep missing or failed images distinguishable and preserve existing approval safeguards.
- Match the Designer table’s spacing and responsive treatment. Verify keyboard selection, preview, approval and read-only rendering. Check that a pending row displays only its permitted approval action and that past decisions retain their recorded status.

## Scope and assumptions

This is a Client-facing presentation change. Reuse existing submitted snapshots, image access and decision endpoints. The Designer workflow and stored decision history are outside scope. The primary risk is attributing a photo or approval to the wrong row. Keep the existing selection, round and option IDs throughout. No open product decisions.
