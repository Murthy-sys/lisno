import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { KpiPanel } from "./KpiPanel";
const requested = vi.hoisted(() => vi.fn());
vi.mock("../../features/designer/designerApi", () => ({
  reviewPeriod: (offset:number) => String(offset),
  kpiQueryOptions: (id:string, period:string) => ({queryKey:["test-kpi",id,period],queryFn: async()=> {requested(id,period); return {score:37,components:[]};}})
}));
vi.mock("./KpiBreakdown", () => ({KpiBreakdown:()=> <p>Performance breakdown content</p>}));
describe("KPI presentation isolation",()=> {
  it.each([undefined,"procurement"] as const)("preserves period and disclosure for %s presentation",async presentation=> {
    requested.mockClear();
    render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><KpiPanel userId="fixture-buyer" presentation={presentation}/></QueryClientProvider>);
    const user=userEvent.setup();
    const show=await screen.findByRole("button",{name:"Show breakdown"});
    await user.click(show);
    expect(screen.getByText("Performance breakdown content")).toBeVisible();
    await user.click(screen.getByLabelText("Reporting period"));
    await user.click(screen.getByRole("option",{name:"Previous month"}));
    await screen.findByRole("button",{name:"Hide breakdown"});
    expect(requested).toHaveBeenCalledWith("fixture-buyer","-1");
    const progress=screen.queryByRole("progressbar",{name:"Performance score out of 100"});
    if(presentation) expect(progress).toHaveAttribute("value","37"); else expect(progress).not.toBeInTheDocument();
  });
});
