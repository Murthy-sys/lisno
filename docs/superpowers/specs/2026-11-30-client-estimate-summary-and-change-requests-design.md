# Client estimate summary and change requests

## Goal and current behavior

The Client sees their estimate as a read-only summary throughout the project. Today, ClientEstimationWorkspace loads ClientQuotation, which can enable configuration, line edits, basket removals and saves based on editingAllowed. The estimate review toggle and Client project phase toggle use plus/minus indicators. Existing estimate review routes already distinguish approval from a request for changes.

## Client experience

- Display the latest estimate shared with the Client, including its rooms, included items and Client-facing amounts. Before anything has been shared, show the existing waiting state. Staff drafts and internal costing remain private.
- Keep estimate values as display text. Remove Client edit, configure, add, remove and save controls, including alternate entry points for changing tiers and requirements. Staff continue to prepare and revise estimates.
- Offer one **Request changes** action for a shared estimate. The Client describes the change in a note and sees who will receive it. Approval remains available when the current review round permits it. After initial approval the Client can still ask for a revision, including between review rounds.
- Use a downward chevron on collapsed Client estimate expansion panels, turning it upward when expanded. Keep existing headings, keyboard behavior and expanded-state announcements. Scope this visual change to the Client estimate view and its containing estimate disclosure.

## Routing and safeguards

Use the project’s recorded initial Client approval to select the recipient on the server. Before the first approval, route requests to the responsible Sales person. After that approval, route them to the assigned Designer, including when a later quotation is awaiting review. In the gap before a Designer is assigned, retain the request for the incoming Designer and show its waiting status to the Client.

Reuse existing review feedback and staff task delivery where available. Bind a request to the project, estimate and shared revision. Handle stale submissions, retries and concurrent approval without duplicating requests or silently routing one against a different version. A request against an approved estimate preserves the approval and its financial snapshot. Enforce Client read-only access on estimate-value mutation endpoints as well as in the UI.

## Acceptance and scope

Verify Client summary and direct-link access, denied direct edits, and that staff can still edit through their existing screens. Test requests before and after initial approval, before Designer assignment, and on a later review round. Verify staff see the request, the Client sees its status, and the published amounts and prior decisions remain intact. Exercise approval and keyboard expansion on desktop and narrow screens.

This change concerns estimation. Client furniture confirmations, material selections and design approvals retain their own actions. The proposed handling of the Designer assignment gap is the only routing assumption.
