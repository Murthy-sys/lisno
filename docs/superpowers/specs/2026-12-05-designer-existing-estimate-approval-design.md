# Approval for Designer edits to existing estimate items

## Goal

From **Design → Add / edit estimate items → Edit existing item**, let the assigned primary Designer select an item from the project’s current Client-approved estimate, edit its saved values, enter a reason, and submit the proposed change. Route it to the appropriate internal approver and then request Client approval for the revised estimate.

## Current behavior

- The Designer drawer already has **Add new item**, **Edit existing item**, and a change reason. Its estimate workspace can show existing lines, and the current Sales request submits a line ID, reason, and estimate version. It lets the assigned Sales estimator prepare the revision. The request carries no priced Designer proposal, percentage-based routing, or approval note.
- The quotation workflow already records immutable Client-approved snapshots, validates project and estimate versions, and publishes a revised quotation for Client review. The new flow can reuse that foundation and the existing Designer editor.

## User workflow

1. Choosing **Edit existing item** loads the included lines from the project’s current approved estimate. Show existing item names and rooms, and prefill the selected line’s editable saved values. Use the existing pricing and validation rules. Show the selected line’s original and proposed amount, the original and proposed estimate totals, and the change percentage before submission.
2. Require a nonblank reason describing what changed and why. **Submit for approval** saves a proposal for one existing line and creates one in-app task for the required role. Show the current status to the Designer. Keep the **Add new item** entry and flow as they are.
3. Route changes below **0.50%** to the assigned Sales estimator. Route changes above **0.50%** to a Super Admin. **Exactly 0.50% goes to Super Admin** because the requested Sales authority is strictly below 0.50%. The reviewer sees the original and proposed values and the Designer’s reason. Require an approval note. A reviewer can return the request with a note for the Designer to revise and resubmit.
4. Internal approval applies the exact reviewed values to a revised estimate and starts the existing Client quotation review. The Client sees the revised estimate and approves it through the current Client approval flow. The previous approved estimate remains the Client-approved baseline until that decision succeeds. If the Client requests changes, the next modified proposal goes through internal approval again.

## Pricing and authority

- Measure the absolute net impact on the whole project estimate, so decreases and increases use the same rule. Use the existing authoritative pre-GST estimate subtotal as the denominator and compare the original and proposed pre-GST subtotals in integer paise. Compare against 50 basis points before display rounding. A rounding edge cannot change the approval role.
- A valid non-financial edit on a positive baseline has 0% impact and goes to Sales. If the approved subtotal is zero, a positive proposed subtotal goes to Super Admin and the UI explains why a percentage is unavailable. A change with unchanged saved fields cannot be submitted.
- The backend computes and persists the proposal and route. It checks the Designer’s assignment, the Sales estimator’s assignment and estimate ownership, and the Super Admin’s operation permission. Only the selected reviewer role can decide the request. Client approval uses the linked Client or the existing authorized proof flow.
- Preserve the approved quotation, issued records, and downstream financial baseline while the change is pending. Internal approval updates the working revision and Client review snapshot. Downstream use of newly approved figures follows the existing Client approval rules.

## Data, UX and recovery

- Reuse the estimate-line editor, the current workflow task surfaces, and the Client quotation review. Extend the existing revision lineage with the project, estimate, stable line ID, approved review-round ID and version, proposal values, computed amounts, route, and reviewer decision evidence. Store the Designer reason, reviewer note, actor IDs, and decision timestamps in the audit history with role-scoped visibility.
- Allow one unresolved revision proposal per estimate. Submission, review, and publication enforce source and request versions and use the existing transaction and idempotency patterns. If a source, assignment, or price changes so the reviewed proposal cannot be published exactly, require a fresh review. Refresh the affected estimate, Designer, reviewer, and Client queries after successful transitions.
- Keep customer delivery on the existing quotation publication path. A delivery failure retains the exact published review round and supports retry without a second task, decision, or snapshot. A returned or stale request shows why and gives the Designer a route back to the editor.
- Scope covers existing included items in the workflow v3 Designer drawer. Keep existing estimate edit locks, authorization for published and issued work, pricing rules, and historical approval records. Stored prior requests remain readable under their existing rules. No historical backfill is in scope.

## Acceptance criteria

- The Designer opens the existing-item editor with approved saved values, changes one eligible line, enters a reason, and sees the server-calculated impact and task status. Other lines and the add-new-item flow retain current behavior.
- A change just below 0.50% routes to assigned Sales. Exactly 0.50% and a change just above it route to Super Admin, for both increases and decreases. Use unequal estimates to verify that each project’s own approved subtotal is used.
- Missing reasons or approval notes, unchanged proposals, unauthorized users, stale versions, and duplicate concurrent decisions cannot advance the request.
- Successful internal approval creates one revised Client review with exactly the approved amounts. The original Client-approved figures remain active until Client approval, and the new figures take effect through the regular approval path. Client change requests and delivery retries preserve decision history and prevent duplicate review rounds.
- The Designer can use the selection, reason, and review controls with keyboard navigation, and the pending, returned, stale, empty and error states communicate the available action.

The threshold tie, whole-estimate pre-GST comparison, and single-line request are proposed defaults for approval in this specification.
