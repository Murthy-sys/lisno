import { fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { MeasuredWorkSuggestions } from "./MeasuredWorkSuggestions";
import { unmatchedPlanWork } from "./planWorkSuggestions";

const bedroom = { id: "room-a", label: "Bedroom 2", typeId: "bedroom2", length: 12.5, width: 8.375 };
const empty = new Set<string>();

describe("unpriced work for measured rooms", () => {
  it("uses the measured rectangle and does not infer height from floor area", () => {
    const work = unmatchedPlanWork(bedroom, empty);
    expect(work).toMatchObject([
      { basis: "floor", name: "Flooring", quantity: 104.688, unit: "sq ft" },
      { basis: "ceiling", quantity: 104.688, unit: "sq ft" },
      { basis: "perimeter", name: expect.stringMatching(/provisional/), quantity: 41.75, unit: "ft" }
    ]);
    expect(unmatchedPlanWork({ ...bedroom, width: 6 }, empty)[0].quantity).toBe(75);
  });

  it("uses net walls after openings and limits the suggestions per room", () => {
    const living = { ...bedroom, typeId: "living", length: 25, width: 10, height: 10, openings: [
      { id: "d", kind: "door" as const, count: 2, width: 3, height: 7 },
      { id: "w", kind: "window" as const, count: 2, width: 4, height: 4 }
    ] };
    const work = unmatchedPlanWork(living, empty);
    expect(work).toHaveLength(3);
    expect(work[2]).toMatchObject({ basis: "walls", name: "Wall painting", quantity: 626, unit: "sq ft" });
    expect(unmatchedPlanWork(living, new Set(["walls"])).some(item => item.basis === "walls")).toBe(false);
    expect(unmatchedPlanWork({ ...living, height: 4 }, empty)).toEqual([]);
  });

  it.each(["bath_m", "bath_c", "bath_bedroom2", undefined])("offers wet-area work even before a toilet is assigned (%s)", typeId => {
    const toilet = { ...bedroom, label: "TOILET (1)", typeId };
    expect(unmatchedPlanWork(toilet, empty).map(item => item.name)).toEqual([
      "Non-slip floor tiling", "Moisture-resistant ceiling painting"
    ]);
    expect(unmatchedPlanWork({ ...toilet, height: 9 }, empty)[2]).toMatchObject({
      name: "Full-height wall tiling", quantity: 375.75
    });
  });

  it.each(["balcony", "balcony_bedroom2", "utility"])("does not infer enclosing walls or a ceiling for %s", typeId => {
    expect(unmatchedPlanWork({ ...bedroom, typeId, height: 9 }, empty)).toMatchObject([
      { name: "Non-slip floor tiling", quantity: 104.688 }
    ]);
  });

  it("suppresses covered work without dropping other surfaces", () => {
    const kitchen = { ...bedroom, typeId: "kitchen" };
    expect(unmatchedPlanWork(kitchen, new Set(["ceiling", "lighting", "perimeter"]))).toMatchObject([
      { name: "Non-slip floor tiling", quantity: 104.688 }
    ]);
    expect(unmatchedPlanWork(kitchen, new Set(["floor", "ceilingFinish", "cove"]))).toEqual([]);
    expect(unmatchedPlanWork({ ...bedroom, typeId: "tv_unit" }, empty)).toEqual([]);
    expect(unmatchedPlanWork({ ...bedroom, length: null }, empty)).toEqual([]);
    expect(unmatchedPlanWork({ ...bedroom, length: -1 }, empty)).toEqual([]);
  });

  it("opens only the selected request draft and respects a disabled estimate", () => {
    const onRequest = vi.fn();
    const props = { room: bedroom, work: unmatchedPlanWork(bedroom, empty), disabled: false, onRequest };
    const { rerender } = render(createElement(MeasuredWorkSuggestions, props));
    const summary = screen.getByText("Other measured work · Bedroom 2");
    expect(summary.closest("details")).not.toHaveAttribute("open");
    fireEvent.click(summary);
    expect(onRequest).not.toHaveBeenCalled();
    const action = () => screen.getByRole("button", { name: "Draft request for Flooring in Bedroom 2" });
    fireEvent.click(action());
    expect(onRequest).toHaveBeenCalledWith({
      roomId: "room-a", category: "Flooring", description: "Flooring", query: "Flooring", quantity: 104.688, unit: "sq ft"
    });
    rerender(createElement(MeasuredWorkSuggestions, { ...props, disabled: true }));
    expect(action()).toBeDisabled();
    fireEvent.click(action());
    expect(onRequest).toHaveBeenCalledOnce();
    rerender(createElement(MeasuredWorkSuggestions, { ...props, work: [] }));
    expect(screen.queryByText(/Other measured work/)).toBeNull();
  });
});
