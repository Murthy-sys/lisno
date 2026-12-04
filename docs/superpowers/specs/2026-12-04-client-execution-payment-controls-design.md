# Client Execution payment controls

The client should be able to recognize and use the payment fields in the Execution card as easily as the fields in the Initiate Project side panel. `SignoffPaymentPanel.tsx` currently renders native amount, date, reference and file inputs. The supplied screenshot shows those fields blending into the card while the shared payment-mode dropdown has a visible outline.

Use the shared `Field` and `Input` components from Initiate Project for the amount and transaction reference, and wrap the existing payment-mode `Select` in `Field` so its label aligns with the other controls. Reuse the side panel's date picker for Payment date. The side panel has no file picker, so use the shared `FileInput` for Transaction screenshot. Keep the selected filename visible within the available width.

Scope is the Client Execution payment form. Existing payment options, amount and receipt validation, accepted file types, receipt submission, Finance verification, totals and history retain their behavior. Keep Payment date required, submit its existing `YYYY-MM-DD` value and clear it after successful submission with the other fields. Reusing a picker with a calendar trigger requires explicit required-date handling because the trigger is a button. No API or data changes are needed. There are no open product decisions.

Acceptance criteria:

- Empty controls have the side panel's visible borders, label spacing and focus treatment. The calendar opens fully within the Execution view and works with the keyboard.
- Selecting a file displays its name. At mobile and desktop widths, controls remain readable and long filenames fit within the form.
- A missing date blocks submission with accessible feedback. A selected date reaches the existing receipt submission flow and clears after success. Verify with the focused payment form tests and rendered desktop and mobile checks using fixture data.
