const estimationOwnership = { kind: "non_project", namespace: "estimation_ownership" } as const;

export const EXPECTED_LEAD_FLOOR_PLAN_OPERATIONS = [
  { key: "GET /leads/:leadId/floor-plan", permission: "estimation.lead_floor_plan.read", scope: estimationOwnership, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "PUT /leads/:leadId/floor-plan", permission: "estimation.lead_floor_plan.manage", scope: estimationOwnership, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "DELETE /leads/:leadId/floor-plan", permission: "estimation.lead_floor_plan.manage", scope: estimationOwnership, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" }
] as const;
