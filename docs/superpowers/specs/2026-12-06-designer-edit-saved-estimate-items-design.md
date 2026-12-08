# Edit all saved estimate items in Design

## Goal and current behavior

In **Design → Add / edit estimate items → Edit existing item**, the Designer can find all items saved in the shared estimate and open the correct room instance. The editor shows the saved item type, pricing mode, and tier, and supports changes using the existing private draft and estimate approval workflow.

The picker currently intersects the rendered included rows with the approved baseline. Saved rows outside that intersection are absent, including excluded saved rows and some saved records that cannot be rendered through current Configuration. The managed editor also limits the type control to Standard-to-Custom conversion. Pricing mode and tier availability depend on estimate capabilities and the selected line's Configuration.

## Requirements

- Populate **Existing item** from saved shared estimate records by stable line ID. Include saved Standard and Custom rows, distinguish room instances with the same name, and keep saved rows with missing Configuration recognizable. Show each selected line's saved values before editing. Mark excluded or unavailable saved rows clearly, with an explanation and the action permitted for that state. Keep unsubmitted private Add drafts outside the shared item list. The system-managed furniture measurement fee stays in Services.
- Let the assigned Designer switch supported configured rows from **Standard to Custom** and **Custom to Standard**, switch **PMC on or off**, and choose from the tiers configured for that item and mode. Use the existing tier names **Signature, Premium, and Functional**. **Standard** is the item type. Explain missing or incompatible pricing rules inline. A required item can be edited while its existing inclusion rule still applies.
- Switching to Standard uses its current Configuration price. Switching to Custom, or changing a priced Custom item's quantity, mode, tier, or rate, builds a new priced proposal when its earlier evidence no longer applies. Keep the existing pre-GST rate basis by mode, quantity and measurement rules, precision, GST and PMC calculations. Show why an amount is pending when the selected setup cannot be priced.
- Keep the reason on the selected line. Save and resume its Edit draft privately, independently of any Add draft. Before submission, preview the server-calculated effect on the same line and estimate. A change to the inputs invalidates that preview.
- Keep the same approval sequence for a priced item change. Below **0.50%** goes to the assigned Sales estimator and **0.50% or above** goes to Super Admin. Require the reviewer note, then request Client approval of the exact reviewed revision. Keep the previous Client-approved estimate active until Client approval.

## Data and compatibility

Use the shared estimate for the saved-item inventory and the immutable approved source for pricing impact and approval lineage. A saved row outside the approved scope can be shown and privately prepared. Preserve the existing rules for submitting it as new or re-included scope. Visibility alone must never include an excluded row or publish an unapproved one. Keep other lines' draft and approved values, pricing mode eligibility and permissions, locks on issued work, required furniture and design steps, and approval evidence intact. No migration is required.

The editor must distinguish a real quotation lock, a stale revision, a missing price, and an unavailable option from an empty picker. A line with no compatible pricing keeps its saved values visible and cannot advance to review until it is valid.

## Acceptance criteria

- A shared estimate with saved Standard and Custom lines in multiple rooms lists all saved item records with their saved identities and values, even if the current catalogue no longer exposes one of them. The system fee and private Add drafts do not appear as editable existing items.
- A Designer can use the normal edit flow to switch both item types, switch both PMC directions where configured, select each available tier, and save or resume the private draft. A saved Custom rate is preserved where its evidence still applies.
- Scope, input, and permission failures stop unsafe submission with an explanation. Approved figures, thresholds, notes, and Client review remain consistent across both reviewer roles and after retries.

The tier requirement uses the three tiers shown in the current estimator. The request does not introduce a separate Standard tier.
