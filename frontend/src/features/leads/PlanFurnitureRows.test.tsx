import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PlanFurnitureRows } from "./PlanFurnitureRows";

function fixture(quantity = 1) {
  return {
    room: { id: "room-2", label: "Bedroom 2" },
    items: [{ kind: "bed" as const, detected: 1, quantity }],
    disabled: false, requestDisabled: false, onChange: vi.fn(), onRequest: vi.fn()
  };
}
const input = () => screen.getByRole("spinbutton", { name: "Quantity (pieces) for Bed in Bedroom 2" });
const request = () => screen.getByRole("button", { name: "Draft request for Bed in Bedroom 2" });
const restore = () => screen.getByRole("button", { name: "Restore detected quantity for Bed in Bedroom 2" });

describe("floor plan furniture in Estimate Builder", () => {
  it("shows the detected pieces and drafts a pricing request using the edited quantity", () => {
    const props = fixture();
    const { rerender } = render(<PlanFurnitureRows {...props} />);
    expect(screen.getByRole("region", { name: "Furniture from floor plan" })).toBeVisible();
    expect(screen.getByText(/excluded from the total/)).toBeVisible();
    expect(input()).toHaveValue(1);
    fireEvent.change(input(), { target: { value: "3" } });
    expect(props.onChange).toHaveBeenCalledWith("bed", 3);
    expect(props.onRequest).not.toHaveBeenCalled();
    rerender(<PlanFurnitureRows {...props} items={fixture(3).items} />);
    fireEvent.click(request());
    expect(props.onRequest).toHaveBeenCalledWith({
      roomId: "room-2", category: "Furniture", description: "Bed", query: "Bed", quantity: 3, unit: "Nos"
    });
    fireEvent.click(restore());
    expect(props.onChange).toHaveBeenLastCalledWith("bed", 1);
  });

  it("retains removed rows for restore and never requests a zero quantity", () => {
    const props = fixture();
    const { rerender } = render(<PlanFurnitureRows {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove Bed in Bedroom 2" }));
    expect(props.onChange).toHaveBeenCalledWith("bed", 0);
    rerender(<PlanFurnitureRows {...props} items={fixture(0).items} />);
    expect(input()).toHaveValue(0);
    expect(request()).toBeDisabled();
    fireEvent.click(restore());
    expect(props.onChange).toHaveBeenLastCalledWith("bed", 1);
    rerender(<PlanFurnitureRows {...props} />);
    fireEvent.change(input(), { target: { value: "0" } });
    expect(props.onChange).toHaveBeenLastCalledWith("bed", 0);
    expect(props.onRequest).not.toHaveBeenCalled();
  });

  it.each(["", "-1", "1.5", "100"])("keeps invalid input %j local and restores the previous quantity on blur", value => {
    const props = fixture(2);
    render(<PlanFurnitureRows {...props} />);
    fireEvent.change(input(), { target: { value } });
    expect(screen.getByRole("alert")).toBeVisible();
    expect(input()).toHaveAttribute("aria-invalid", "true");
    expect(request()).toBeDisabled();
    fireEvent.blur(input());
    expect(input()).toHaveValue(2);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(request()).toBeEnabled();
    expect(props.onChange).not.toHaveBeenCalled();
    expect(props.onRequest).not.toHaveBeenCalled();
  });

  it("does not carry unfinished edits between rooms and respects independent request locks", () => {
    const props = fixture();
    const { rerender } = render(<PlanFurnitureRows {...props} />);
    fireEvent.change(input(), { target: { value: "" } });
    rerender(<PlanFurnitureRows {...props} room={{ id: "room-1", label: "Bedroom 1" }} requestDisabled />);
    const other = screen.getByRole("spinbutton", { name: "Quantity (pieces) for Bed in Bedroom 1" });
    expect(other).toHaveValue(1);
    expect(screen.getByRole("button", { name: /Draft request/ })).toBeDisabled();
    fireEvent.change(other, { target: { value: "99" } });
    expect(props.onChange).toHaveBeenCalledWith("bed", 99);
    rerender(<PlanFurnitureRows {...props} disabled />);
    expect(input()).toBeDisabled();
    expect(request()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove Bed in Bedroom 2" })).toBeDisabled();
    rerender(<PlanFurnitureRows {...props} items={[]} />);
    expect(screen.queryByRole("region")).toBeNull();
  });
});
