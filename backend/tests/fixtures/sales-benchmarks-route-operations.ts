const organization = { kind: "non_project", namespace: "organization" } as const;

export const EXPECTED_SALES_BENCHMARK_OPERATIONS = [
  { key: "GET /sales-benchmarks", permission: "sales.benchmarks.read", scope: organization, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "GET /historical-deals", permission: "sales.benchmarks.read", scope: organization, operationClass: "read", superAdminBehavior: "global_read", availability: "baseline" },
  { key: "POST /historical-deals", permission: "sales.historical_deals.manage", scope: organization, operationClass: "admin", superAdminBehavior: "admin_override", availability: "baseline" },
  { key: "PATCH /historical-deals/:id", permission: "sales.historical_deals.manage", scope: organization, operationClass: "admin", superAdminBehavior: "admin_override", availability: "baseline" },
  { key: "DELETE /historical-deals/:id", permission: "sales.historical_deals.manage", scope: organization, operationClass: "admin", superAdminBehavior: "admin_override", availability: "baseline" }
] as const;
