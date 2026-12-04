# Let Clients review submitted drawings independently

## Current behavior

A Client can request changes on Kitchen and still see Approve on Crockery, but saving the latter returns DESIGN_PLAN_NOT_REVIEWABLE. The Client view allows review while the design plan is in changes_requested. The backend drawing review guard in estimate-design.service.ts accepts only ready_for_client for an estimate that is already client_approved. A sibling drawing may still be individually submitted after a change request moves the plan into changes_requested.

## Requirements

- In a published Client design review, allow the Client to approve or request changes on any drawing whose current visible revision is still submitted, even when another drawing has changes requested.
- Keep each drawing's existing decision and history. Returning one drawing must not reset or approve any sibling. Allow the Client to review a corrected drawing once the replacement is submitted.
- Keep Client membership, revision/version checks, transaction and retry protections, draft visibility, and frozen-plan guards. Whole-plan approval and signoff still depend on their existing readiness checks. Limit the change to drawing review and any annotation gate required by that flow. No database migration or UI redesign.

## Acceptance

In a single published review, request changes for Kitchen, approve Crockery, and verify both decisions persist while whole-plan approval remains blocked pending Kitchen. Cover reverse order, an additional change request, submitted replacement review, frozen/read-only cases and unauthorized access. Review existing changes_requested projects without requiring a new round for untouched submitted drawings. No open decisions.
