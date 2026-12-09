import { render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it } from "vitest";
import { VendorExecutionSummary } from "./VendorExecutionSummary";

describe("vendor reference summary", () => {
  it("renders authoritative overlapping counts without inventing exclusive totals", async () => {
    const { container } = render(<VendorExecutionSummary summary={{ total: 32, inProgress: 17, acknowledged: 29, scheduled: 26 }} />);
    const summary = screen.getByLabelText("Work summary");
    for (const [label, count] of [["Total Works", "32"], ["In Progress", "17"], ["Acknowledged", "29"], ["Scheduled", "26"]]) {
      expect(within(screen.getByText(label).closest("div")!).getByText(count)).toBeVisible();
    }
    expect(summary.querySelectorAll("dt")).toHaveLength(4);
    expect((await axe.run(container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });
  it("shows absent data as unavailable rather than zero", () => {
    render(<VendorExecutionSummary />);
    expect(screen.getAllByText("Unavailable")).toHaveLength(4);
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });
  it("announces loading without displaying stale values as current", () => {
    render(<VendorExecutionSummary summary={{ total: 4, inProgress: 2, acknowledged: 1, scheduled: 1 }} loading />);
    expect(screen.getByLabelText("Work summary")).toHaveAttribute("aria-busy", "true");
    expect(screen.getAllByText("Loading…")).toHaveLength(4);
    expect(screen.queryByText("4")).not.toBeInTheDocument();
  });
});
