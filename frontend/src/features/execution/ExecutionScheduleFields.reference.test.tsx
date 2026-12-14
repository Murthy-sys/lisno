import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { ExecutionReferenceDates, referenceDateValidation, scheduleValidation } from "./ExecutionScheduleFields";
import { executionFixture } from "./executionTestFixtures";

it.each([["", ""], ["2025-01-01", ""], ["", "2030-01-01"], ["2025-01-01", "2030-01-01"]])("accepts independent reference dates %s %s without execution bounds", (start, finish) => {
  expect(scheduleValidation({ ...executionFixture, dateMode: "reference", scheduleConstraints: null }, start, finish)).toBeNull();
});
it("rejects invalid dates and reversed pairs, while preserving PMC required dates", () => {
  expect(referenceDateValidation("2026-02-30", "")).toContain("valid date");
  expect(referenceDateValidation("2026-12-20", "2026-12-19")).toContain("before");
  expect(scheduleValidation(executionFixture, "", "")).toContain("Choose a start date");
  expect(scheduleValidation(executionFixture, "2020-01-01", "2030-01-01")).toContain("on or after");
});
it("shows partial saved reference dates separately from an existing official schedule", () => {
  render(<ExecutionReferenceDates work={{ ...executionFixture, dateMode: "reference", referenceDates: { startDate: null, finishDate: "2026-12-20", updatedAt: "2026-12-14T08:00:00Z", updatedById: "vendor-user" } }} />);
  expect(screen.getByRole("region", { name: "Vendor reference dates" })).toBeVisible();
  expect(screen.getByText("Not provided")).toBeVisible();
  expect(screen.getByText("20 Dec 2026")).toBeVisible();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.queryByText(/18 Oct/)).not.toBeInTheDocument();
});
