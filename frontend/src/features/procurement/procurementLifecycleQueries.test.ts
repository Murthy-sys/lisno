import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { refreshPmcPayments } from "../pmc-payments/pmcPaymentApi";
import { refreshProcurementLifecycle } from "./procurementLifecycleQueries";

describe("award payment cache refresh", () => {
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
