# Open Designer custom costing in a popup

The Designer Dashboard currently renders the actionable Custom item costing section inline. The header's Custom item costing button opens the full queue page.

- Remove the inline costing section from the Dashboard. Open that same actionable queue in a popup when the Designer clicks **Custom item costing** in the header.
- Reuse the existing dialog and queue components. Keep the request count on the header button and preserve Accept, Decline, Open costing, and View all costing requests. Explicit navigation from the popup closes it. Existing full queue and detail routes stay accessible.
- Preserve Designer-only permissions and actor-scoped data. Opening or closing the popup does not change a request. Support Escape, close button, keyboard focus restoration, scrolling, and a narrow screen.

Verify that the Dashboard starts without the queue or popup, the header button opens it, closing returns focus, and existing costing actions and links still work.
