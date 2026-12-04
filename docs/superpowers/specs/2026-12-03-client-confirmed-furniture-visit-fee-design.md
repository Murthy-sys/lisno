# Apply the furniture visit fee on Client confirmation

When the Client selects **Need Lisno assistance** and clicks **Acknowledge and request**, record the Client's acceptance of one ₹3,000 furniture measurement visit before applicable GST. Apply it immediately to the existing estimate shown to the Client and staff. This action is initiated and confirmed by the Client. It does not require a Designer to request it, publish a revision, or ask the Client to approve the same fee again.

## Current behavior

New assistance requests can add the fee to a working quotation, but the previous flow leaves it out of the Client-facing amount until a Designer publishes a revision and the Client approves it. The reported project already has an assisted furniture request with no fee recorded in either the draft or the approved quotation.

## Estimate and history

- Record the Client's confirmation and fee atomically. Count one visit per confirmed request, even if multiple rooms are selected or the request is retried.
- Use a server-owned rate and existing tax and rounding rules. Show the fee under **Services** and include it in the updated estimate total. Display the same breakdown in the current summary and quotation document.
- Preserve the original approved quotation and PDF in history. Record the fee as a separate, auditable adjustment to that estimate. Keep unrelated Designer changes subject to their usual approval rules.
- For a prior assistance request without recorded fee acceptance, let the Client acknowledge the displayed fee from Existing Furniture without repeating the measurements or resetting the stage. Apply the same update after that confirmation. Do not infer acceptance from the prior request alone or apply a bulk charge.

## Acceptance

Verify that the Client action immediately updates the estimate, that the displayed total reconciles with the original amount and the visit fee including GST, and that no Designer action is needed. Verify retries, multiple rooms, legacy confirmation, historical PDF integrity, and that unapproved Designer changes cannot become current through fee confirmation.
