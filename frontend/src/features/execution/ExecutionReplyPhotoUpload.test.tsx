import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { authorizationFor } from "../../test/authFixtures";
import { renderWithQuery } from "../../test/render";
import { executionFixture } from "./executionTestFixtures";
import { ExecutionReplyPhotoUpload } from "./ExecutionReplyPhotoUpload";
import * as uploads from "../vendor/vendorWorkApi";
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ authorization: authorizationFor("vendor", ["procurement.vendor_work.media.upload"]) }) }));
describe("query reply photos", () => {
  it("binds upload to the queried report revision and retains retry identity", async () => {
    const task = { id: executionFixture.id, version: 7, imageIds: [] } as unknown as uploads.VendorWorkTask;
    vi.spyOn(uploads, "getVendorWorkDetail").mockResolvedValue(task);
    const upload = vi.spyOn(uploads, "uploadVendorWorkImage").mockRejectedValueOnce(new Error("offline")).mockResolvedValue(task);
    const uploaded = vi.fn();
    renderWithQuery(<ExecutionReplyPhotoUpload work={{ ...executionFixture, status: "blocked", hold: { reason: "Inspect fixings", startedAt: "2026-10-08", reviewDate: "2026-10-09" } }} reportId="older-report" revision={3} disabled={false} onBusy={vi.fn()} onUploaded={uploaded} />);
    const file = new File(["photo"], "corner.png", { type: "image/png" });
    await userEvent.upload(screen.getByLabelText("Add reply photo"), file);
    await userEvent.click(await screen.findByRole("button", { name: "Retry reply photo" }));
    await waitFor(() => expect(uploaded).toHaveBeenCalledOnce());
    expect(upload).toHaveBeenCalledWith(task, file, expect.any(String), { reportId: "older-report", expectedReportRevision: 3 });
    expect(upload.mock.calls[0][2]).toBe(upload.mock.calls[1][2]);
    expect(screen.getByText("Photo uploaded. Select it below and send your reply.")).toBeVisible();
  });
});
