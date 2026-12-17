import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { SalesBonusLedger } from "./SalesBonusLedger";
it("separates project feedback from money and preserves unresolved evidence", () => {
  const m = { passed: 0, total: 0, pending: 0, unavailable: 1, latestAt: null, pointsBps: null };
  const at = "2026-12-08T12:00:00Z";
  render(
    <SalesBonusLedger
      rows={[
        {
          name: "Kitchen",
          projectId: "p",
          leadId: "l",
          wonAt: at,
          agreement: null,
          bookingAdvance: "unavailable",
          ownership: "reassigned",
          design: null,
          designStatus: "unmet",
          feedback: { average: 4, eligibilityBps: 7500, id: "p", at },
          process: { firstCall: m, intake: m, nextAction: m, visitToEstimate: m },
        },
      ]}
    />,
  );
  screen.getByText(/Reassigned/).click();
  expect(screen.getByText(/75% of component/)).toBeTruthy();
  expect(screen.getByText(/Verified points unavailable/)).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});
