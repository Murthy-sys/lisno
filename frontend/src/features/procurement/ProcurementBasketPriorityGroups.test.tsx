import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { createProcurementGroupFixture } from "../../test/fixtures/enterpriseProcurementData";
import { initialProcurementPriorityView, ProcurementBasketPriorityGroups } from "./ProcurementBasketPriorityGroups";
import type { ProcurementBasketPriorityGroup } from "./procurementBasketApi";

function Harness({ groups, onOpen = vi.fn() }: { groups: ProcurementBasketPriorityGroup[]; onOpen?: (id: string) => void }) {
  const [preferences, setPreferences] = useState(initialProcurementPriorityView);
  return <div className="procurement-basket"><ProcurementBasketPriorityGroups groups={groups} preferences={preferences} onPreferencesChange={setPreferences} onOpen={onOpen} /></div>;
}
const panel = (priority: string) => screen.getByRole("button", { name: new RegExp(`^${priority} \\d`) });

describe("Procurement Main Line priority panels", () => {
  it("opens the first group, supports multiple keyboard disclosures, and keeps mixed-basket rows separate", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const view = render(<Harness groups={createProcurementGroupFixture().list.priorityGroups!} onOpen={onOpen} />);
    expect(panel("P1")).toHaveAttribute("aria-expanded", "true");
    expect(panel("P2")).toHaveAttribute("aria-expanded", "false");
    expect(panel("P3")).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("table", { name: "P1 Main Lines" })).toHaveTextContent("Standard POP finish");
    expect(screen.queryByRole("table", { name: "P2 Main Lines" })).not.toBeInTheDocument();
    panel("P2").focus(); await user.keyboard("{Enter}");
    expect(screen.getByRole("table", { name: "P2 Main Lines" })).toHaveTextContent("Special cove finish");
    expect(panel("P1")).toHaveAttribute("aria-expanded", "true");
    await user.click(within(screen.getByRole("table", { name: "P2 Main Lines" })).getByRole("button", { name: /Open basket POP/ }));
    expect(onOpen).toHaveBeenCalledWith("basket-mixed");
    expect((await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });

  it("finds names, rooms and basket context in closed panels without replacing manual expansion state", async () => {
    const user = userEvent.setup();
    render(<Harness groups={createProcurementGroupFixture().list.priorityGroups!} />);
    await user.click(panel("P1"));
    const search = screen.getByRole("searchbox", { name: "Search Main Lines" });
    await user.type(search, "In-house ceiling trim");
    expect(screen.getByRole("table", { name: "P3 Main Lines" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("1 matching item");
    await user.clear(search); await user.type(search, "Bedroom");
    expect(screen.getByRole("table", { name: "P1 Main Lines" })).toBeVisible();
    expect(screen.getByRole("table", { name: "P3 Main Lines" })).toBeVisible();
    await user.clear(search); await user.type(search, "Ceiling finishes");
    expect(screen.getByRole("table", { name: "P2 Main Lines" })).toBeVisible();
    await user.clear(search);
    expect(panel("P1")).toHaveAttribute("aria-expanded", "false");
    expect(panel("P3")).toHaveAttribute("aria-expanded", "false");
    await user.type(search, "No such Main Line");
    expect(screen.getByText("No Main Lines match your search.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(search).toHaveValue(""); expect(search).toHaveFocus();
  });

  it("shows all unresolved reasons and retained commitments without inventing a priority", () => {
    const base = createProcurementGroupFixture().list.priorityGroups![0]!.items[0]!;
    const states = ["unset", "unavailable", "invalid", "legacy"] as const;
    render(<Harness groups={[{ priority: "unassigned", lineCount: states.length, items: states.map((state, index) => ({
      ...base, sourceLineItemKey: `unknown-${index}`, mainLineName: index === 0 ? null : `Unknown ${index}`,
      scope: index === 0 ? "commitment_only" : "included", resolution: { state, value: null, revision: null }
    })) }]} />);
    expect(panel("Priority not set")).toHaveAttribute("aria-expanded", "true");
    for (const text of ["No priority selected in Configuration", "Current Configuration unavailable", "Saved priority needs review", "Main Line Configuration not linked", "Retained for an existing commitment", "Main Line name unavailable"]) {
      expect(screen.getByText(text)).toBeVisible();
    }
    expect(screen.queryByRole("button", { name: /^P1 / })).not.toBeInTheDocument();
  });

  it("distinguishes an empty project from filtered results", () => {
    render(<Harness groups={[]} />);
    expect(screen.getByText("No approved Main Line items are available for this project.")).toBeVisible();
    expect(screen.queryByText("No Main Lines match your search.")).not.toBeInTheDocument();
  });
});
