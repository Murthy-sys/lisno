import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient, ApiError } from "../../api/client";
import { authorizationFor } from "../../test/authFixtures";
import { executionFixture } from "../execution/executionTestFixtures";
import { VendorWorkPhotos } from "./VendorWorkPhotos";
const state = vi.hoisted(() => ({ allowed: true }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ status: "authenticated", user: { id: "vendor-one" }, authorization: authorizationFor("vendor", state.allowed ? ["procurement.vendor_work.media.read"] : []) }) }));
beforeEach(() => { state.allowed = true; Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:photo") }); Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() }); });
describe("vendor photos", () => {
  it("loads bounded authenticated previews and restores focus", async () => {
    const get = vi.spyOn(apiClient, "getBlob").mockResolvedValue({ blob: new Blob(), filename: undefined });
    const user = userEvent.setup();
    const { unmount } = render(<VendorWorkPhotos work={{ ...executionFixture, imageIds: ["a", "b", "c", "d", "e"] }} />);
    expect(get).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Load photo 5" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Load photo 1" }));
    const thumbnail = await screen.findByRole("button", { name: "View photo 1" });
    expect(get).toHaveBeenCalledWith("/projects/project-one/vendor-work/work-one/images/a", expect.objectContaining({ maxBytes: 12_000_000 }));
    await user.click(thumbnail);
    expect(screen.getByRole("button", { name: "Close photo" })).toHaveFocus();
    await user.keyboard("{Escape}"); expect(thumbnail).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Show more photos (1)" }));
    expect(screen.getByRole("button", { name: "Load photo 5" })).toBeVisible();
    unmount(); expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:photo");
  });
  it("uses current submission images and clears images on scope/access change", async () => {
    const get = vi.spyOn(apiClient, "getBlob").mockResolvedValue({ blob: new Blob(), filename: undefined });
    const work = { ...executionFixture, imageIds: ["old"], submission: { id: "submission", submittedAt: "", note: "", version: 1, imageIds: ["current"] } };
    const { rerender } = render(<VendorWorkPhotos work={work} />);
    await userEvent.click(screen.getByRole("button", { name: "Load photo 1" }));
    await screen.findByRole("img", { name: "Work photo 1" });
    expect(get).toHaveBeenCalledWith(expect.stringContaining("/images/current"), expect.anything());
    rerender(<VendorWorkPhotos work={{ ...work, id: "other" }} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalled();
    state.allowed = false; rerender(<VendorWorkPhotos work={work} />);
    expect(screen.getByText("Photos unavailable.")).toBeVisible();
  });
  it("retries failed reads", async () => {
    vi.spyOn(apiClient, "getBlob").mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ blob: new Blob(), filename: undefined });
    render(<VendorWorkPhotos work={{ ...executionFixture, imageIds: ["a"] }} />);
    await userEvent.click(screen.getByRole("button", { name: "Load photo 1" }));
    await userEvent.click(await screen.findByRole("button", { name: "Retry photo 1" }));
    expect(await screen.findByRole("img", { name: "Work photo 1" })).toBeVisible();
  });
  it.each([401, 403])("clears all loaded photos when a media request denies access (%s)", async status => {
    vi.spyOn(apiClient, "getBlob")
      .mockResolvedValueOnce({ blob: new Blob(), filename: undefined })
      .mockRejectedValueOnce(new ApiError(status, "ACCESS_DENIED", "Access denied"));
    render(<VendorWorkPhotos work={{ ...executionFixture, imageIds: ["a", "b"] }} />);
    await userEvent.click(screen.getByRole("button", { name: "Load photo 1" }));
    await userEvent.click(await screen.findByRole("button", { name: "View photo 1" }));
    expect(screen.getByRole("region", { name: "Photo 1 preview" })).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Load photo 2" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Photo access is unavailable");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Photo 1 preview" })).not.toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:photo");
    expect(screen.queryByRole("button", { name: /Retry photo/ })).not.toBeInTheDocument();
  });

});
