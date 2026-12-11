# Budget list icon-only filter control

Status: pending approval.

Goal: On Super Admin `/finance`, show only the existing filter icon for the More filters disclosure, removing its visible text and chevron. Keep other toolbar controls unchanged.

Scope: SuperAdminProjectBudgets disclosure markup and scoped CSS only. Preserve native keyboard expand/collapse, visible focus and an accessible More filters label/tooltip. Announce active extra-filter count through the accessible label without adding visible text. Keep existing lifecycle filter contents and URL behavior intact.

Acceptance: one visible filter icon in a compact usable control, no extra chevron/text; accessible name and keyboard toggling work; expanded content remains reachable; surrounding layout and export unchanged.

Verification: focused rendered interaction/accessibility check and diff check; no backend, dependency or data changes. Preserve previous redesign work.
