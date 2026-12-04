import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";
import { apiClient } from "../../api/client";
import { FeedbackProvider } from "../../components/feedback/FeedbackProvider";
import { WorkflowStageActions } from "./WorkflowStageActions";
import type { DesignWorkflowAction, DesignWorkflowStage, DesignWorkflowView } from "./projectWorkflowApi";

function fixture(action: DesignWorkflowAction = { id: "furniture_choice", label: "Confirm existing furniture", actor: "client", requiresProof: false }) {
  const stage: DesignWorkflowStage = { id: "furniture", name: "Existing furniture", type: "existing_furniture_dimensions", order: 5, status: "in_progress", progress: null, deadlineAt: null, deadlineTaskId: null, dependencyStageIds: [], tasks: [], operational: {
    workflowVersion: 3, status: "in_progress", version: 8, availableActions: [action], blockingReasons: [], facts: [], history: [],
    timing: { state: "running", startsAt: null, targetAt: null, originalTargetAt: null, endsAt: null, remainingMs: null, band: null, clockOwner: null, designerElapsedMs: 0, clientElapsedMs: 0 },
    clientFurnitureRequest: { requestEventId: "request-1", requestedById: "primary", requestedAt: "2026-10-30T10:00:00Z", roomIds: ["living"], hasFurniture: null, needsAssistance: null, assistanceFeePaise: null },
    rooms: [{ id: "living", name: "Living room", required: true, hasDimensions: false, canProceed: false }, { id: "bedroom", name: "Bedroom", required: false, hasDimensions: false, canProceed: true }]
  } };
  const workflow: DesignWorkflowView = { projectId: "project-a", projectName: "Project A", serverNow: "2026-10-30T10:00:00Z", projectStages: [stage], floors: [], furnitureRooms: [{ id: "living", name: "Living room", estimateItems: [] }, { id: "bedroom", name: "Bedroom", estimateItems: [] }] };
  return { workflow, stage };
}
function setup(data = fixture()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return { ...data, client, ...render(<WorkflowStageActions {...data} presentation="client" />, { wrapper: ({ children }) => <QueryClientProvider client={client}><FeedbackProvider>{children}</FeedbackProvider></QueryClientProvider> }) };
}
function furnitureRadio(name: "Yes" | "No") {
  return within(screen.getByRole("radiogroup", { name: /Do you have existing furniture/ })).getByRole("radio", { name });
}
function assistanceRadio(name: "Yes" | "No") {
  return within(screen.getByRole("radiogroup", { name: /Need Lisno assistance/ })).getByRole("radio", { name });
}
function roomsButton() {
  return screen.getByRole("button", { name: /Select rooms/ });
}
describe("Client-owned existing furniture", () => {
  it.each([true, false])("records explicit existing furniture choice without a manufactured charge: %s", async hasFurniture => {
    const data = fixture(); delete data.stage.operational!.clientFurnitureRequest;
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ version: 9 }); const { client } = setup(data); const invalidations = vi.spyOn(client, "invalidateQueries"); const user = userEvent.setup();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(furnitureRadio(hasFurniture ? "Yes" : "No"));
    if (hasFurniture) {
      const picker = roomsButton();
      picker.focus();
      await user.keyboard("{Enter}");
      expect(picker).toHaveAttribute("aria-expanded", "true");
      await user.click(screen.getByRole("checkbox", { name: "Living room" }));
      await user.click(screen.getByRole("checkbox", { name: "Bedroom" }));
      await user.keyboard("{Escape}");
      expect(picker).toHaveFocus();
      await user.click(screen.getByRole("button", { name: "Remove Living room" }));
      await user.click(assistanceRadio("Yes"));
      expect(screen.getByText("₹3,000")).toBeVisible();
      expect(screen.getByRole("button", { name: "Acknowledge and request" })).toBeEnabled();
    } else {
      expect(screen.queryByRole("button", { name: /Select rooms/ })).not.toBeInTheDocument();
    }
    expect((await axe.run(screen.getByRole("form"), { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/projects/project-a/design-workflow/actions", expect.objectContaining({ expectedVersion: 8, action: "furniture_choice", data: hasFurniture ? { hasFurniture: true, roomIds: ["bedroom"], needsAssistance: true } : { hasFurniture: false } }), { showGlobalLoader: false }));
    await waitFor(() => expect(invalidations).toHaveBeenCalledWith({ queryKey: ["client", "estimates"] }));
  });
  it("confirms the fee for an earlier assistance request without resubmitting room choices", async () => {
    const data = fixture({ id: "furniture_fee_confirm", label: "Acknowledge visit fee", actor: "client", requiresProof: false });
    Object.assign(data.stage.operational!.clientFurnitureRequest!, { hasFurniture: true, needsAssistance: true });
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ version: 9 });
    const { client } = setup(data);
    const invalidations = vi.spyOn(client, "invalidateQueries");
    const user = userEvent.setup();
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.getByText("₹3,000")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Acknowledge visit fee" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/projects/project-a/design-workflow/actions", {
      expectedVersion: 8, stageId: "furniture", action: "furniture_fee_confirm", data: {}, idempotencyKey: expect.any(String)
    }, { showGlobalLoader: false }));
    await waitFor(() => expect(invalidations).toHaveBeenCalledWith({ queryKey: ["client", "estimates"] }));
    expect(screen.getByRole("button", { name: "Acknowledge visit fee" })).toBeDisabled();
  });

  it("shows the server-recorded visit fee after assistance is confirmed", () => {
    const data = fixture();
    data.stage.operational!.availableActions = [];
    Object.assign(data.stage.operational!.clientFurnitureRequest!, { hasFurniture: true, needsAssistance: true, assistanceFeePaise: 300_000 });
    setup(data);
    expect(screen.getByText("Lisno assistance requested. ₹3,000 per visit before GST.")).toBeVisible();
  });
  it("keeps the Designer read-only until the Client asks for assistance", () => {
    const data = fixture({ id: "furniture_request", label: "Request existing furniture details", actor: "designer", requiresProof: false });
    delete data.stage.operational!.clientFurnitureRequest;
    setup(data);
    expect(screen.getByText("Awaiting the Client’s furniture confirmation.")).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("form")).toBeNull();
  });
  it("requires a project room when the Client confirms existing furniture", async () => {
    const data = fixture(); delete data.stage.operational!.clientFurnitureRequest;
    const post = vi.spyOn(apiClient, "post"); setup(data); const user = userEvent.setup();
    await user.click(furnitureRadio("Yes"));
    await user.click(assistanceRadio("No"));
    await user.click(screen.getByRole("button", { name: "Confirm existing furniture" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Select at least one room.");
    expect(post).not.toHaveBeenCalled();
  });
  it("shows an empty room list and prevents saving an incomplete furniture choice", async () => {
    const data = fixture();
    data.workflow.furnitureRooms = [];
    delete data.stage.operational!.clientFurnitureRequest;
    const post = vi.spyOn(apiClient, "post");
    setup(data);
    const user = userEvent.setup();

    await user.click(furnitureRadio("Yes"));
    expect(screen.getByText("No approved project rooms are available.")).toBeVisible();
    await user.click(assistanceRadio("No"));
    await user.click(screen.getByRole("button", { name: "Confirm existing furniture" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Select at least one room.");
    expect(post).not.toHaveBeenCalled();
  });
  it("lets the Client confirm personal furniture dimensions without estimate items or a document", async () => {
    const data = fixture({ id: "furniture_upload", label: "Enter furniture dimensions", actor: "client", requiresProof: false });
    Object.assign(data.stage.operational!.clientFurnitureRequest!, { hasFurniture: true, needsAssistance: false });
    vi.spyOn(apiClient, "get").mockResolvedValue([{ id: "uom-mm", name: "Millimetres", code: "mm", decimalScale: 3 }]);
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ version: 9 }); setup(data); const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Enter furniture dimensions" }));
    expect(screen.queryByRole("checkbox", { name: "Bedroom" })).not.toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Item name in Living room" }), "Existing sofa");
    await user.selectOptions(screen.getByRole("combobox", { name: "Dimension unit for item 1" }), "mm");
    await user.type(screen.getByRole("textbox", { name: "Length for item 1" }), "2100");
    await user.type(screen.getByRole("textbox", { name: "Width for item 1" }), "900");
    fireEvent.submit(screen.getByRole("form"));
    expect(screen.getByRole("alert")).toHaveTextContent("Confirm that you have checked"); expect(post).not.toHaveBeenCalled();
    await user.click(screen.getByRole("checkbox", { name: /I have checked and confirm/ }));
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0]![1]).toMatchObject({ action: "furniture_upload", expectedVersion: 8, data: { confirmed: true, rooms: [{ roomId: "living", items: [{ id: expect.any(String), name: "Existing sofa", dimensionUnit: "mm", measurementType: "dimensions", length: 2100, width: 900 }] }] } });
    expect(JSON.stringify(post.mock.calls[0]![1])).not.toContain("estimateItemId");
  });
  it("reviews only the assisted submission's exact room and version", async () => {
    const data = fixture({ id: "furniture_dimensions_approve", label: "Approve furniture dimensions", actor: "client", requiresProof: false });
    Object.assign(data.stage.operational!.clientFurnitureRequest!, { hasFurniture: true, needsAssistance: true });
    data.stage.operational!.rooms![0]!.dimensions = { submissionEventId: "assisted-round", revision: 2, status: "pending", provenance: "designer_assisted", submittedAt: "2026-10-30T11:00:00Z", items: [{ id: "sofa", name: "Sofa", uomId: "mm", unit: "mm", length: 2000, width: 900 }] };
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ version: 9 }); setup(data); const user = userEvent.setup();
    expect(screen.getByRole("region", { name: "Living room submitted dimensions" })).toHaveTextContent("Sofa");
    await user.click(screen.getByRole("button", { name: "Approve furniture dimensions" }));
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0]![1]).toMatchObject({ expectedVersion: 8, data: { submissions: [{ roomId: "living", submissionEventId: "assisted-round" }] } });
  });
  it("requires evidence for Designer assistance and sends count items for Client review without self-confirmation", async () => {
    const data = fixture({ id: "furniture_upload", label: "Submit assisted dimensions", actor: "designer", requiresProof: true });
    Object.assign(data.stage.operational!.clientFurnitureRequest!, { hasFurniture: true, needsAssistance: true });
    vi.spyOn(apiClient, "get").mockResolvedValue([{ id: "uom-count", name: "Number", code: "nos", decimalScale: 0 }]);
    const post = vi.spyOn(apiClient, "postMultipartWithProgress").mockResolvedValue({ version: 9 }); setup(data); const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Submit assisted dimensions" }));
    await user.type(screen.getByRole("textbox", { name: "Item name in Living room" }), "Chairs");
    await user.selectOptions(screen.getByRole("combobox", { name: "Measurement type for item 1" }), "count");
    await user.selectOptions(screen.getByRole("combobox", { name: "Unit for item 1" }), "uom-count");
    await user.type(screen.getByRole("textbox", { name: "Count for item 1" }), "4");
    expect(screen.queryByRole("checkbox", { name: /I have checked and confirm/ })).not.toBeInTheDocument();
    fireEvent.submit(screen.getByRole("form"));
    expect(screen.getByRole("alert")).toHaveTextContent("Attach the required evidence"); expect(post).not.toHaveBeenCalled();
    await user.upload(screen.getByLabelText("Furniture dimensions evidence", { exact: false }), new File(["dimensions"], "furniture.pdf", { type: "application/pdf" }));
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    const body = JSON.parse(String(post.mock.calls[0]![1].get("data")));
    expect(body).toEqual({ rooms: [{ roomId: "living", items: [{ id: expect.any(String), name: "Chairs", uomId: "uom-count", measurementType: "count", quantity: 4 }] }] });
    expect(await screen.findByText("Dimensions submitted for Client approval.")).toBeVisible();
  });
  it("preserves an unsaved choice on a stale workflow and reloads current room selections", async () => {
    const post = vi.spyOn(apiClient, "post"); const { workflow, stage, rerender } = setup(); const user = userEvent.setup();
    const trigger = screen.getByRole("button", { name: "Confirm existing furniture" });
    await user.click(furnitureRadio("No"));
    rerender(<WorkflowStageActions workflow={workflow} stage={{ ...stage, operational: { ...stage.operational!, version: 9 } }} presentation="client" />);
    expect(screen.getByRole("alert")).toHaveTextContent("workflow changed");
    expect(furnitureRadio("No")).toBeChecked();
    expect(trigger).toBeDisabled();
    fireEvent.submit(screen.getByRole("form")); expect(post).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Review current furniture details" }));
    await user.click(furnitureRadio("Yes"));
    await user.click(roomsButton());
    expect(screen.getByRole("checkbox", {name: "Living room"})).toBeChecked();
    expect(screen.getByRole("checkbox", {name: "Bedroom"})).not.toBeChecked();
  });
});
