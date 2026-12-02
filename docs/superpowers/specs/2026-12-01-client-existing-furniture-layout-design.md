# Existing furniture in Client Design Flow

Restyle the existing furniture section in the client's Design Flow expansion panel to follow the supplied reference. The current ExistingFurnitureWorkflow already reads approved project rooms and saves the client's furniture and assistance choices. Continue using that workflow in Client Kick off.

Use a green-tinted bordered disclosure header with a furniture icon, title, short description and a chevron indicating whether the content is expanded. Inside, align labels on the left and controls on the right at desktop widths. Stack labels and controls on narrow screens.

Use clear Yes and No radio controls for both furniture and assistance. When the client has furniture, show a room dropdown with checkboxes and removable chips for selected rooms. Use actual approved project rooms and stable IDs. Support keyboard operation and visible focus for opening the picker, toggling rooms and removing chips. Show the existing ₹3,000 per-visit fee notice when assistance is selected and place Confirm existing furniture beneath it.

Preserve existing validation, submission/version checks, loading and error feedback, and later furniture measurement and review steps. Use the existing project data, fee and workflow rules. Scope the visual changes to the client Design Flow. Verify Yes and No paths, empty room lists, multiple selections, long room names, keyboard operation, mobile rendering, saved values and a regression check for the Designer view.
