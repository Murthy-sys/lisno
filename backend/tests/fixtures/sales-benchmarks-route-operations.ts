const organization = { kind: "non_project", namespace: "organization" } as const;

export const EXPECTED_SALES_BENCHMARK_OPERATIONS = [
  { key: "GET /sales-benchmarks", permission: "sales.benchmarks.read", scope: organization, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /historical-deals", permission: "sales.benchmarks.read", scope: organization, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "POST /historical-deals", permission: "sales.historical_deals.manage", scope: organization, operationClass: "admin", superAdminBehavior: "admin_override", availability: "baseline" },
  { key: "PATCH /historical-deals/:id", permission: "sales.historical_deals.manage", scope: organization, operationClass: "admin", superAdminBehavior: "admin_override", availability: "baseline" },
  { key: "DELETE /historical-deals/:id", permission: "sales.historical_deals.manage", scope: organization, operationClass: "admin", superAdminBehavior: "admin_override", availability: "baseline" }
] as const;

export const EXPECTED_SALES_WORKSPACE_OPERATIONS = [
  { key: "GET /sales-performance", permission: "sales.performance.read", scope: { kind: "non_project", namespace: "organization" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /client/projects/:projectId/sales-feedback", permission: "sales.feedback.respond", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /client/projects/:projectId/sales-feedback", permission: "sales.feedback.respond", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /projects/:projectId/case-study", permission: "sales.cases.manage", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "PUT /projects/:projectId/case-study", permission: "sales.cases.manage", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "PUT /projects/:projectId/case-study/:side", permission: "sales.cases.manage", scope: { kind: "non_project", namespace: "project_workflow" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /case-studies", permission: "sales.cases.library", scope: { kind: "non_project", namespace: "organization" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /leads/:leadId/case-shares", permission: "sales.cases.match", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /leads/:leadId/case-shares/preview", permission: "sales.cases.match", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /leads/:leadId/case-shares", permission: "sales.cases.match", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "POST /leads/:leadId/case-shares/:shareId/revoke", permission: "sales.cases.match", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /leads/:leadId/case-studies", permission: "sales.cases.match", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "PUT /leads/:leadId/case-studies", permission: "sales.cases.match", scope: { kind: "non_project", namespace: "estimation_ownership" }, operationClass: "personal", superAdminBehavior: "deny_personal", availability: "baseline" },
  { key: "GET /case-studies/:id/photos/:side", permission: "sales.cases.photo", scope: { kind: "non_project", namespace: "organization" }, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
] as const;
