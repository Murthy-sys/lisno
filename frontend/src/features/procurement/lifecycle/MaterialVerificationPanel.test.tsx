import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { MaterialVerificationItem, MaterialVerificationResult } from "../../../../../shared/procurement/materialVerification";
import { renderWithQuery } from "../../../test/render";
import { server } from "../../../test/server";
import { MaterialVerificationPanel } from "./MaterialVerificationPanel";

const path = "/api/v1/projects/project-a/procurement-lifecycle/material-verifications";
const before: MaterialVerificationItem = {
  id: "before-a", stage: "before_delivery", orderId: "order-a", orderRevisionId: "order-a-v1", orderNumber: "PO-1",
  lineId: "line-a", materialItemId: "boards-a", materialRevisionId: "material-a-v1", description: "Plywood boards",
  brandName: "Brand A", roomName: "Room A", issuedAt: "2026-11-27T08:00:00.000Z", targetDate: "2026-12-20",
  eligibleRoles: ["designer", "procurement"], deliveryRecordedAt: null, version: 0, status: "pending",
  late: false, canRecord: true, results: []
};
const after: MaterialVerificationItem = { ...before, id: "after-a", stage: "after_delivery",
  eligibleRoles: ["site_manager"], canRecord: false, status: "awaiting_delivery" };
const sourceDigest = "1".repeat(64);

describe("issued procurement material verification", () => {
  it("records a before-delivery result without affecting the independent after stage", async () => {
    const user = userEvent.setup();
    let current = before;
    const submissions: unknown[] = [];
    server.use(
      http.get(path, () => HttpResponse.json({ data: { projectId: "project-a", sourceDigest, items: [current, after],
        total: 2, offset: 0, limit: 20, findingOwners: [] } })),
      http.post(`${path}/${before.id}/results`, async ({ request }) => {
        submissions.push(await request.json());
        const result: MaterialVerificationResult = { id: "result-a", check: before, version: 1,
          actorId: "designer-a", actorName: "Assigned designer", actorRole: "designer", performedAt: "2026-11-28T11:00:00.000Z",
          recordedAt: "2026-11-28T13:00:00.000Z", late: false, evidenceIds: [], result: "pass", remarks: "Packaging intact",
          deliveryRecordedAt: null, findingId: null, correctionOf: null, correctionReason: null };
        current = { ...before, version: 1, status: "passed", results: [result] };
        return HttpResponse.json({ data: result });
      })
    );
    renderWithQuery(<MemoryRouter><MaterialVerificationPanel projectId="project-a" actorId="designer-a" mayRecord /></MemoryRouter>);
    expect(await screen.findByText("Awaiting delivery receipt")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Record verification" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/^Actual verification date and time/), { target: { value: "2026-11-28T11:00" } });
    await user.selectOptions(within(dialog).getByLabelText(/^Result/), "pass");
    await user.type(within(dialog).getByLabelText(/^Remarks/), "Packaging intact");
    await user.click(within(dialog).getByRole("button", { name: "Save verification result" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(submissions).toEqual([expect.objectContaining({ expectedVersion: 0, sourceDigest, result: "pass", remarks: "Packaging intact" })]);
    expect(screen.getByText("Awaiting delivery receipt")).toBeVisible();
    await user.click(screen.getByText("Verification history (1)"));
    expect(screen.getByText(/Assigned designer.*Designer/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Append verification correction" })).toBeVisible();
  });

  it("omits completion for a read-only project role", async () => {
    server.use(http.get(path, ({ request }) => {
      expect(new URL(request.url).searchParams.get("stage")).toBe("before_delivery");
      return HttpResponse.json({ data: { projectId: "project-a", sourceDigest, items: [before],
        total: 1, offset: 0, limit: 20, findingOwners: [] } });
    }));
    renderWithQuery(<MemoryRouter><MaterialVerificationPanel projectId="project-a" actorId="read-only" stage="before_delivery" mayRecord={false} /></MemoryRouter>);
    expect(await screen.findByText("Plywood boards")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Record verification" })).not.toBeInTheDocument();
  });
});
