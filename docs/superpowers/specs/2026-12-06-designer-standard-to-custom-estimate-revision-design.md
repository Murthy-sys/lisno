# Convert an existing estimate item from Standard to Custom

## Goal and current behavior

In **Design → Add / edit estimate items → Edit existing item**, let the assigned Designer change an approved Standard item to Custom, enter the proposed quantity and unit price, provide the item reason, and submit one priced request through the existing estimate revision approval workflow.

The existing-item editor disables the item type control for the managed approval flow. The shared Custom pricing rules also clear a draft price unless it references a current Custom costing approval. A converted item would therefore stay pending if the existing editor simply exposed the type control.

## Requirements

- Show the existing **Standard** and **Custom** choice for the selected eligible Main Line. After choosing Custom, allow the Designer to enter the quantity and proposed unit price with its unit and tax basis clearly labeled. Keep the reason on the item. Respect its current units, quantity precision, applicable measurement rules, and pricing mode.
- Show why the amount is pending when inputs are missing or the pricing basis is unavailable. With valid inputs, show the proposed amount and use the server-priced existing revision preview as the authority for the old and new amounts and the approver. Saving and resuming the private Edit draft restores the type, quantity, price, and reason. The approved estimate keeps its original item during drafting.
- Submit the conversion as one request in the existing approval flow. The assigned Sales estimator can approve impacts below **0.50%**. Super Admin approval is required at **0.50% or above**. Both require a note. The Client then receives the revised estimate for approval through the existing publication flow. A Designer who submits the conversion cannot approve it themselves.
- The reviewer and Client review must see the exact approved proposal when it advances, including the Custom classification, unit, quantity, and price. Client approval remains the point when the revised amounts become effective for downstream use.

## Pricing and data

- Reuse existing estimate units and pricing rules. Interpret the proposed price as a unit rate before GST for the selected pricing mode. Keep PMC cost, fee, and client-payable calculations on their established basis, with the applicable price label. Compute amounts and routing in integer paise on the server. The Designer provides a proposed price through the scoped revision path.
- Bind the proposed conversion and price to the selected approved line, frozen approval source, assigned Designer, private draft mode, and exact preview and submission versions. Record internal reviewer evidence on the same request and carry its price lineage into the revised Client snapshot. Avoid creating a second Custom costing approval task for this conversion. Ordinary Custom costing outside this approved conversion path retains its existing rules.
- Handle stale quotes, Configuration changes, preview changes, duplicate submissions, and delivery retries through the existing revision and publication controls. Preserve other estimate lines and existing approvals. No data backfill or live migration is in scope.

## Acceptance criteria

- An assigned Designer selects an approved Standard item, switches it to Custom, enters valid quantity and rate, and obtains a priced approval preview in the normal drawer.
- Missing or invalid inputs explain the pending amount and prevent submission. If a Standard row already has a valid amount, the editor displays it under the normal Standard pricing rules.
- A draft can be saved and resumed privately. A direct estimate write or another role cannot use the proposed price to bypass internal or Client review.
- Both routing lanes receive the exact line and price. Return, retry, and Client decisions preserve the previous approved commercial baseline and immutable history. Existing Standard revisions and ordinary Custom costing remain usable.

The price assumption is the current estimator convention of entering a unit rate before GST. The request applies to changing an existing Standard Main Line to Custom.
