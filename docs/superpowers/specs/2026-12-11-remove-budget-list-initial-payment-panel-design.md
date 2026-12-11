# Remove initial-payment confirmations from Project Budgets list

Status: pending approval.

## Goal and recommendation
Remove the separate Initial payment confirmations expansion from Super Admin `/finance` to keep the budget list focused. Keep normal per-receipt Finance verification in project details.

## Evidence
SuperAdminProjectBudgets mounts DesignPaymentConfirmations below pagination. This is a separate `confirm_initial_payment` workflow action, not receipt ledger verification. DesignPaymentConfirmations.tsx documents that workflow versions2/3 use optional initial-payment recording; older workflows can start Internal Kick off countdown from it. ProjectInitialPaymentStatus already offers a project-specific confirmation path. Therefore remove only the redundant portfolio placement, not the underlying action/history or legacy workflow gate.

## Scope
Remove the list-page expansion and unused import/styles where exclusive to this mount. Preserve per-project initial-payment status/action, Finance Head presentation, all receipt verification and historical records. Verify the legacy project-specific path remains reachable before implementation; do not remove the sole route to a required action. No backend or financial rule changes.

## Acceptance
- Super Admin `/finance` ends with budget list/pagination without Initial payment confirmations.
- View Details and existing project receipt verification remain available.
- Legacy initial-payment workflow action stays accessible through its existing project workflow UI; no automatic confirmation or altered deadlines.
- Focused list/Finance and initial-payment component tests, typecheck and relevant rendered check pass.

## Risks and non-goals
Initial-payment workflow confirmation and receipt verification are distinct. This change intentionally removes only portfolio clutter, not legacy behavior. Preserve current list redesign and unrelated dirty work. No data migration, approval, deployment or commit.
