import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ExecutionProjectDeadline } from "./ExecutionProjectDeadline";
describe("project execution deadline", () => {
  it("shows the saved tentative date", () => {
    render(<ExecutionProjectDeadline deadline={{ date: "2026-12-20", status: "tentative", timezone: "Asia/Kolkata", workdays: 20, reason: null }} />);
    expect(screen.getByText("20 Dec 2026 (tentative)")).toBeVisible();
    expect(screen.getByText("20 working days (tentative)")).toBeVisible();
  });
  it("explains unavailable timing without substituting another date", () => {
    render(<ExecutionProjectDeadline deadline={{ date: null, status: "unavailable", timezone: "Asia/Kolkata", workdays: 40, reason: "Approved duration needs review." }} />);
    expect(screen.getByText("Needs timeline review")).toBeVisible();
    expect(screen.getByText("Approved duration needs review.")).toBeVisible();
    expect(screen.queryByRole("time")).not.toBeInTheDocument();
    expect(screen.queryByText("40 working days")).not.toBeInTheDocument();
  });
  it("retains a date-only value in a browser west of UTC", () => {
    const previous = process.env.TZ;
    process.env.TZ = "America/Los_Angeles";
    try {
      render(<ExecutionProjectDeadline deadline={{ date: "2026-12-01", status: "ready", timezone: "Asia/Kolkata", workdays: 40, reason: null }} />);
      expect(screen.getByText("1 Dec 2026")).toHaveAttribute("datetime", "2026-12-01");
      expect(screen.getByText("40 working days")).toBeVisible();
    } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
  });
  it("shows an approved duration awaiting start without manufacturing a date", () => {
    render(<ExecutionProjectDeadline deadline={{ date: null, status: "tentative", timezone: "Asia/Kolkata", workdays: 44, reason: null,
      calculation: { state: "awaiting_start", provenance: "approved_preview", estimateId: "estimate-one", estimateVersion: 3, estimateReviewRoundId: "round-three", configurationVersion: 2, band: "below_10_lakh", column: 5, executionBaseWorkdays: 40, maximumExecutionWorkdays: 64, designWorkdays: 17, startedAt: null } }} />);
    expect(screen.getByText("Awaiting execution start")).toBeVisible();
    expect(screen.getByText("44 working days (tentative)")).toBeVisible();
    expect(screen.queryByRole("time")).not.toBeInTheDocument();
    expect(screen.getByText("64 working days")).toBeInTheDocument();
    expect(screen.getByText("Revision 2")).toBeInTheDocument();
  });

});

describe("independent legacy project duration", () => {
  const deadline = { date: null, status: "unavailable" as const, timezone: "Asia/Kolkata", workdays: null, reason: "Original timeline needs historical evidence." };
  const estimate = { status: "ready" as const, workdays: 56, reason: null, calculation: { estimateId: "approved-one", estimateVersion: 3, estimateReviewRoundId: "round-three", configurationVersion: 2, band: "below_10_lakh" as const, column: 20, executionBaseWorkdays: 40, maximumExecutionWorkdays: 64, designWorkdays: 21 } };
  it("shows a current estimate beside historical review without a date or start", () => {
    render(<ExecutionProjectDeadline deadline={deadline} durationEstimate={estimate} />);
    expect(screen.getByText("Estimated project duration")).toBeVisible();
    expect(screen.getByText("56 working days")).toBeVisible();
    expect(screen.getByText("Needs timeline review")).toBeVisible();
    expect(screen.getByText("Original timeline needs historical evidence.")).toBeVisible();
    expect(screen.getByText(/Current configuration estimate/)).toBeVisible();
    expect(screen.getByText("64 working days")).toBeInTheDocument();
    expect(screen.getByText("Revision 2")).toBeInTheDocument();
    expect(screen.getByText("Version 3")).toBeInTheDocument();
    expect(screen.queryByText("Execution start")).not.toBeInTheDocument();
    expect(screen.queryByRole("time")).not.toBeInTheDocument();
  });
  it("keeps the estimate visible without a start and explains the missing finish", () => {
    render(<ExecutionProjectDeadline deadline={deadline} preview={{ estimate, startDate: null, finishDate: null, reason: "Execution start is missing." }} />);
    expect(screen.getByText("56 working days")).toBeVisible();
    expect(screen.getByText("Execution start is missing.")).toBeVisible();
    expect(screen.queryByRole("time")).not.toBeInTheDocument();
  });
  it("marks a tentative finish and clears it for a saved project", () => {
    const preview = { estimate: { ...estimate, status: "tentative" as const }, startDate: "2026-09-01", finishDate: "2026-11-18", reason: null };
    const { rerender } = render(<ExecutionProjectDeadline deadline={deadline} preview={preview} />);
    expect(screen.getByText("18 Nov 2026 (tentative)")).toBeVisible();
    rerender(<ExecutionProjectDeadline deadline={{ ...deadline, date: "2026-12-20", status: "ready", workdays: 40 }} preview={preview} />);
    expect(screen.getByText("20 Dec 2026")).toBeVisible();
    expect(screen.queryByText("Estimated execution deadline")).not.toBeInTheDocument();
  });
  it("keeps tentative costing explicit", () => {
    render(<ExecutionProjectDeadline deadline={deadline} durationEstimate={{ ...estimate, status: "tentative" }} />);
    expect(screen.getByText("56 working days (tentative)")).toBeVisible();
  });
  it.each(["A saved workflow configuration is required.", "An approved estimate is required."])("explains unavailable duration: %s", reason => {
    render(<ExecutionProjectDeadline deadline={deadline} durationEstimate={{ status: "unavailable", workdays: null, calculation: null, reason }} />);
    expect(screen.getByText("Project duration unavailable")).toBeVisible();
    expect(screen.getByText(reason)).toBeVisible();
    expect(screen.queryByText("How this duration was estimated")).not.toBeInTheDocument();
    expect(screen.queryByRole("time")).not.toBeInTheDocument();
  });
  it("retains an original saved duration as primary", () => {
    render(<ExecutionProjectDeadline deadline={{ ...deadline, date: "2026-12-20", status: "ready", workdays: 40, reason: null }} durationEstimate={estimate} />);
    expect(screen.getByText("40 working days")).toBeVisible();
    expect(screen.queryByText("56 working days")).not.toBeInTheDocument();
    expect(screen.queryByText("Estimated project duration")).not.toBeInTheDocument();
  });
});
