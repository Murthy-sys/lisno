import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "../../api/client";
import { WorkflowStageActions } from "./WorkflowStageActions";
import { openFurnitureItem } from "./furnitureDisclosureTestUtils";
import type { DesignWorkflowAction, DesignWorkflowStage, DesignWorkflowView, FurnitureDimensionsSubmission } from "./projectWorkflowApi";

const scopeAction: DesignWorkflowAction = { id: "furniture_scope", label: "Edit furniture requirements", actor: "designer", requiresProof: false };
const acceptAction: DesignWorkflowAction = { id: "furniture_accept", label: "Approve furniture dimensions", actor: "client", requiresProof: false };
const returnAction: DesignWorkflowAction = { id: "furniture_scope_return", label: "Send back requirements", actor: "client", requiresProof: false };
const uoms = [{ id: "uom-mm", code: "mm", name: "Millimetres", decimalScale: 3 }];
const proof = new File(["Synthetic furniture dimensions"], "measurements.pdf", { type: "application/pdf" });
beforeEach(() => { vi.spyOn(apiClient, "get").mockResolvedValue(uoms); });

function fixture() {
  const stage: DesignWorkflowStage = {
    id: "project-a:furniture", type: "existing_furniture_dimensions", name: "Collection of existing furniture dimensions", order: 4,
    dependencyStageIds: [], status: "in_progress", progress: null, deadlineAt: null, deadlineTaskId: null, tasks: [],
    operational: {
      status: "in_progress", version: 7, availableActions: [scopeAction],
      timing: { state: "not_applicable", startsAt: null, targetAt: null, originalTargetAt: null, endsAt: null, remainingMs: null, band: null, clockOwner: null, designerElapsedMs: 0, clientElapsedMs: 0 },
      blockingReasons: [], facts: [], history: [], rooms: [],
      furniture: { phase: "requirements_pending", notApplicable: false, requiredRoomCount: 0, readyRoomCount: 0, pendingRoomCount: 0 }
    }
  };
  const workflow: DesignWorkflowView = {
    projectId: "project-a", projectName: "Project A", serverNow: "2026-09-17T10:00:00.000Z", projectStages: [stage], floors: [],
    furnitureRooms: [
      { id: "bedroom", name: "Bedroom", estimateItems: [
        { id: "wardrobe", name: "Wardrobe", catalogueId: "catalogue-wardrobe", specification: "Oak", quantity: 1, uom: "nos" },
        { id: "bedside", name: "Bedside table", catalogueId: "catalogue-bedside", specification: "Oak", quantity: 2, uom: "nos" }
      ] },
      { id: "living", name: "Living room", estimateItems: [{ id: "sofa", name: "Sofa", catalogueId: "catalogue-sofa", specification: "Grey", quantity: 1, uom: "nos" }] }
    ]
  };
  return { workflow, stage };
}

function savedFixture(status: FurnitureDimensionsSubmission["status"] = "pending") {
  const data = fixture();
  data.stage.operational!.furniture = { ...data.stage.operational!.furniture!, phase: status === "pending" ? "awaiting_client_acceptance" : "requirements_changes_requested", requiredRoomCount: 1, pendingRoomCount: 1, requirementsSubmissionEventId: "scope-1" };
  data.stage.operational!.rooms = data.workflow.furnitureRooms!.map((room) => ({
    id: room.id, name: room.name, required: room.id === "bedroom", canProceed: room.id !== "bedroom", hasDimensions: room.id === "bedroom",
    ...(room.id === "bedroom" ? { dimensions: {
      submissionEventId: "scope-1", revision: 1, status, submittedAt: "2026-09-17T09:00:00.000Z",
      ...(status === "changes_requested" ? { returnReason: "Check the wardrobe width." } : {}),
      items: room.estimateItems!.map((item) => ({ id: item.id, estimateItemId: item.id, name: item.name, length: 2100, width: 900, height: 850, uomId: "uom-mm", unit: "mm", uomName: "Millimetres" }))
    } } : {})
  }));
  return data;
}

function setup(data = fixture(), presentation: "designer" | "client" = "designer") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return { ...data, client, ...render(<WorkflowStageActions {...data} presentation={presentation} />, {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }) };
}

async function open(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: scopeAction.label }));
}
async function fillItem(user: ReturnType<typeof userEvent.setup>, roomName: string, name: string) {
  const item = await openFurnitureItem(user, roomName, name);
  await user.type(item.getByRole("spinbutton", { name: "Length" }), "2100.125");
  await user.type(item.getByRole("spinbutton", { name: "Width" }), "900");
  expect(item.getByRole("spinbutton", { name: "Height" })).not.toBeRequired();
  await user.selectOptions(item.getByRole("combobox", { name: "Dimension unit" }), "mm");
}

describe("Furniture dimensions at requirements entry", () => {
  it("shows approved room size and selected estimate items before selection, then keeps actual values through disclosure toggles", async () => {
    const data = fixture();
    data.workflow.furnitureRooms![0]!.estimateDimensions = { lengthFt: 10.5, widthFt: 12 };
    data.workflow.furnitureRooms![1]!.estimateDimensions = { lengthFt: 0, widthFt: 12 };
    setup(data); const user = userEvent.setup(); await open(user);
    expect(screen.getByText("Approved estimate room size: 10.5 × 12 ft")).toBeVisible();
    expect(screen.getByText("Approved estimate room size unavailable")).toBeVisible();
    expect(screen.getByText("Wardrobe · 1 nos")).toBeVisible();
    expect(screen.getByText("Bedside table · 2 nos")).toBeVisible();
    expect(screen.queryByRole("spinbutton", { name: "Length" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Bedroom" }));
    expect(screen.queryByText("Approved estimate room size: 10.5 × 12 ft")).not.toBeInTheDocument();
    const room = within(screen.getByRole("group", { name: "Bedroom dimensions" }));
    expect(room.getByRole("button", { name: /Approved estimate room size 10\.5 × 12 ft/ })).toHaveAttribute("aria-expanded", "true");
    const wardrobe = within(room.getByRole("group", { name: "Wardrobe measurements" }));
    const length = wardrobe.getByRole("spinbutton", { name: "Length" });
    expect(length).toHaveValue(null);
    await user.type(length, "2100");
    const toggle = wardrobe.getByRole("button", { name: /Wardrobe/ });
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("spinbutton", { name: "Length" })).not.toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(wardrobe.getByRole("spinbutton", { name: "Length" })).toHaveValue(2100);
  });

  it("opens a collapsed incomplete item and focuses its invalid field on button submission", async () => {
    const post = vi.spyOn(apiClient, "postMultipartWithProgress");
    setup(); const user = userEvent.setup(); await open(user);
    await user.click(screen.getByRole("checkbox", { name: "Bedroom" }));
    await fillItem(user, "Bedroom", "Wardrobe");
    await user.upload(screen.getByLabelText(/Furniture dimensions document/), proof);
    const room = within(screen.getByRole("group", { name: "Bedroom dimensions" }));
    await user.click(room.getByRole("button", { name: /^Bedroom/ }));
    expect(room.getByRole("button", { name: /^Bedroom/ })).toHaveAttribute("aria-expanded", "false");
    await user.click(screen.getByRole("button", { name: scopeAction.label }));
    await waitFor(() => expect(room.getByRole("button", { name: /^Bedroom/ })).toHaveAttribute("aria-expanded", "true"));
    const bedside = within(room.getByRole("group", { name: "Bedside table measurements" }));
    expect(bedside.getByRole("button", { name: /Bedside table/ })).toHaveAttribute("aria-expanded", "true");
    expect(bedside.getByRole("spinbutton", { name: "Length" })).toHaveFocus();
    expect(bedside.getByRole("spinbutton", { name: "Length" })).toHaveAttribute("aria-invalid", "true");
    expect(post).not.toHaveBeenCalled();
  });

  it("marks a zero-only approved room optional while sending every room in the declaration", async () => {
    const post = vi.spyOn(apiClient, "postMultipartWithProgress").mockResolvedValue({ version: 8 });
    const data = fixture();
    data.workflow.furnitureRooms![0]!.name = "Master Bedroom";
    data.workflow.furnitureRooms!.push({ id: "kitchen", name: "Kitchen", estimateItems: [] });
    setup(data); const user = userEvent.setup(); await open(user);
    expect(screen.getByRole("checkbox", { name: "Kitchen" })).toBeDisabled();
    expect(screen.getByText("No approved-value items. Included as an optional room.")).toBeVisible();
    for (const name of ["Master Bedroom", "Living room"]) {
      await user.click(screen.getByRole("checkbox", { name }));
    }
    for (const name of ["Wardrobe", "Bedside table"]) await fillItem(user, "Master Bedroom", name);
    await fillItem(user, "Living room", "Sofa");
    const bedroom = within(screen.getByRole("group", { name: "Master Bedroom dimensions" }));
    expect(bedroom.getAllByRole("button", { name: /Estimate [12] nos/ })).toHaveLength(2);
    expect(bedroom.queryByRole("group", { name: "Sofa measurements" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Kitchen dimensions" })).not.toBeInTheDocument();
    await user.upload(screen.getByLabelText(/Furniture dimensions document/), proof);
    expect(screen.getByRole("button", { name: scopeAction.label })).toBeEnabled();
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    const body = post.mock.calls[0]![1];
    const submitted = JSON.parse(body.get("data") as string);
    expect(body.get("file")).toBe(proof);
    expect(submitted.rooms).toEqual([{ id: "bedroom", required: true }, { id: "living", required: true }, { id: "kitchen", required: false }]);
    expect(submitted.dimensions).toEqual([
      { roomId: "bedroom", items: ["wardrobe", "bedside"].map((estimateItemId) => ({ estimateItemId, length: 2100.125, width: 900, measurementType: "dimensions", dimensionUnit: "mm" })) },
      { roomId: "living", items: [{ estimateItemId: "sofa", length: 2100.125, width: 900, measurementType: "dimensions", dimensionUnit: "mm" }] }
    ]);
  });

  it("does not treat an omitted estimate item list as an approved zero-only room", async () => {
    const data = fixture();
    delete data.workflow.furnitureRooms![0]!.estimateItems;
    setup(data); const user = userEvent.setup(); await open(user);
    const bedroom = screen.getByRole("checkbox", { name: "Bedroom" });
    expect(bedroom).toBeEnabled();
    expect(screen.getByText("Approved estimate items unavailable. Refresh the workflow before submission.")).toBeVisible();
    await user.click(bedroom);
    expect(screen.getByRole("button", { name: scopeAction.label })).toBeDisabled();
  });

  it("retains returned measurements and requires newly visible selected items before resubmission", async () => {
    const data = savedFixture("changes_requested");
    data.workflow.furnitureRooms![0]!.name = "Master Bedroom";
    data.stage.operational!.rooms![0]!.name = "Master Bedroom";
    data.workflow.furnitureRooms![0]!.estimateItems!.push({ id: "dresser-zero", name: "Dresser", catalogueId: "CA07", specification: "Oak dresser", quantity: 0, uom: "nos" });
    const post = vi.spyOn(apiClient, "postMultipartWithProgress").mockResolvedValue({ version: 8 });
    setup(data); const user = userEvent.setup(); await open(user);
    const wardrobe = within(screen.getByRole("group", { name: "Wardrobe measurements" }));
    expect(wardrobe.getByRole("spinbutton", { name: "Width" })).toHaveValue(900);
    await waitFor(() => expect(wardrobe.getByRole("combobox", { name: "Dimension unit" })).toHaveValue("mm"));
    const dresserToggle = within(screen.getByRole("group", { name: "Dresser measurements" })).getByRole("button", { name: /Dresser/ });
    expect(dresserToggle).toHaveAttribute("aria-expanded", "false");
    await user.upload(screen.getByLabelText(/Furniture dimensions document/), proof);
    fireEvent.submit(screen.getByRole("form"));
    expect(screen.getByRole("alert")).toHaveTextContent("positive length and width");
    expect(post).not.toHaveBeenCalled();
    const dresser = await openFurnitureItem(user, "Master Bedroom", "Dresser");
    expect(dresserToggle).toHaveAttribute("aria-expanded", "true");
    expect(dresser.getByRole("spinbutton", { name: "Length" })).toHaveFocus();
    expect(dresser.getByRole("spinbutton", { name: "Length" })).toHaveValue(null);
    expect(dresser.getByRole("combobox", { name: "Dimension unit" })).toHaveValue("");
    await fillItem(user, "Master Bedroom", "Dresser");
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    const submitted = JSON.parse(post.mock.calls[0]![1].get("data") as string);
    expect(submitted.dimensions[0].items.map((item: { estimateItemId: string }) => item.estimateItemId)).toEqual(["wardrobe", "bedside", "dresser-zero"]);
    expect(submitted.dimensions[0].items[0]).toEqual({ estimateItemId: "wardrobe", length: 2100, width: 900, height: 850, measurementType: "dimensions", dimensionUnit: "mm" });
  });

  it("shows selected estimate items before any scope acceptance and submits measurements, room scope and proof together", async () => {
    const post = vi.spyOn(apiClient, "postMultipartWithProgress").mockResolvedValue({ version: 8 });
    setup(); const user = userEvent.setup(); await open(user);
    expect(screen.getByRole("checkbox", { name: "No existing furniture dimensions are needed" })).not.toBeChecked();
    expect(apiClient.get).not.toHaveBeenCalled();
    await user.click(screen.getByRole("checkbox", { name: "Bedroom" }));
    expect(screen.getByRole("group", { name: "Wardrobe measurements" })).toBeVisible();
    expect(screen.getByRole("group", { name: "Bedside table measurements" })).toBeVisible();
    await fillItem(user, "Bedroom", "Wardrobe"); await fillItem(user, "Bedroom", "Bedside table");
    await user.upload(screen.getByLabelText(/Furniture dimensions document/), proof);
    expect(apiClient.get).not.toHaveBeenCalled();
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    const body = post.mock.calls[0]![1];
    expect(body.get("action")).toBe("furniture_scope"); expect(body.get("file")).toBe(proof);
    expect(JSON.parse(body.get("data") as string)).toEqual({
      rooms: [{ id: "bedroom", required: true }, { id: "living", required: false }], notApplicable: false,
      dimensions: [{ roomId: "bedroom", items: ["wardrobe", "bedside"].map((estimateItemId) => ({ estimateItemId, length: 2100.125, width: 900, measurementType: "dimensions", dimensionUnit: "mm" })) }]
    });
    expect(await screen.findByRole("status")).toHaveTextContent("Awaiting Client approval");
  });

  it.each(["pending", "changes_requested"] as const)("immediately displays saved dimensions and configured units while editing %s requirements", async (status) => {
    setup(savedFixture(status)); const user = userEvent.setup(); await open(user);
    expect(screen.getByRole("checkbox", { name: "Bedroom" })).toBeChecked();
    const room = within(screen.getByRole("group", { name: "Bedroom dimensions" }));
    await openFurnitureItem(user, "Bedroom", "Bedside table");
    expect(room.getAllByRole("spinbutton", { name: "Width" })).toHaveLength(2);
    expect(room.getAllByRole("spinbutton", { name: "Width" })[0]).toHaveValue(900);
    await waitFor(() => expect(room.getAllByRole("combobox", { name: "Dimension unit" })[0]).toHaveValue("mm"));
    if (status === "changes_requested") expect(room.getByText("Check the wardrobe width.")).toBeVisible();
    expect((await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("keeps measurements, room selections and attached proof when temporarily toggling no furniture", async () => {
    setup(savedFixture()); const user = userEvent.setup(); await open(user);
    const width = within(screen.getByRole("group", { name: "Wardrobe measurements" })).getByRole("spinbutton", { name: "Width" });
    await user.clear(width); await user.type(width, "901.5");
    const fileInput = screen.getByLabelText(/Furniture dimensions document/) as HTMLInputElement;
    await user.upload(fileInput, proof);
    const noFurniture = screen.getByRole("checkbox", { name: "No existing furniture dimensions are needed" });
    await user.click(noFurniture);
    expect(screen.queryByRole("group", { name: "Bedroom dimensions" })).not.toBeInTheDocument();
    expect(fileInput).not.toBeVisible();
    await user.click(noFurniture);
    expect(screen.getByRole("checkbox", { name: "Bedroom" })).toBeChecked();
    expect(within(screen.getByRole("group", { name: "Wardrobe measurements" })).getByRole("spinbutton", { name: "Width" })).toHaveValue(901.5);
    expect(screen.getByLabelText(/Furniture dimensions document/)).toBe(fileInput);
    expect(fileInput.files?.[0]).toBe(proof);
  });

  it("omits hidden dimensions and document when changing to an explicit no-furniture declaration", async () => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ version: 8 });
    const multipart = vi.spyOn(apiClient, "postMultipartWithProgress");
    setup(savedFixture()); const user = userEvent.setup(); await open(user);
    await user.upload(screen.getByLabelText(/Furniture dimensions document/), proof);
    await user.click(screen.getByRole("checkbox", { name: "No existing furniture dimensions are needed" }));
    await user.click(screen.getByRole("button", { name: scopeAction.label }));
    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    expect(post.mock.calls[0]![1]).toEqual(expect.objectContaining({ data: { rooms: [], notApplicable: true } }));
    expect(multipart).not.toHaveBeenCalled();
  });

  it("still requires representative proof for a no-furniture declaration", async () => {
    const multipart = vi.spyOn(apiClient, "postMultipartWithProgress").mockResolvedValue({ version: 8 });
    const data = fixture(); data.stage.operational!.availableActions = [{ ...scopeAction, actor: "client", requiresProof: true }];
    setup(data); const user = userEvent.setup(); await open(user);
    await user.click(screen.getByRole("checkbox", { name: "No existing furniture dimensions are needed" }));
    fireEvent.submit(screen.getByRole("form"));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose the required evidence file");
    await user.upload(screen.getByLabelText(/Client action proof/), proof); fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(multipart).toHaveBeenCalledOnce());
    expect(multipart.mock.calls[0]![1].get("file")).toBe(proof);
  });

  it("requires positive dimensions, a linear unit and a fresh document on a returned submission", async () => {
    const post = vi.spyOn(apiClient, "postMultipartWithProgress"); setup(savedFixture("changes_requested"));
    const user = userEvent.setup(); await open(user);
    await waitFor(() => expect(screen.getAllByRole("combobox", { name: "Dimension unit" })[0]).toBeEnabled());
    fireEvent.submit(screen.getByRole("form")); expect(screen.getByRole("alert")).toHaveTextContent("Choose the required evidence file");
    await user.upload(screen.getByLabelText(/Furniture dimensions document/), proof);
    const width = within(screen.getByRole("group", { name: "Wardrobe measurements" })).getByRole("spinbutton", { name: "Width" });
    fireEvent.change(width, { target: { value: "0" } }); fireEvent.submit(screen.getByRole("form"));
    expect(screen.getByRole("alert")).toHaveTextContent("positive length and width");
    fireEvent.change(width, { target: { value: "900" } });
    fireEvent.change(screen.getAllByRole("combobox", { name: "Dimension unit" })[0]!, { target: { value: "" } });
    fireEvent.submit(screen.getByRole("form")); expect(screen.getByRole("alert")).toHaveTextContent("mm, cm or ft");
    const invalidUom = screen.getAllByRole("combobox", { name: "Dimension unit" })[0]!;
    expect(invalidUom).toHaveFocus();
    expect(invalidUom).toHaveAttribute("aria-invalid", "true");
    expect(invalidUom).toHaveAccessibleDescription(/Select mm, cm or ft/);
    expect(post).not.toHaveBeenCalled();
  });

  it("blocks missing estimate items and stale source replacements in the scope editor", async () => {
    const post = vi.spyOn(apiClient, "postMultipartWithProgress");
    const { workflow, stage, rerender } = setup(savedFixture()); const user = userEvent.setup(); await open(user);
    const replacement = structuredClone(workflow); replacement.furnitureRooms![0]!.estimateItems![0]!.id = "new-wardrobe";
    rerender(<WorkflowStageActions workflow={replacement} stage={stage} presentation="designer" />);
    expect(screen.getByRole("alert")).toHaveTextContent("workflow changed");
    expect(screen.getByRole("button", { name: scopeAction.label })).toBeDisabled();
    fireEvent.submit(screen.getByRole("form")); expect(post).not.toHaveBeenCalled();
  });

  it("leaves dimensions available without a UOM lookup and permits an explicit no-furniture declaration", async () => {
    vi.mocked(apiClient.get).mockRejectedValue(new Error("Options unavailable"));
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ version: 8 });
    setup(savedFixture()); const user = userEvent.setup(); await open(user);
    expect(apiClient.get).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: scopeAction.label })).toBeEnabled();
    await user.click(screen.getByRole("checkbox", { name: "No existing furniture dimensions are needed" }));
    expect(screen.getByRole("button", { name: scopeAction.label })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: scopeAction.label }));
    await waitFor(() => expect(post).toHaveBeenCalledOnce());
  });

  it.each([acceptAction, returnAction])("binds combined $id to the exact submitted requirements", async (action) => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ version: 8 });
    const data = savedFixture(); data.stage.operational!.availableActions = [action];
    setup(data, "client"); const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: action.label }));
    expect(screen.getByRole("table", { name: "Furniture measurements for Bedroom" })).toBeVisible();
    if (action.id === "furniture_scope_return") await user.type(screen.getByRole("textbox", { name: "Reason" }), "Check the wardrobe width.");
    await user.click(screen.getByRole("button", { name: action.label }));
    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    expect(post.mock.calls[0]![1]).toEqual(expect.objectContaining({ action: action.id, expectedVersion: 7, data: { submissionEventId: "scope-1" } }));
  });

  it("blocks a combined approval after its token changes without a projection version change", async () => {
    const post = vi.spyOn(apiClient, "post"); const data = savedFixture(); data.stage.operational!.availableActions = [acceptAction];
    const { workflow, stage, rerender } = setup(data, "client"); const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: acceptAction.label }));
    rerender(<WorkflowStageActions workflow={workflow} stage={{ ...stage, operational: { ...stage.operational!, furniture: { ...stage.operational!.furniture!, requirementsSubmissionEventId: "scope-2" } } }} presentation="client" />);
    expect(screen.getByRole("button", { name: acceptAction.label })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("workflow changed");
    fireEvent.submit(screen.getByRole("form")); expect(post).not.toHaveBeenCalled();
  });

  it("does not silently submit a legacy approval when dimensions exist but their requirements token is missing", async () => {
    const post = vi.spyOn(apiClient, "post"); const data = savedFixture();
    delete data.stage.operational!.furniture!.requirementsSubmissionEventId; data.stage.operational!.availableActions = [acceptAction];
    setup(data, "client"); const user = userEvent.setup(); await user.click(screen.getByRole("button", { name: acceptAction.label }));
    expect(screen.getByRole("button", { name: acceptAction.label })).toBeDisabled();
    fireEvent.submit(screen.getByRole("form")); expect(post).not.toHaveBeenCalled();
  });
});
