import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DesignerAssignmentCountdown } from "./DesignerAssignmentCountdown";

const friday = "2026-12-04T18:29:58.000Z";
const weekend = "2026-12-04T18:30:00.000Z";
const monday = "2026-12-06T18:30:00.000Z";
const running = {
  workdays: 17, tentative: true, status: "running" as const,
  remainingMs: 86_403_000, serverNow: friday, nextTransitionAt: weekend
};

afterEach(() => { vi.useRealTimers(); });

describe("DesignerAssignmentCountdown", () => {
  it("counts down to the weekend, pauses, then resumes from the next server snapshot", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T00:00:00.000Z"));
    const receivedAt = Date.now();
    const refresh = vi.fn();
    const { rerender } = render(<DesignerAssignmentCountdown timing={running} receivedAt={receivedAt} signedOff={false} refresh={refresh} />);

    expect(screen.getByText(/17 days/)).toHaveTextContent("17 days · Tentative");
    expect(screen.getByRole("timer")).toHaveTextContent("1d 00:00:03");
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByRole("timer")).toHaveTextContent("1d 00:00:01");
    expect(screen.getByText(/Paused for weekend/)).toBeVisible();
    expect(refresh).toHaveBeenCalledTimes(1);

    rerender(<DesignerAssignmentCountdown timing={{ ...running, status: "paused", remainingMs: 86_401_000,
      serverNow: "2026-12-06T18:29:59.000Z", nextTransitionAt: monday }} receivedAt={Date.now()} signedOff={false} refresh={refresh} />);
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByRole("timer")).toHaveTextContent("1d 00:00:01");
    expect(refresh).toHaveBeenCalledTimes(2);

    rerender(<DesignerAssignmentCountdown timing={{ ...running, remainingMs: 86_400_000, serverNow: monday,
      nextTransitionAt: "2026-12-07T18:30:00.000Z" }} receivedAt={Date.now()} signedOff={false} refresh={refresh} />);
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByRole("timer")).toHaveTextContent("23:59:59");
    expect(screen.queryByText(/Paused for weekend/)).not.toBeInTheDocument();
  });

  it("shows overdue at expiry and completion when signed off", () => {
    vi.useFakeTimers();
    const receivedAt = Date.now();
    const timing = { ...running, remainingMs: 2000 };
    const refresh = vi.fn();
    const { rerender } = render(<DesignerAssignmentCountdown timing={timing} receivedAt={receivedAt} signedOff={false} refresh={refresh} />);
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByText("Overdue")).toBeVisible();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    rerender(<DesignerAssignmentCountdown timing={timing} receivedAt={receivedAt} signedOff refresh={refresh} />);
    expect(screen.getByText("Design complete")).toBeVisible();
    expect(screen.getByText(/17 days/)).toBeVisible();
  });

  it("shows unavailable when the invitation did not establish a duration", () => {
    render(<DesignerAssignmentCountdown timing={undefined} signedOff={false} refresh={vi.fn()} />);
    expect(screen.getAllByText("Unavailable")).toHaveLength(2);
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  });
});
