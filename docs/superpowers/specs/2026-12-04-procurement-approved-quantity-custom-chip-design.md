# Lock approved Procurement quantity and identify Custom items

## Current behavior

The basket mode editor allows Procurement to type a calculation quantity, and the Approved scope table can display that calculation quantity in place of the approved quantity. Purchase-order preparation also exposes the quantity through a second editor backed by the same preview and save service. The basket BOQ already takes its quantity from the approved source.

Estimation records Custom as `customizationType: "custom"`. The Procurement basket projections currently carry source lineage and mode but do not expose that classification. Main baskets cards represent baskets or execution subsets, while Approved scope shows individual items.

## Requested behavior

- Display the approved quantity and its unit as read-only in Approved scope and the existing Procurement mode editors. Preview and save a mode with the quantity from the same approved source line. Retain the request shape for existing callers and validate any supplied quantity against the current approved value on the server, accepting equivalent decimals within the existing unit precision.
- When an existing mode choice has a different quantity, show that it needs reconfirmation at the approved quantity before it can be used for new dispatch. The mode editor opens with the approved value and uses the normal preview and save flow to reconfirm. Preserve issued work and recorded history. A missing or invalid approved quantity blocks calculation with an actionable message.
- Put a **Custom** chip beside each explicitly Custom item in Approved scope. On the Main baskets overview shown in the second screenshot, use a compact **1 Custom item** or **N Custom items** chip for the approved items represented by that card or list row. Count each relevant line by its stable approved source key within its execution subset. Standard lines and records without explicit Custom classification get no chip.

## Boundaries and acceptance

Use the existing Procurement source selection and monetary calculations. Approved client prices and quantities stay in the approved snapshot. Separate internal cost controls, vendor quotes and fulfilment quantities are outside this change. Carry Custom as additive display metadata without changing approval or tender digest inputs. Keep existing authorization, version checks, idempotent retries and dispatch checks.

Verify read-only quantity in both Procurement editors, normal preview and save with a fractional approved quantity, rejected mismatches at both service entry points, reconfirmation of an older mismatched decision, and BOQ readiness protection. Verify mixed Custom and Standard lines, a basket split across modes, the Main baskets card and list views, and that existing commercial amounts and history are preserved. No schema or data migration is required.
