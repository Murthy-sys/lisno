# Save Designer prices directly to the estimate

## Current behavior

The Designer costing popup and full request list show project duration and the full Main Line table. In the costing workspace, Save costing stores a draft. Approve custom cost is a separate action that calculates the selling amount and updates the estimate.

## Proposed behavior

- Remove duration and the full Main Line table from both request views. Keep request context and actions. In the costing workspace, keep the name and inputs for the specific Custom item being priced so the Designer can identify it.
- Let the assigned Designer enter the price and select **Save price** once. Treat that explicit action as approval of the entered cost, applying the existing pricing rules and updating the estimate in one transaction. Preserve component inputs for In-house work.
- Reuse existing authorization, estimate lifecycle, source fingerprint, version and retry checks. Record the approval in costing history and refresh the visible estimate and request state. Validation failures must leave the estimate price unchanged and preserve the Designer's entered values.
- Keep project duration calculations and unrelated estimate workflows intact. No data migration or historical rewrite is needed.

## Acceptance

Verify that both request views omit duration and the Main Line table. Verify that one Save price action updates the matching estimate line and totals and records approval. Cover invalid price, another Designer, a stale source and retry, and confirm In-house pricing still works.
