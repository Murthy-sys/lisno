import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, fireEvent } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { SalesPerformancePage } from "./SalesPerformancePage";

const session = vi.hoisted(() => ({ user: { id: "a", role: "estimator_sales" } }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => session }));
vi.mock("../sales-benchmarks/SalesLossAlerts", () => ({ SalesLossAlerts: () => null }));
const measure = { passed: 0, total: 0, pending: 1, unavailable: 2 };
const report = {
  employees: [{id:"a",name:"Sales A"}], rows: [], asOf:"2026-01-02", from:"2026-01-01", to:"2026-01-02", quarterStart:"2026-01-01",
  totals: { assigned:0, visits:0, estimates:0, estimateValuePaise:0, won:0, wonValuePaise:0, feedback:{count:0},
    health:{green:0, amber:0, red:0, unknown:0},
    process:{firstCall:measure,nextAction:measure,intake:measure,visitToEstimate:measure} }
};
function openReport(role:string) {
  session.user.role = role;
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: report })));
  render(<QueryClientProvider client={new QueryClient()}><SalesPerformancePage /></QueryClientProvider>);
}

it("keeps personal results private and validates incomplete periods", async () => {
  openReport("estimator_sales");
  await screen.findByText("Your results");
  expect(screen.queryByLabelText("Employee")).toBeNull();
  fireEvent.change(screen.getByLabelText("From"), {target:{value:"2026-01-01"}});
  fireEvent.click(screen.getByText("Apply"));
  expect(screen.getByRole("alert").textContent).toContain("both dates");
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("retains the employee filter through a team report refresh", async () => {
  openReport("super_admin");
  await screen.findByText("Team overview");
  const select = screen.getByLabelText("Employee") as HTMLSelectElement;
  fireEvent.change(select, {target:{value:"a"}});
  fireEvent.click(screen.getByText("Apply"));
  await screen.findByText("Team overview");
  expect(select.value).toBe("a");
  expect(String(vi.mocked(fetch).mock.calls.at(-1)?.[0])).toContain("employeeId=a");
});
