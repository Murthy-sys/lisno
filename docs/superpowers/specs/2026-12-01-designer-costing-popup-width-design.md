# Widen the Designer costing popup

The Designer's Custom item costing popup uses the shared dialog width. The Main Lines table sets its Quantity column to 1% and allows words to break anywhere. The screenshot shows the header wrapping vertically.

Use approximately half the viewport width for this popup on desktop, with a responsive near-full-width layout on narrower screens. Keep the popup within the viewport and retain its scrolling behavior. Size the Quantity column to fit its heading and right-aligned values on one line. Let long Main Line names wrap. Scope the dialog sizing to this popup and keep the existing fields and actions. Backend, estimate data and unrelated dialogs are outside this change.

Verify the desktop width, mobile fit, single-line Quantity header and keyboard dismissal using the existing popup.
