import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { RoomMeasurements } from "./RoomMeasurements";
import type { RoomMeasurements as Measurements } from "../../../../shared/estimation/roomMeasurements";

function Setup({ disabled = false }: { disabled?: boolean }) {
  const [rooms, setRooms] = useState<(Measurements & { id: string; label: string })[]>([
    { id: "a", label: "Bedroom", length: 25, width: 10, height: 10 },
    { id: "b", label: "Bedroom", length: 10.5, width: 12 }
  ]);
  return <RoomMeasurements rooms={rooms} disabled={disabled}
    onChange={(id, patch) => setRooms(previous => previous.map(room => room.id === id ? { ...room, ...patch } : room))} />;
}

it("measures rooms separately, edits openings and clears dependent quantities", async () => {
  const user = userEvent.setup();
  render(<Setup />);
  const first = within(screen.getByRole("group", { name: "Bedroom 1" }));
  const second = within(screen.getByRole("group", { name: "Bedroom 2" }));
  const set = (name: string, value: string) =>
    fireEvent.change(first.getByRole("spinbutton", { name: "Bedroom 1 " + name }), { target: { value } });
  expect(first.getByText("250 sq ft")).toBeInTheDocument();
  expect(first.getByText("70 ft")).toBeInTheDocument();
  await user.click(first.getByRole("button", { name: "Add door" }));
  set("Door 1 width (ft)", "3");
  set("Door 1 height (ft)", "12");
  expect(first.getByRole("alert")).toHaveTextContent(/exceeds/);
  set("Door 1 height (ft)", "7");
  set("Door 1 count", "2");
  await user.click(first.getByRole("button", { name: "Add window" }));
  set("Window 1 width (ft)", "4");
  set("Window 1 height (ft)", "4");
  set("Window 1 count", "2");
  expect(first.getByText("74 sq ft")).toBeInTheDocument();
  expect(first.getByText("626 sq ft")).toBeInTheDocument();
  await user.click(first.getByRole("button", { name: /Remove Door/ }));
  expect(first.getByRole("button", { name: "Add door" })).toHaveFocus();
  expect(first.getByText("668 sq ft")).toBeInTheDocument();
  set("length (ft)", "");
  expect(first.queryByText("250 sq ft")).toBeNull();
  expect(first.queryByText("668 sq ft")).toBeNull();
  expect(second.getByText("126 sq ft")).toBeInTheDocument();
});

it("respects the draft edit lock", () => {
  render(<Setup disabled />);
  for (const control of [...screen.getAllByRole("button"), ...screen.getAllByRole("spinbutton")]) {
    expect(control).toBeDisabled();
  }
});
