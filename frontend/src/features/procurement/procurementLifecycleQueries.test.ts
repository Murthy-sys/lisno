import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { projectFinanceKeys } from "../finance/projectFinanceApi";
import { dashboardKeys } from "../admin/dashboard/superAdminDashboardApi";
import { refreshPmcPayments } from "../pmc-payments/pmcPaymentApi";
import { refreshProcurementLifecycle } from "./procurementLifecycleQueries";

describe("award payment cache refresh", () => {
  it("refreshes vendor expenses across project detail, portfolio and dashboard periods", async () => {
    const client = new QueryClient();
    const keys = [projectFinanceKeys.bucket("project-a"), projectFinanceKeys.bucket("project-b"),
      projectFinanceKeys.projects, dashboardKeys.overview(7), dashboardKeys.overview(30)];
    for (const key of keys) client.setQueryData(key, { recordedCostPaise: 12000 });
    await refreshProcurementLifecycle(client);
    for (const key of keys) expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    client.clear();
  });

  it.each([refreshPmcPayments, refreshProcurementLifecycle])("invalidates project payment eligibility after an award lifecycle change (%s)", async refresh => {
    const client = new QueryClient();
    const first = ["signoff-payments", "project-a", "client-a", "client"];
    const second = ["signoff-payments", "project-b", "finance-a", "finance_head"];
    client.setQueryData(first, { eligibility: { availableToSubmitPaise: 12000 } });
    client.setQueryData(second, { eligibility: { availableToSubmitPaise: 97000 } });
    client.setQueryData(["unrelated"], { value: true });
    await refresh(client);
    expect(client.getQueryState(first)?.isInvalidated).toBe(true);
    expect(client.getQueryState(second)?.isInvalidated).toBe(true);
    expect(client.getQueryState(["unrelated"])?.isInvalidated).toBe(false);
    client.clear();
  });
});
