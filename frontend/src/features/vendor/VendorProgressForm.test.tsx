import { createRef } from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authorizationFor } from "../../test/authFixtures";
import { renderWithQuery } from "../../test/render";
import { executionFixture } from "../execution/executionTestFixtures";
import { executionApi, executionKeys, type ExecutionWork } from "../execution/executionApi";
import * as uploads from "./vendorWorkApi";
import { VendorProgressForm } from "./VendorProgressForm";
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ authorization: authorizationFor("vendor", ["procurement.vendor_work.media.upload"]) }) }));
const saved = vi.fn(async () => {});
function form(work: ExecutionWork = executionFixture) { return <VendorProgressForm work={work} disabled={false} formRef={createRef()} photos={<p>Attached photos</p>} onSaved={saved} onBusy={vi.fn()} onDirty={vi.fn()} />; }
beforeEach(() => { saved.mockClear(); });
describe("vendor progress form", () => {
  it("keeps status requirements and completion evidence", async () => {
    const command = vi.spyOn(executionApi, "vendorCommand").mockResolvedValue(executionFixture);
    const user = userEvent.setup();
    renderWithQuery(form({ ...executionFixture, imageIds: ["photo-one"] }));
    await user.click(screen.getByRole("radio", { name: "On hold" }));
    expect(screen.queryByLabelText("Add photos")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save hold" }));
    expect(command).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(/Reason for hold/), "Waiting for access");
    await user.type(screen.getByLabelText(/Next step/), "Arrange access with the site team");
    await user.click(screen.getByRole("button", { name: "Save hold" }));
    await waitFor(() => expect(command).toHaveBeenCalledWith(executionFixture.id, expect.objectContaining({ updateType: "hold", reason: "Waiting for access", expectedVersion: 4 })));
    await user.click(screen.getByRole("radio", { name: "Completed" }));
    expect(screen.getByText("Submitting completion sends this work to the PM for verification.")).toBeVisible();
    await user.type(screen.getByLabelText(/Completion note/), "Finished painting and cleaned the site");
    await user.click(screen.getByRole("checkbox", { name: "Include photo 1" }));
    await user.click(screen.getByRole("button", { name: "Submit completion" }));
    await waitFor(() => expect(command).toHaveBeenLastCalledWith(executionFixture.id, expect.objectContaining({ updateType: "completed", progress: 100, imageIds: ["photo-one"] })));
  });
  it("starts work without photos and requires photos for progress", async () => {
    const command = vi.spyOn(executionApi, "vendorCommand").mockResolvedValue(executionFixture);
    renderWithQuery(form({ ...executionFixture, status: "not_started", progress: 0 }));
    await userEvent.type(screen.getByLabelText(/Work performed/), "Prepared the ceiling surface");
    await userEvent.click(screen.getByRole("button", { name: "Start work" }));
    await waitFor(() => expect(command).toHaveBeenCalledWith(executionFixture.id, expect.objectContaining({ updateType: "started", progress: 0 })));
    await userEvent.click(screen.getByRole("radio", { name: "In progress" }));
    await userEvent.type(screen.getByLabelText(/Work performed/), "Applied the first coat");
    await userEvent.type(screen.getByLabelText(/Next step/), "Apply the second coat");
    await userEvent.click(screen.getByRole("button", { name: "Save update" }));
    expect(screen.getByText("Add at least one progress photo before saving.")).toBeVisible();
    expect(command).toHaveBeenCalledTimes(1);
  });
  it("keeps notes and idempotency on failed saves", async () => {
    const command = vi.spyOn(executionApi, "vendorCommand").mockRejectedValue(new Error("offline"));
    renderWithQuery(form({ ...executionFixture, imageIds: ["one"] }));
    await userEvent.type(screen.getByLabelText(/Work performed/), "Paint applied");
    await userEvent.type(screen.getByLabelText(/Next step/), "Apply second coat");
    await userEvent.click(screen.getByRole("checkbox", { name: "Include photo 1" }));
    await userEvent.click(screen.getByRole("button", { name: "Save update" }));
    await screen.findByText("The update could not be saved. Your inputs are preserved.");
    expect(screen.getByLabelText(/Work performed/)).toHaveValue("Paint applied");
    await userEvent.click(screen.getByRole("button", { name: "Save update" }));
    await waitFor(() => expect(command).toHaveBeenCalledTimes(2));
    expect(command.mock.calls[0][1].idempotencyKey).toBe(command.mock.calls[1][1].idempotencyKey);
  });
  it("blocks saves during upload and retains failed file for retry", async () => {
    vi.spyOn(uploads, "getVendorWorkDetail").mockResolvedValue({ id: executionFixture.id } as uploads.VendorWorkTask);
    let rejectUpload!: (error: Error) => void;
    const upload = vi.spyOn(uploads, "uploadVendorWorkImage").mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectUpload = reject; })).mockRejectedValue(new Error("offline"));
    renderWithQuery(form());
    await userEvent.type(screen.getByLabelText(/Work performed/), "Paint applied");
    await userEvent.upload(screen.getByLabelText("Add photos"), new File(["png"], "site.png", { type: "image/png" }));
    await waitFor(() => expect(upload).toHaveBeenCalledOnce());
    expect(screen.getByRole("button", { name: "Save update" })).toBeDisabled();
    rejectUpload(new Error("offline"));
    await userEvent.click(await screen.findByRole("button", { name: "Retry photo upload" }));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
    expect(upload.mock.calls[0][2]).toBe(upload.mock.calls[1][2]);
    expect(screen.getByLabelText(/Work performed/)).toHaveValue("Paint applied");
    await userEvent.click(screen.getByRole("button", { name: "Discard selected photo" }));
    expect(screen.queryByRole("button", { name: "Retry photo upload" })).not.toBeInTheDocument();
  });
  it("retains drafts through stale versions and disables reporting when permission is lost", async () => {
    const client = new QueryClient();
    const { rerender } = render(form({ ...executionFixture, imageIds: ["one"] }), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
    await userEvent.type(screen.getByLabelText(/Work performed/), "Saved draft");
    rerender(form({ ...executionFixture, imageIds: ["one"], version: 5 }));
    expect(screen.getByRole("button", { name: "Save update" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Use reviewed version 5" }));
    expect(screen.getByRole("button", { name: "Save update" })).toBeEnabled();
    expect(screen.getByLabelText(/Work performed/)).toHaveValue("Saved draft");
    rerender(form({ ...executionFixture, version: 5, allowedActions: [], imageIds: ["one"] }));
    expect(screen.getByRole("button", { name: "Save update" })).toBeDisabled();
    expect(screen.getByLabelText(/Work performed/)).toHaveValue("Saved draft");
  });
  it("keeps existing photos viewable on hold without requiring a new upload", async () => {
    renderWithQuery(form({ ...executionFixture, imageIds: ["one"] }));
    await userEvent.click(screen.getByRole("radio", { name: "On hold" }));
    expect(screen.getByText("Attached photos")).toBeVisible();
    expect(screen.queryByLabelText("Add photos")).not.toBeInTheDocument();
  });

  it("keeps failed photo recovery available after choosing hold", async () => {
    vi.spyOn(uploads, "getVendorWorkDetail").mockResolvedValue({ id: executionFixture.id } as uploads.VendorWorkTask);
    vi.spyOn(uploads, "uploadVendorWorkImage").mockRejectedValue(new Error("offline"));
    renderWithQuery(form());
    await userEvent.upload(screen.getByLabelText("Add photos"), new File(["png"], "site.png", { type: "image/png" }));
    await screen.findByRole("button", { name: "Retry photo upload" });
    await userEvent.click(screen.getByRole("radio", { name: "On hold" }));
    expect(screen.getByRole("button", { name: "Discard selected photo" })).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Discard selected photo" }));
    expect(screen.queryByRole("button", { name: "Retry photo upload" })).not.toBeInTheDocument();
  });

  it("distinguishes successful photo upload from submitting the update", async () => {
    const command = vi.spyOn(executionApi, "vendorCommand").mockResolvedValue(executionFixture);
    vi.spyOn(uploads, "getVendorWorkDetail").mockResolvedValue({ id: executionFixture.id } as uploads.VendorWorkTask);
    vi.spyOn(uploads, "uploadVendorWorkImage").mockResolvedValue({} as Awaited<ReturnType<typeof uploads.uploadVendorWorkImage>>);
    renderWithQuery(form());
    await userEvent.upload(screen.getByLabelText("Add photos"), new File(["png"], "site.png", { type: "image/png" }));
    expect(await screen.findByText("Photo attached. Save your update to submit it.")).toBeVisible();
    expect(command).not.toHaveBeenCalled();
    expect(saved).not.toHaveBeenCalled();
  });

  it("refreshes scoped vendor detail after upload before selecting report evidence", async () => {
    let currentWork = { ...executionFixture, imageIds: [] as string[] };
    const read = vi.fn(async () => currentWork);
    function ScopedForm() {
      const query = useQuery({ queryKey: executionKeys.vendorDetail("vendor-user:vendor-one", "project-one", executionFixture.id), queryFn: read, initialData: currentWork, staleTime: Infinity });
      return form(query.data);
    }
    vi.spyOn(uploads, "getVendorWorkDetail").mockResolvedValue({ id: executionFixture.id } as uploads.VendorWorkTask);
    vi.spyOn(uploads, "uploadVendorWorkImage").mockImplementation(async () => {
      currentWork = { ...currentWork, version: 5, imageIds: ["uploaded-photo"] };
      return {} as uploads.VendorWorkTask;
    });
    const command = vi.spyOn(executionApi, "vendorCommand").mockResolvedValue(executionFixture);
    renderWithQuery(<ScopedForm />);
    await userEvent.type(screen.getByLabelText(/Work performed/), "Painted the ceiling");
    await userEvent.type(screen.getByLabelText(/Next step/), "Apply the finish coat");
    await userEvent.upload(screen.getByLabelText("Add photos"), new File(["png"], "site.png", { type: "image/png" }));
    const choice = await screen.findByRole("checkbox", { name: "Include photo 1" });
    expect(read).toHaveBeenCalledOnce();
    expect(choice).not.toBeChecked();
    expect(screen.getByLabelText(/Work performed/)).toHaveValue("Painted the ceiling");
    await userEvent.click(choice);
    await userEvent.click(screen.getByRole("button", { name: "Use reviewed version 5" }));
    await userEvent.click(screen.getByRole("button", { name: "Save update" }));
    await waitFor(() => expect(command).toHaveBeenCalledWith(executionFixture.id, expect.objectContaining({ expectedVersion: 5, imageIds: ["uploaded-photo"], note: "Painted the ceiling" })));
  });

});

it("starts reference-mode work without a schedule while keeping PMC and permissions gated", async () => {
  const command = vi.spyOn(executionApi, "vendorCommand").mockResolvedValue(executionFixture);
  const value: ExecutionWork = { ...executionFixture, dateMode: "reference", schedule: null, referenceDates: null, status: "not_started", progress: 0 };
  const queryClient = new QueryClient();
  const view = render(form(value), { wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider> });
  await userEvent.type(screen.getByLabelText(/Work performed/), "Prepared the ceiling surface");
  await userEvent.click(screen.getByRole("button", { name: "Start work" }));
  await waitFor(() => expect(command).toHaveBeenCalledWith(value.id, expect.objectContaining({ action: "report", updateType: "started" })));
  view.rerender(form({ ...value, dateMode: "schedule" }));
  expect(screen.getByRole("button", { name: "Start work" })).toBeDisabled();
  view.rerender(form({ ...value, allowedActions: [] }));
  expect(screen.getByRole("button", { name: "Start work" })).toBeDisabled();
});
