import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ExecutionProjectDeadline } from "./ExecutionProjectDeadline";
describe("project execution deadline", () => {
  it("shows the saved tentative date", () => {
    render(<ExecutionProjectDeadline deadline={{ date: "2026-12-20", status: "tentative", timezone: "Asia/Kolkata", workdays: 20, reason: null }} />);
    expect(screen.getByText("20 Dec 2026 (tentative)")).toBeVisible();
  });
  it("explains unavailable timing without substituting another date", () => {
    render(<ExecutionProjectDeadline deadline={{ date: null, status: "unavailable", timezone: "Asia/Kolkata", workdays: null, reason: "Approved duration needs review." }} />);
    expect(screen.getByText("Needs timeline review")).toBeVisible();
    expect(screen.getByText("Approved duration needs review.")).toBeVisible();
    expect(screen.queryByRole("time")).not.toBeInTheDocument();
  });
});
