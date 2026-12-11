import type { QueryClient } from "@tanstack/react-query";
export async function refreshProcurementLifecycle(client: QueryClient) {
  await Promise.all([
    ["signoff-payments"], ["vendor-payment-requests"], ["vendor-payment-checks"],
    ["procurement"], ["work-order-approvals"], ["admin", "purchase-orders"], ["admin", "purchase-order-requests"],
    ["super-admin-dashboard"], ["project-workflow"], ["project-finance"],
    ["vendor", "work"], ["vendor", "purchase-order"], ["execution"], ["vendor-work"],
    ["procurement-lifecycle"], ["procurement-lifecycle-notifications"], ["site-completion"], ["project-manager"],
    ["admin", "project-completion-tasks"], ["admin", "project-completion"], ["finance", "work-orders"], ["finance", "work-order-assessment"],
    ["assigned-projects"], ["project-status"], ["pmc-payments"], ["client", "projects"], ["notifications"]
  ].map((queryKey) => client.invalidateQueries({ queryKey })));
}
