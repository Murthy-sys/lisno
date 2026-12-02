import { useState } from "react";
import { MaterialSelectionDetail as MaterialSelectionDetailView } from "./MaterialSelectionDetail";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { apiClient, ApiError } from "../../api/client";
import { ProjectMaterialSelectionsPanel } from "./ProjectMaterialSelectionsPanel";
import * as api from "./materialSelectionsApi";
import type { MaterialSelectionConfiguredRow, MaterialSelectionConfigureCommand, MaterialSelectionDetail, MaterialSelectionRound, MaterialSelectionsView } from "./materialSelectionsApi";

vi.mock("./materialSelectionsApi", async actual => ({ ...await actual<typeof api>(), getMaterialSelections: vi.fn(), getMaterialSelectionCandidates: vi.fn(), addMaterialSelection: vi.fn(), initializeMaterialSelectionImages: vi.fn(), configureMaterialSelection: vi.fn(), saveMaterialSelectionDraft: vi.fn(), actOnMaterialSelection: vi.fn(), uploadMaterialSelectionImage: vi.fn(), removeMaterialSelectionImage: vi.fn(), prepareMaterialSelectionRow: vi.fn(), uploadMaterialSelectionRowImage: vi.fn(), actOnMaterialSelectionRow: vi.fn(), removeMaterialSelectionRowImage: vi.fn() }));
vi.mock("./useRefreshDesignWorkflow", () => ({ useRefreshDesignWorkflow: () => vi.fn().mockResolvedValue(undefined) }));
const materials = [{ id: "material-a", description: "Oak finish", brandName: "Brand A", materialTypeName: "Laminate", packSize: "20 sheets" }, { id: "material-b", description: "Walnut finish", brandName: "Brand B", materialTypeName: "Laminate", packSize: "Box 10 XL" }];
function round(status: MaterialSelectionRound["status"] = "published"): MaterialSelectionRound {
  return { id: "round-a", optionMode: "catalogue", number: 1, status, createdAt: "2026-11-29T10:00:00Z", submittedAt: status === "draft" ? null : "2026-11-29T11:00:00Z", approvedAt: status === "approved" ? "2026-11-29T12:00:00Z" : null, decidedAt: null, selectedOptionId: status === "approved" ? "option-2" : null, decisionNote: null,
    options: materials.map((material, index) => ({ id: index ? "option-2" : "option-1", materialItemId: material.id, material, note: `Finish ${index + 1}`, image: { id: `image-${index}`, filename: `sample-${index}.png`, mimeType: "image/png", byteSize: 50 } })) };
}
function item(status: MaterialSelectionDetail["status"] = "awaiting_client"): MaterialSelectionDetail {
  return { projectId: "project-a", origin: "automatic", requiresPhysicalApproval: true, id: "selection-a", lineItemId: "line-a", mainLineId: "main-a", lineName: "Joinery", roomId: "room-a", roomName: "Kitchen", version: 3, sourceToken: "source-a", status, issues: [], availableMaterials: [], configuredMaterials: [], preparationMode: "image_only", preparationSourceToken: "prep-source", rounds: [round()], currentRoundId: "round-a", availableActions: ["approve", "request_changes"] };
}
const configuredRows: MaterialSelectionConfiguredRow[] = materials.map(material => ({ ...material, minimumOrderQuantity: 1, selectable: true, issues: [] }));
function configuredItem(rows = configuredRows): MaterialSelectionDetail {
  return { ...item("needs_options"), version: 0, rounds: [], currentRoundId: null, configuredMaterials: rows,
    preparationMode: "configured", preparationSourceToken: "configured-preparation", availableActions: ["configure_materials"] };
}
function configuredResult(data: MaterialSelectionDetail, command: MaterialSelectionConfigureCommand): MaterialSelectionDetail {
  const old = data.rounds.find(value => value.id === data.currentRoundId);
  return { ...data, version: data.version + 1, sourceToken: "configured-pair", currentRoundId: "round-a", availableActions: ["configure_materials", "upload_image", "remove_image", "publish"],
    rounds: [{ ...round("draft"), optionMode: "configured", options: command.options.map(option => {
      const row = data.configuredMaterials.find(row => row.id === option.materialItemId)!;
      const previous = old?.options.find(value => value.id === option.id);
      return { id: option.id, materialItemId: row.id, material: null, configuredMaterial: { id: row.id, description: row.description!, brandName: row.brandName!, materialTypeName: row.materialTypeName!, packSize: row.packSize, minimumOrderQuantity: row.minimumOrderQuantity }, note: "",
        image: option.retainImageId === previous?.image?.id || old?.optionMode === "configured" && previous?.materialItemId === row.id ? previous?.image ?? null : null };
    }) }] };
}
let server: MaterialSelectionsView;
const createUrl = vi.fn(() => "blob:material-image"); const revokeUrl = vi.fn();
function setup(data: MaterialSelectionDetail = item(), options: { canPrepare?: boolean; readOnly?: boolean; presentation?: "client" | "designer" } = {}) {
  server = { projectId: "project-a", kickoffAvailable: true, readOnly: options.readOnly ?? false, canPrepare: options.canPrepare ?? false, pendingCount: data.status === "approved" ? 0 : 1, issues: [], items: [data] };
  vi.mocked(api.getMaterialSelections).mockImplementation(async projectId => ({ ...server, projectId, items: server.items.filter(value => value.projectId === projectId) }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  const presentation = options.presentation ?? (options.canPrepare ? "designer" : "client");
  const view = render(<QueryClientProvider client={client}><ProjectMaterialSelectionsPanel projectId="project-a" identity="actor-a" presentation={presentation} /></QueryClientProvider>);
  return { ...view, client, rerenderProject: (projectId: string, identity = "actor-a") => view.rerender(<QueryClientProvider client={client}><ProjectMaterialSelectionsPanel projectId={projectId} identity={identity} presentation={presentation} /></QueryClientProvider>) };
}
function panelToggle() {
  return screen.getByRole("button", { name: /^Material selections/i });
}
function setupExpanded(...args: Parameters<typeof setup>) {
  const view = setup(...args);
  fireEvent.click(panelToggle());
  return view;
}
// Older configured drafts have their own editor. The Designer panel now gates those responses on row API availability.
function setupLegacyEditor(initial: MaterialSelectionDetail) {
  server = { projectId: initial.projectId, kickoffAvailable: true, readOnly: false, canPrepare: true, pendingCount: 0, issues: [], items: [initial] };
  function LegacyEditor() {
    const [detail, setDetail] = useState(initial);
    return <><strong>{detail.lineName}</strong><MaterialSelectionDetailView detail={detail} canPrepare readOnly={false} refreshing={false}
      onSaved={async saved => setDetail(saved)} onRefresh={async () => setDetail(server.items[0]!)} /></>;
  }
  return render(<LegacyEditor />);
}
async function open() { expect(await screen.findByText("Joinery")).toBeVisible(); }
async function loadedImages() { await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(2)); screen.getAllByRole("img").forEach(image => fireEvent.load(image)); }
function saveResult(data: MaterialSelectionDetail) { server = { ...server, items: [data] }; return data; }
beforeEach(() => {
  vi.clearAllMocks(); window.history.replaceState(null, "", window.location.pathname);
  vi.mocked(api.getMaterialSelectionCandidates).mockResolvedValue({ projectId: "project-a", canAdd: true, issues: [], items: [] });
  vi.stubGlobal("URL", { createObjectURL: createUrl, revokeObjectURL: revokeUrl });
  vi.spyOn(apiClient, "getBlob").mockResolvedValue({ blob: new Blob(["image"], { type: "image/png" }), filename: "sample.png" });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("material selections expansion panel", () => {
  it("starts collapsed, shows the Client count, and retains a photo choice across toggles and refreshes", async () => {
    const user = userEvent.setup();
    const view = setup();
    const toggle = panelToggle();
    expect(await screen.findByText("1 pending")).toBeVisible();
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    const body = document.getElementById(toggle.getAttribute("aria-controls")!);
    expect(body).not.toBeVisible();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();

    await user.tab();
    expect(toggle).toHaveFocus();
    await user.keyboard("{Enter}");
    const choice = await screen.findByRole("radio", { name: /Select option 2/ });
    await user.click(choice);
    await user.click(toggle);
    await act(async () => { await view.client.invalidateQueries({ queryKey: api.materialSelectionKeys.all }); });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveFocus();
    expect(choice).not.toBeVisible();
    await user.keyboard(" ");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(choice).toBeVisible();
    expect(choice).toBeChecked();
  });

  it("opens a Designer section link and keeps Add Main Line inside the expandable content", async () => {
    const user = userEvent.setup();
    setup(rowItem(), { canPrepare: true });
    const toggle = panelToggle();
    expect(toggle).toHaveAccessibleDescription("Upload photos and share material options with the client for approval.");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: "Add Main Line" })).not.toBeInTheDocument();
    await act(async () => {
      window.history.replaceState(null, "", "#material-selections");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await waitFor(() => expect(toggle).toHaveAttribute("aria-expanded", "true"));
    expect(await screen.findByRole("button", { name: "Add Main Line" })).toBeVisible();
    await waitFor(() => expect(document.getElementById("material-selections")).toHaveFocus());
    await user.click(toggle);
    expect(screen.queryByRole("button", { name: "Add Main Line" })).not.toBeInTheDocument();
  });

  it("opens an item link on arrival, focuses the loaded item once, and respects a later manual collapse", async () => {
    const user = userEvent.setup();
    let resolve!: (data: MaterialSelectionsView) => void;
    vi.mocked(api.getMaterialSelections).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
    window.history.replaceState(null, "", "#material-selection-selection-a");
    const view = setup();
    const toggle = panelToggle();
    await act(async () => { resolve(server); });
    const row = await screen.findByRole("article", { name: "Joinery" });
    await waitFor(() => expect(row).toHaveFocus());
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    await user.click(toggle);
    await act(async () => { await view.client.invalidateQueries({ queryKey: api.materialSelectionKeys.all }); });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveFocus();
  });
  it.each([true, false])("waits for a linked row across an empty result, with manual collapse %s", async collapse => {
    const user = userEvent.setup();
    vi.mocked(api.getMaterialSelections).mockImplementationOnce(async () => ({ ...server, items: [] }));
    window.history.replaceState(null, "", "#material-selection-selection-a");
    const view = setup();
    const toggle = panelToggle();
    expect(await screen.findByText("No material selections are awaiting action for this project.")).toBeVisible();
    if (collapse) await user.click(toggle);
    await act(async () => { await view.client.invalidateQueries({ queryKey: api.materialSelectionKeys.all }); });
    if (collapse) {
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(toggle).toHaveFocus();
      expect(screen.queryByRole("article")).not.toBeInTheDocument();
      const link = render(<a href="#material-selection-selection-a">Open this material</a>);
      await user.click(link.getByRole("link", { name: "Open this material" }));
    }
    const row = await screen.findByRole("article", { name: "Joinery" });
    await waitFor(() => expect(row).toHaveFocus());
  });

});

describe("project material selections", () => {
  it("requires one explicit choice and both readable images; approves the selected option once", async () => {
    const user = userEvent.setup(); const data = item(); const view = setupExpanded(data); await open();
    expect(screen.getAllByRole("radio").every(input => !(input as HTMLInputElement).checked)).toBe(true);
    const approve = screen.getByRole("button", { name: "Approve selected material" }); expect(approve).toBeDisabled();
    await user.click(screen.getByRole("radio", { name: /Select option 1/ })); expect(approve).toBeDisabled(); await loadedImages();
    await user.click(screen.getByRole("radio", { name: /Select option 2/ })); expect(screen.getByRole("radio", { name: /Select option 1/ })).not.toBeChecked();
    vi.mocked(api.actOnMaterialSelection).mockImplementation(async () => saveResult({ ...data, version: 4, status: "approved", availableActions: [], rounds: [round("approved")] }));
    await user.click(approve);
    await waitFor(() => expect(api.actOnMaterialSelection).toHaveBeenCalledWith("project-a", "selection-a", "round-a", { expectedVersion: 3, sourceToken: "source-a", idempotencyKey: expect.any(String), action: "approve", optionId: "option-2" }));
    expect(await screen.findByText("Approved material", { exact: true })).toBeVisible();
    expect(screen.getByText("Walnut finish", { exact: true })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Approve selected material" })).not.toBeInTheDocument(); expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect((await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });
  it("image enlargement does not select or approve, and returns focus", async () => {
    const user = userEvent.setup(); setupExpanded(); await open(); await loadedImages(); const enlarge = screen.getByRole("button", { name: "Enlarge Option 1 material" });
    await user.click(enlarge); expect(screen.getByRole("dialog", { name: "Option 1 material" })).toBeVisible(); await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(); expect(enlarge).toHaveFocus(); expect(api.actOnMaterialSelection).not.toHaveBeenCalled(); expect(screen.getByRole("radio", { name: /Select option 1/ })).not.toBeChecked();
  });
  it("retries the same Client approval after an unknown result", async () => {
    const user = userEvent.setup(); setupExpanded(); await open(); await loadedImages();
    expect(screen.queryByRole("button", { name: "Request changes" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Reason" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /Select option 2/ }));
    vi.mocked(api.actOnMaterialSelection).mockRejectedValueOnce(new Error("connection lost"))
      .mockImplementationOnce(async () => saveResult({ ...item("approved"), version: 4, availableActions: [], rounds: [round("approved")] }));
    await user.click(screen.getByRole("button", { name: "Approve selected material" }));
    await user.click(await screen.findByRole("button", { name: "Retry saved action" }));
    await waitFor(() => expect(api.actOnMaterialSelection).toHaveBeenCalledTimes(2));
    expect(vi.mocked(api.actOnMaterialSelection).mock.calls[0]).toEqual(vi.mocked(api.actOnMaterialSelection).mock.calls[1]);
    expect(vi.mocked(api.actOnMaterialSelection).mock.calls[0]![3]).toMatchObject({ action: "approve", optionId: "option-2" });
  });
  it("uploads directly with no catalogue controls, notes or preliminary save", async () => {
    const user = userEvent.setup(); const data = { ...item("needs_options"), version: 0, rounds: [], currentRoundId: null, availableActions: ["initialize_images"] as MaterialSelectionDetail["availableActions"] };
    const view = setupExpanded(data, { canPrepare: true, presentation: "designer" }); await open();
    expect(screen.queryByRole("combobox", { name: /Material for option/ })).not.toBeInTheDocument(); expect(screen.queryByRole("textbox")).not.toBeInTheDocument(); expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    expect(api.initializeMaterialSelectionImages).not.toHaveBeenCalled();
    const initialized = { ...data, version: 1, sourceToken: "image-source", rounds: [{ ...round("draft"), optionMode: "image_only" as const, options: round("draft").options.map(option => ({ ...option, material: null, materialItemId: null, note: "", image: null })) }], currentRoundId: "round-a", availableActions: ["upload_image", "publish"] as MaterialSelectionDetail["availableActions"] };
    vi.mocked(api.initializeMaterialSelectionImages).mockResolvedValue(initialized);
    vi.mocked(api.uploadMaterialSelectionImage).mockImplementation(async () => saveResult({ ...initialized, version: 2 }));
    const file = new File(["image"], "sample.png", { type: "image/png" }); await user.upload(screen.getByLabelText("Upload image for option 1"), file);
    await waitFor(() => expect(api.uploadMaterialSelectionImage).toHaveBeenCalledWith("project-a", "selection-a", "round-a", "option-1", expect.objectContaining({ expectedVersion: 1, sourceToken: "image-source" }), file, expect.any(AbortSignal), expect.any(Function)));
    expect(api.initializeMaterialSelectionImages).toHaveBeenCalledWith("project-a", "selection-a", expect.objectContaining({ expectedVersion: 0 }));
    expect((await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });
  it("requires saved images before publish and uploads to the selected slot", async () => {
    const user = userEvent.setup(); const draft = { ...round("draft"), optionMode: "image_only" as const, options: round("draft").options.map(option => ({ ...option, image: null })) };
    const data = { ...item("needs_options"), availableMaterials: materials, configuredMaterials: [], preparationMode: "image_only" as const, preparationSourceToken: "prep-source", rounds: [draft], availableActions: ["save_draft", "upload_image", "publish"] as MaterialSelectionDetail["availableActions"] };
    setupExpanded(data, { canPrepare: true }); await open(); expect(screen.getByRole("button", { name: "Send to Client" })).toBeDisabled();
    vi.mocked(api.uploadMaterialSelectionImage).mockImplementation(async () => saveResult({ ...data, version: 4, rounds: [{ ...draft, options: [round("draft").options[0]!, draft.options[1]!] }] }));
    const file = new File(["image"], "oak.png", { type: "image/png" }); await user.upload(screen.getByLabelText("Upload image for option 1"), file);
    await waitFor(() => expect(api.uploadMaterialSelectionImage).toHaveBeenCalledWith("project-a", "selection-a", "round-a", "option-1", expect.objectContaining({ expectedVersion: 3, sourceToken: "source-a" }), file, expect.any(AbortSignal), expect.any(Function)));
    expect(screen.getByRole("button", { name: "Send to Client" })).toBeDisabled();
  });
  it("keeps approved rounds and previous revisions readonly with enlargeable images", async () => {
    const data = { ...item("approved"), availableActions: [], rounds: [{ ...round("changes_requested"), id: "earlier", number: 1 }, { ...round("approved"), number: 2 }] };
    const user = userEvent.setup(); setupExpanded(data, { readOnly: true }); await open(); await waitFor(() => expect(screen.getAllByRole("img").length).toBeGreaterThan(0));
    screen.getAllByRole("img").forEach(image => fireEvent.load(image)); expect(screen.queryByRole("radio")).not.toBeInTheDocument(); expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Materials for Joinery" })).getByRole("button", { name: "Enlarge Option 1 material" })).toBeEnabled();
    await user.click(screen.getByText("Previous revisions (1)"));
    const history = within(screen.getByRole("table", { name: "Previous revisions for Joinery" }));
    expect(history.getByText("Revision 1 · Changes requested")).toBeVisible();
    expect(history.getByRole("button", { name: "Enlarge Option 1 material" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Approve selected|Send options|Save draft/ })).not.toBeInTheDocument();
  });
  it("shows historical approvals while the current material selection needs options", async () => {
    const data: MaterialSelectionDetail = {
      ...item("needs_options"),
      availableActions: [],
      currentRoundId: "draft",
      rounds: [{ ...round("approved"), id: "previous-one" }, { ...round("changes_requested"), id: "previous-two", number: 2 },
        { ...round("draft"), id: "draft", number: 3 }]
    };
    const user = userEvent.setup();
    setupExpanded(data, { presentation: "client" });
    await open();

    expect(screen.getByText("Kitchen")).toBeVisible();
    expect(screen.getByText("Needs options")).toBeVisible();
    expect(screen.queryByRole("table", { name: "Materials for Joinery" })).not.toBeInTheDocument();

    const disclosure = screen.getByText("Previous revisions (2)").closest("summary")!;
    const historyName = "Previous revisions for Joinery";
    const details = disclosure.parentElement as HTMLDetailsElement;
    expect(details.open).toBe(false);
    await user.click(disclosure);
    expect(details.open).toBe(true);
    const history = within(screen.getByRole("table", { name: historyName }));
    expect(history.getAllByRole("columnheader").map(header => header.textContent)).toEqual(["Material", "Brand", "Material options", "Status"]);
    expect(history.getByText("Revision 1 · Approved")).toBeVisible();
    expect(history.getByText("Revision 2 · Changes requested")).toBeVisible();
    expect(history.getByText("Approved material", { exact: true })).toBeVisible();
    expect(history.queryByText(/Revision 3/)).not.toBeInTheDocument();
    expect(history.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve selected material" })).not.toBeInTheDocument();
  });
  it("blocks approval while images fail, with an explicit retry", async () => {
    vi.mocked(apiClient.getBlob).mockRejectedValue(new Error("image unavailable")); setupExpanded(); await open();
    expect((await screen.findAllByText("Image unavailable. Reload it before approving.")).length).toBe(2);
    await userEvent.setup().click(screen.getByRole("radio", { name: /Select option 1/ })); expect(screen.getByRole("button", { name: "Approve selected material" })).toBeDisabled();
  });
  it("does not invent options or actions when configuration needs attention", async () => {
    setupExpanded({ ...item("configuration_issue"), availableActions: [], rounds: [], currentRoundId: null, issues: ["Add two materials in Configuration."] }, { canPrepare: true }); await open();
    expect(screen.getByText("Add two materials in Configuration.")).toBeVisible(); expect(screen.queryByRole("combobox", { name: /Material for option/ })).not.toBeInTheDocument(); expect(screen.queryByRole("button", { name: "Send to Client" })).not.toBeInTheDocument();
  });
  it("shows only submitted image-only options and keeps missing images out of approval", async () => {
    const data = item();
    const submitted = data.rounds[0]!;
    submitted.optionMode = "image_only";
    submitted.options = submitted.options.map(option => ({ ...option, material: null, configuredMaterial: null, materialItemId: null,
      image: option.id === "option-1" ? option.image : null }));
    setupExpanded(data, { presentation: "client" });
    const table = within(await screen.findByRole("table", { name: "Materials for Joinery" }));
    expect(table.getByText("Image not provided.")).toBeVisible();
    expect(table.getByRole("radio", { name: "Select option 2" })).toBeDisabled();
    fireEvent.load(await table.findByRole("img"));
    await userEvent.click(table.getByRole("radio", { name: "Select option 1" }));
    expect(table.getByRole("button", { name: "Approve selected material" })).toBeDisabled();
    expect(table.queryByText(/Oak finish|Brand A|MOQ|Pack size/i)).not.toBeInTheDocument();
  });
  it("retains the image and exact upload command after initialization succeeds but upload result is unknown", async () => {
    const user = userEvent.setup(); const data = { ...item("needs_options"), version: 0, rounds: [], currentRoundId: null, availableActions: ["initialize_images"] as MaterialSelectionDetail["availableActions"] };
    setupExpanded(data, { canPrepare: true }); await open();
    const initialized = { ...data, version: 1, sourceToken: "image-source", rounds: [{ ...round("draft"), optionMode: "image_only" as const }], currentRoundId: "round-a", availableActions: ["upload_image"] as MaterialSelectionDetail["availableActions"] };
    vi.mocked(api.initializeMaterialSelectionImages).mockResolvedValue(initialized);
    vi.mocked(api.uploadMaterialSelectionImage).mockRejectedValueOnce(new Error("lost response")).mockImplementationOnce(async () => saveResult({ ...initialized, version: 2 }));
    const file = new File(["image"], "retained.png", { type: "image/png" }); await user.upload(screen.getByLabelText("Upload image for option 2"), file);
    await user.click(await screen.findByRole("button", { name: "Retry saved action" }));
    await waitFor(() => expect(api.uploadMaterialSelectionImage).toHaveBeenCalledTimes(2));
    expect(api.initializeMaterialSelectionImages).toHaveBeenCalledTimes(1);
    const calls = vi.mocked(api.uploadMaterialSelectionImage).mock.calls;
    expect(calls[1]!.slice(0, 6)).toEqual(calls[0]!.slice(0, 6)); expect(calls[1]![5]).toBe(file);
  });
  it("retains the selected file after stale-source rejection and retries against refreshed details", async () => {
    const user = userEvent.setup(); const data = { ...item("needs_options"), rounds: [{ ...round("draft"), optionMode: "image_only" as const }], availableActions: ["upload_image"] as MaterialSelectionDetail["availableActions"] };
    setupExpanded(data, { canPrepare: true }); await open();
    vi.mocked(api.uploadMaterialSelectionImage).mockImplementationOnce(async () => { server = { ...server, items: [{ ...data, version: 7, sourceToken: "fresh" }] }; throw new ApiError(409, "STALE", "Changed"); }).mockImplementationOnce(async () => saveResult({ ...data, version: 8 }));
    const file = new File(["image"], "retained.png", { type: "image/png" }); await user.upload(screen.getByLabelText("Replace image for option 1"), file);
    await user.click(await screen.findByRole("button", { name: "Use latest details" })); await user.click(screen.getByRole("button", { name: "Retry image upload" }));
    await waitFor(() => expect(api.uploadMaterialSelectionImage).toHaveBeenCalledTimes(2));
    expect(vi.mocked(api.uploadMaterialSelectionImage).mock.calls[1]![4]).toMatchObject({ expectedVersion: 7, sourceToken: "fresh" });
    expect(vi.mocked(api.uploadMaterialSelectionImage).mock.calls[1]![5]).toBe(file);
  });
  it("refreshes a stale image-only draft when the server requires initialization", async () => {
    const user = userEvent.setup(); const data = { ...item("needs_options"), rounds: [{ ...round("draft"), optionMode: "image_only" as const }], availableActions: ["initialize_images"] as MaterialSelectionDetail["availableActions"] };
    setupExpanded(data, { canPrepare: true }); await open();
    const fresh = { ...data, version: 4, sourceToken: "refreshed-source", availableActions: ["upload_image"] as MaterialSelectionDetail["availableActions"] };
    vi.mocked(api.initializeMaterialSelectionImages).mockResolvedValue(fresh); vi.mocked(api.uploadMaterialSelectionImage).mockImplementation(async () => saveResult({ ...fresh, version: 5 }));
    await user.upload(screen.getByLabelText("Replace image for option 1"), new File(["image"], "fresh.png", { type: "image/png" }));
    await waitFor(() => expect(api.uploadMaterialSelectionImage).toHaveBeenCalled());
    expect(api.initializeMaterialSelectionImages).toHaveBeenCalledTimes(1); expect(vi.mocked(api.uploadMaterialSelectionImage).mock.calls[0]![4]).toMatchObject({ expectedVersion: 4, sourceToken: "refreshed-source" });
  });
  it("adds a Main Line from the dropdown and excludes existing items", async () => {
    const user = userEvent.setup(); setupExpanded({ ...item(), availableActions: [] }, { canPrepare: true, presentation: "designer" });
    const candidate = { selectionId: "selection-b", lineItemId: "line-b", mainLineId: "main-b", lineName: "Wall finish", roomId: "room-b", roomName: "Bedroom", sourceToken: "source-b" };
    vi.mocked(api.getMaterialSelectionCandidates).mockResolvedValue({ projectId: "project-a", canAdd: true, issues: [], items: [{ ...candidate, selectionId: "selection-a", lineName: "Joinery", roomName: "Kitchen" }, candidate, { ...candidate, selectionId: "selection-c", lineName: "Flooring", roomName: "Study" }] });
    vi.mocked(api.addMaterialSelection).mockImplementation(async () => {
      const added = { ...item("needs_options"), ...candidate, id: candidate.selectionId, origin: "manual" as const, requiresPhysicalApproval: false, rounds: [{ ...round("draft"), optionMode: "image_only" as const, options: round("draft").options.map(option => ({ ...option, image: null })) }], availableActions: ["upload_image"] as MaterialSelectionDetail["availableActions"] };
      server = { ...server, items: [...server.items, added] }; return added;
    });
    const dropdown = await screen.findByRole("button", { name: "Add Main Line" });
    await waitFor(() => expect(dropdown).toBeEnabled());
    await user.click(dropdown);
    await screen.findByRole("menuitem", { name: /Wall finish.*Bedroom/ });
    expect(screen.queryByRole("menuitem", { name: /Joinery/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: /Wall finish.*Bedroom/ }));
    await waitFor(() => expect(api.addMaterialSelection).toHaveBeenCalledWith("project-a", expect.objectContaining({ selectionId: "selection-b", sourceToken: "source-b", expectedVersion: 0 })));
    expect(await screen.findByLabelText("Upload image for option 1")).toBeInTheDocument(); expect(screen.getAllByText("Wall finish")).toHaveLength(1); expect(screen.queryByRole("menuitem", { name: /Wall finish/ })).not.toBeInTheDocument(); expect(screen.getByText("Wall finish").closest("article")).toHaveFocus();
  });
  it("shows candidate empty/error states with a retry", async () => {
    const user = userEvent.setup(); setupExpanded(item(), { canPrepare: true });
    vi.mocked(api.getMaterialSelectionCandidates).mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ projectId: "project-a", canAdd: true, issues: [], items: [] });
    await user.click(await screen.findByRole("button", { name: "Retry Main Lines" }));
    expect(await screen.findByText("All Main Lines listed")).toBeInTheDocument(); expect(screen.getByRole("button", { name: "Add Main Line" })).toBeDisabled();
  });
  it("replays an uncertain manual add without a second request identity or duplicate row", async () => {
    const user = userEvent.setup(); setupExpanded(item(), { canPrepare: true });
    const candidate = { selectionId: "manual-b", lineItemId: "line-b", mainLineId: "main-b", lineName: "Wall finish", roomId: "bedroom", roomName: "Bedroom", sourceToken: "manual-source" };
    vi.mocked(api.getMaterialSelectionCandidates).mockResolvedValue({ projectId: "project-a", canAdd: true, issues: [], items: [candidate] });
    const added: MaterialSelectionDetail = { ...item("needs_options"), ...candidate, id: candidate.selectionId, origin: "manual", requiresPhysicalApproval: false, rounds: [], currentRoundId: null, availableActions: ["initialize_images"] };
    vi.mocked(api.addMaterialSelection).mockImplementationOnce(async () => { server = { ...server, items: [...server.items, added] }; throw new Error("lost response"); }).mockResolvedValueOnce(added);
    const dropdown = await screen.findByRole("button", { name: "Add Main Line" });
    await waitFor(() => expect(dropdown).toBeEnabled());
    await user.click(dropdown);
    await screen.findByRole("menuitem", { name: /Wall finish.*Bedroom/ });
    await user.click(screen.getByRole("menuitem", { name: /Wall finish.*Bedroom/ })); await user.click(await screen.findByRole("button", { name: "Retry Main Line request" }));
    await waitFor(() => expect(api.addMaterialSelection).toHaveBeenCalledTimes(2)); expect(vi.mocked(api.addMaterialSelection).mock.calls[1]).toEqual(vi.mocked(api.addMaterialSelection).mock.calls[0]);
    expect(screen.getAllByText("Wall finish")).toHaveLength(1);
  });
  it("shows image-only Client options without unavailable catalogue labels and sends only after both images load", async () => {
    const user = userEvent.setup(); const imageRound: MaterialSelectionRound = { ...round("draft"), optionMode: "image_only", options: round("draft").options.map(option => ({ ...option, material: null, materialItemId: null, note: "" })) };
    const data = { ...item("needs_options"), rounds: [imageRound], availableActions: ["upload_image", "publish"] as MaterialSelectionDetail["availableActions"] };
    setupExpanded(data, { canPrepare: true }); await open(); const send = screen.getByRole("button", { name: "Send to Client" }); expect(send).toBeDisabled(); await loadedImages(); expect(send).toBeEnabled();
    vi.mocked(api.actOnMaterialSelection).mockImplementation(async () => saveResult({ ...data, status: "awaiting_client", version: 4, rounds: [{ ...imageRound, status: "published" }], availableActions: [] }));
    await user.click(send); await waitFor(() => expect(api.actOnMaterialSelection).toHaveBeenCalledWith("project-a", "selection-a", "round-a", expect.objectContaining({ action: "publish" })));
    expect(screen.queryByText("Material unavailable")).not.toBeInTheDocument(); expect(screen.queryByRole("combobox", { name: /Material for option/ })).not.toBeInTheDocument();
  });
  it("starts a reasoned new revision without editing an approved round", async () => {
    const data = { ...item("approved"), availableMaterials: materials, configuredMaterials: [], preparationMode: "image_only" as const, preparationSourceToken: "prep-source", rounds: [round("approved")], availableActions: ["revise"] as MaterialSelectionDetail["availableActions"] };
    const user = userEvent.setup(); setupExpanded(data, { canPrepare: true, presentation: "designer" }); await open();
    expect(screen.queryByRole("combobox", { name: /Material for option/ })).not.toBeInTheDocument();
    await user.click(screen.getByText("More actions", { selector: "summary" })); await user.type(screen.getByRole("textbox", { name: "Reason" }), "Client requested another finish");
    vi.mocked(api.actOnMaterialSelection).mockImplementation(async () => saveResult({ ...data, version: 4, status: "needs_options", currentRoundId: "round-b", rounds: [...data.rounds, { ...round("draft"), optionMode: "image_only", id: "round-b", number: 2 }], availableActions: ["save_draft", "upload_image", "publish"] }));
    await user.click(screen.getByRole("button", { name: "Start new revision" }));
    await waitFor(() => expect(api.actOnMaterialSelection).toHaveBeenCalledWith("project-a", "selection-a", "round-a", expect.objectContaining({ action: "revise", note: "Client requested another finish", expectedVersion: 3 })));
    expect(await screen.findByLabelText("Replace image for option 1")).toBeInTheDocument();
    const history = screen.getByText("Previous material selections").closest("summary")!;
    expect(within(history).getByText("1 revision")).toBeVisible();
  });
  it("clears forms, images and cached content on project or identity change", async () => {
    const view = setupExpanded(); await open(); await loadedImages(); await userEvent.setup().click(screen.getByRole("radio", { name: /Select option 1/ }));
    view.rerenderProject("project-b", "actor-b"); await waitFor(() => expect(api.getMaterialSelections).toHaveBeenCalledWith("project-b", expect.any(AbortSignal)));
    expect(screen.queryByText("Joinery")).not.toBeInTheDocument(); expect(screen.queryByRole("radio")).not.toBeInTheDocument(); expect(revokeUrl).toHaveBeenCalled();
  });
  it("removes protected data when refresh denies access", async () => {
    const view = setupExpanded(); await open(); vi.mocked(api.getMaterialSelections).mockRejectedValue(new ApiError(403, "FORBIDDEN", "Denied"));
    await act(async () => { await view.client.invalidateQueries({ queryKey: api.materialSelectionKeys.all }); });
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be refreshed"); expect(screen.queryByText("Joinery")).not.toBeInTheDocument(); expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });
  it("recovers the configured material types when refreshing an older Designer response", async () => {
    const data = configuredItem([{ ...configuredRows[0]!, description: "material description" }, configuredRows[1]!]);
    const view = setupExpanded(data, { canPrepare: true, presentation: "designer" });
    expect(await screen.findByText(/refresh material selections to load uploads/i)).toBeVisible();
    expect(screen.queryByText("material description")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload Option 1" })).not.toBeInTheDocument();
    server.items = [rowItem()];
    await act(async () => { await view.client.invalidateQueries({ queryKey: api.materialSelectionKeys.all }); });
    expect(materialTableRow("Laminate")).toBeVisible();
    expect(materialTableRow("ACR")).toBeVisible();
    expect(screen.queryByText("Joinery")).not.toBeInTheDocument();
    expect(api.configureMaterialSelection).not.toHaveBeenCalled();
  });
  it("shows every saved row and requires two explicit choices when there are more than two", async () => {
    const user = userEvent.setup(); const data = configuredItem([...configuredRows, { ...configuredRows[0]!, id: "material-c", description: "Third finish" }, { ...configuredRows[0]!, id: "incomplete", description: "Unresolved finish", brandName: null, selectable: false, issues: ["Brand is unavailable."] }]);
    setupLegacyEditor(data); await open();
    expect(screen.getByText("Unresolved finish")).toBeVisible(); expect(screen.getByText("Brand is unavailable.")).toBeVisible();
    expect(screen.getByLabelText("Upload image for option 1")).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "Select Third finish · Brand A" }));
    await user.click(screen.getByRole("checkbox", { name: "Select Walnut finish · Brand B" }));
    expect(screen.getByRole("checkbox", { name: "Select Oak finish · Brand A" })).toBeDisabled(); expect(screen.getByLabelText("Upload image for option 1")).toBeEnabled();
    expect(within(screen.getByRole("group", { name: "Image option 1" })).getByText("Third finish")).toBeVisible();
    expect(within(screen.getByRole("group", { name: "Image option 2" })).getByText("Walnut finish")).toBeVisible();
    expect(api.configureMaterialSelection).not.toHaveBeenCalled();
  });
  it.each([0, 1])("shows the configured missing-options state with %s selectable materials", async count => {
    setupLegacyEditor({ ...configuredItem(configuredRows.slice(0, count)), availableActions: [] }); await open();
    expect(screen.getByText(count ? "Two selectable materials are needed. Update this Main Line in Configuration." : "No saved materials. Add two materials to this Main Line in Configuration.")).toBeVisible();
    expect(screen.getByLabelText("Upload image for option 1")).toBeDisabled(); expect(screen.getByRole("button", { name: "Send to Client" })).toBeDisabled();
    expect(api.initializeMaterialSelectionImages).not.toHaveBeenCalled();
  });
  it("requires explicit confirmation before attaching existing unlinked images to configured materials", async () => {
    const user = userEvent.setup(); const data = { ...configuredItem(), version: 3, currentRoundId: "round-a", rounds: [{ ...round("draft"), optionMode: "image_only" as const, options: round("draft").options.map(option => ({ ...option, material: null, materialItemId: null, note: "" })) }], availableActions: ["configure_materials", "remove_image"] as MaterialSelectionDetail["availableActions"] };
    setupLegacyEditor(data); await open();
    expect(screen.getAllByText("Existing image is not confirmed for this material.")).toHaveLength(2); expect(api.configureMaterialSelection).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Confirm image materials" })); expect(api.configureMaterialSelection).not.toHaveBeenCalled();
    await user.click(screen.getByRole("checkbox", { name: "Confirm this image for Oak finish" })); await user.click(screen.getByRole("checkbox", { name: "Confirm this image for Walnut finish" }));
    vi.mocked(api.configureMaterialSelection).mockImplementation(async (_project, _id, command) => saveResult(configuredResult(data, command)));
    await user.click(screen.getByRole("button", { name: "Confirm image materials" }));
    await waitFor(() => expect(api.configureMaterialSelection).toHaveBeenCalledWith("project-a", "selection-a", expect.objectContaining({ options: [{ id: "option-1", materialItemId: "material-a", retainImageId: "image-0" }, { id: "option-2", materialItemId: "material-b", retainImageId: "image-1" }] })));
    expect(screen.queryByText("Existing image is not confirmed for this material.")).not.toBeInTheDocument();
  });
  it("requires image reconfirmation when the server marks a configured pair stale even if public labels match", async () => {
    const data = configuredResult(configuredItem(), { expectedVersion: 0, sourceToken: "configured-preparation", idempotencyKey: "fixture", options: [{ id: "option-1", materialItemId: "material-a" }, { id: "option-2", materialItemId: "material-b" }] });
    data.rounds[0]!.options.forEach((option, index) => { option.image = round().options[index]!.image; }); data.availableActions = ["configure_materials", "remove_image"];
    setupLegacyEditor(data); await open();
    expect(screen.getAllByText("Existing image is not confirmed for this material.")).toHaveLength(2); expect(screen.getByRole("button", { name: "Send to Client" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Confirm this image for Oak finish" })).not.toBeChecked();
  });
  it("retries the exact configured command and then retains the upload command after an uncertain upload", async () => {
    const user = userEvent.setup(); const data = configuredItem(); setupLegacyEditor(data); await open();
    vi.mocked(api.configureMaterialSelection).mockRejectedValueOnce(new Error("configuration response lost")).mockImplementation(async (_project, _id, command) => configuredResult(data, command));
    vi.mocked(api.uploadMaterialSelectionImage).mockRejectedValueOnce(new Error("upload response lost")).mockImplementation(async () => saveResult({ ...data, version: 2 }));
    const file = new File(["image"], "retained.png", { type: "image/png" }); await user.upload(screen.getByLabelText("Upload image for option 2"), file);
    await user.click(await screen.findByRole("button", { name: "Retry saved action" })); await waitFor(() => expect(api.uploadMaterialSelectionImage).toHaveBeenCalledTimes(1));
    await user.click(await screen.findByRole("button", { name: "Retry saved action" })); await waitFor(() => expect(api.uploadMaterialSelectionImage).toHaveBeenCalledTimes(2));
    const configuredCalls = vi.mocked(api.configureMaterialSelection).mock.calls; expect(configuredCalls).toHaveLength(2); expect(configuredCalls[1]).toEqual(configuredCalls[0]);
    const uploads = vi.mocked(api.uploadMaterialSelectionImage).mock.calls; expect(uploads[1]!.slice(0, 6)).toEqual(uploads[0]!.slice(0, 6)); expect(uploads[1]![5]).toBe(file);
  });
  it("requires confirmation when a chosen material changes and preserves the other image binding", async () => {
    const user = userEvent.setup();
    const data = configuredResult(configuredItem([...configuredRows, { ...configuredRows[0]!, id: "material-c", description: "Third finish" }]), { expectedVersion: 0, sourceToken: "configured-preparation", idempotencyKey: "fixture", options: [{ id: "option-1", materialItemId: "material-a" }, { id: "option-2", materialItemId: "material-b" }] });
    data.rounds[0]!.options.forEach((option, index) => { option.image = round().options[index]!.image; });
    setupLegacyEditor(data); await open(); await loadedImages();
    await user.click(screen.getByRole("checkbox", { name: "Select Oak finish · Brand A" }));
    await user.click(screen.getByRole("checkbox", { name: "Select Third finish · Brand A" }));
    expect(screen.getAllByText("Existing image is not confirmed for this material.")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Send to Client" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Confirm image materials" }));
    expect(api.configureMaterialSelection).not.toHaveBeenCalled();
    await user.click(screen.getByRole("checkbox", { name: "Confirm this image for Third finish" }));
    vi.mocked(api.configureMaterialSelection).mockImplementation(async (_project, _id, command) => saveResult(configuredResult(data, command)));
    await user.click(screen.getByRole("button", { name: "Confirm image materials" }));
    await waitFor(() => expect(api.configureMaterialSelection).toHaveBeenCalledWith("project-a", "selection-a", expect.objectContaining({ options: [{ id: "option-1", materialItemId: "material-c", retainImageId: "image-0" }, { id: "option-2", materialItemId: "material-b" }] })));
  });
  it.each(["pair", "snapshot", "source", "version", "round"] as const)("does not upload a retained image when configure replay returns a changed %s", async change => {
    const user = userEvent.setup();
    const data: MaterialSelectionDetail = { ...configuredItem(), version: 3, currentRoundId: "round-a", rounds: [{ ...round("draft"), optionMode: "image_only", options: round("draft").options.map(option => ({ ...option, image: null, materialItemId: null, material: null })) }] };
    setupLegacyEditor(data); await open();
    vi.mocked(api.configureMaterialSelection).mockRejectedValueOnce(new Error("response lost")).mockImplementation(async (_project, _id, command) => {
      const current = configuredResult(data, command);
      const currentRound = current.rounds[0]!;
      if (change === "pair") { currentRound.options[0]!.materialItemId = "material-c"; currentRound.options[0]!.configuredMaterial!.id = "material-c"; }
      if (change === "snapshot") currentRound.options[0]!.configuredMaterial!.description = "Changed finish";
      if (change === "source") current.preparationSourceToken = "new-brand-identity";
      if (change === "version") current.version += 1;
      if (change === "round") { current.currentRoundId = "round-b"; currentRound.id = "round-b"; }
      return saveResult(current);
    });
    const file = new File(["image"], "retained.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Upload image for option 1"), file);
    await user.click(await screen.findByRole("button", { name: "Retry saved action" }));
    expect(await screen.findByRole("button", { name: "Use latest details" })).toBeVisible();
    expect(api.uploadMaterialSelectionImage).not.toHaveBeenCalled();
    expect(vi.mocked(api.configureMaterialSelection).mock.calls[1]).toEqual(vi.mocked(api.configureMaterialSelection).mock.calls[0]);
    await user.click(screen.getByRole("button", { name: "Use latest details" }));
    expect(screen.getByText(/Image retained: retained.png/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Retry image upload" })).toBeVisible();
    expect(api.uploadMaterialSelectionImage).not.toHaveBeenCalled();
  });
  it("keeps approved configured snapshots readonly despite different current Configuration values", async () => {
    const data = configuredResult(configuredItem(), { expectedVersion: 0, sourceToken: "configured-preparation", idempotencyKey: "fixture", options: [{ id: "option-1", materialItemId: "material-a" }, { id: "option-2", materialItemId: "material-b" }] });
    data.status = "approved"; data.rounds[0]!.status = "approved"; data.rounds[0]!.selectedOptionId = "option-2";
    data.rounds[0]!.options.forEach((option, index) => { option.image = round().options[index]!.image; });
    data.configuredMaterials = configuredRows.map(row => ({ ...row, description: "Changed current description" }));
    data.availableActions = []; setupExpanded(data, { readOnly: true }); await open(); await loadedImages();
    expect(screen.getByText("Oak finish")).toBeVisible();
    expect(screen.getByText("Walnut finish", { exact: true })).toBeVisible();
    expect(screen.getByText("Approved material", { exact: true })).toBeVisible();
    expect(screen.queryByText("Changed current description")).not.toBeInTheDocument();
    expect(screen.queryByText("Saved materials")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument(); expect(screen.queryByLabelText(/image for option/)).not.toBeInTheDocument();
    expect(screen.queryByText(/price|GST/i)).not.toBeInTheDocument();
    expect(api.configureMaterialSelection).not.toHaveBeenCalled();
  });
  it("shows submitted configured snapshots to the Client and retains the explicit single choice", async () => {
    const data = configuredResult(configuredItem(), { expectedVersion: 0, sourceToken: "configured-preparation", idempotencyKey: "fixture", options: [{ id: "option-1", materialItemId: "material-a" }, { id: "option-2", materialItemId: "material-b" }] });
    data.rounds[0]!.options[0]!.configuredMaterial!.packSize = null; data.rounds[0]!.options[0]!.configuredMaterial!.minimumOrderQuantity = null;
    data.rounds[0]!.status = "published"; data.rounds[0]!.options.forEach((option, index) => { option.image = round().options[index]!.image; }); data.availableActions = ["approve", "request_changes"]; data.configuredMaterials = []; data.preparationMode = null; data.preparationSourceToken = null;
    setupExpanded(data); await open(); await loadedImages();
    const photos = screen.getByRole("radio", { name: /Select option 1/ }).closest("td")!;
    expect(within(photos).getByText("Oak finish")).toBeVisible();
    expect(photos).toHaveTextContent("Brand A"); expect(photos).toHaveTextContent("Brand B");
    expect(screen.queryByText(/Pack size:|MOQ:|Saved materials/)).not.toBeInTheDocument();
    expect(screen.queryByText("Details", { selector: "summary" })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Select option 1/ })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Approve selected material" })).toBeDisabled();
  });

});

function rowItem(published = false): MaterialSelectionDetail {
  return { ...configuredItem(), preparationMode: "material_rows", materialRowsGeneration: 1, availableActions: [],
    materialRows: materials.map((material, index) => {
      const snapshot = { ...material, materialTypeName: index ? "ACR" : "Laminate", minimumOrderQuantity: 1 };
      const pair: MaterialSelectionRound = { ...round(published ? "published" : "draft"), id: `row-round-${index}`, optionMode: "material_pair", options: round().options.map(option => ({ ...option, material: null, materialItemId: material.id, configuredMaterial: snapshot, image: published ? { ...option.image!, id: `${material.id}-${option.id}` } : null })) };
      return { materialItemId: material.id, generation: 1, version: published ? 4 : 0, sourceToken: `row-source-${index}`, material: snapshot, status: published ? "awaiting_client" : "needs_options", issues: [], rounds: published ? [pair] : [], currentRoundId: published ? pair.id : null, availableActions: published ? ["approve", "request_changes"] : ["prepare"] };
    }) };
}
function preparedRow(data: MaterialSelectionDetail, materialItemId: string): MaterialSelectionDetail {
  return { ...data, materialRows: data.materialRows!.map(row => row.materialItemId !== materialItemId ? row : { ...row, version: row.version + 1, availableActions: ["prepare", "upload_image", "remove_image", "publish"], currentRoundId: `pair-${materialItemId}`, rounds: [{ ...round("draft"), id: `pair-${materialItemId}`, optionMode: "material_pair", options: round().options.map(option => ({ ...option, materialItemId, material: null, configuredMaterial: row.material, image: null })) }] }) };
}

const saveRowUpload: typeof api.uploadMaterialSelectionRowImage = async (_project, _selection, materialId, roundId, optionId, _command, file) => {
  const current = server.items[0]!;
  return saveResult({
    ...current,
    version: current.version + 1,
    materialRows: current.materialRows!.map(row => row.materialItemId !== materialId ? row : {
      ...row,
      version: row.version + 1,
      rounds: row.rounds.map(value => value.id !== roundId ? value : {
        ...value,
        options: value.options.map(option => option.id !== optionId ? option : {
          ...option,
          image: { id: `${materialId}-${optionId}`, filename: file.name, mimeType: "image/png", byteSize: file.size },
        }),
      }),
    }),
  });
};

function materialTableRow(name: string): HTMLTableRowElement {
  const heading = screen.getByRole("rowheader", { name });
  return heading.closest("tr")!;
}

describe("independent material image pairs", () => {
  it("uploads four files into two independent saved material rows and refreshes affected queries", async () => {
    const user = userEvent.setup(); const view = setupExpanded(rowItem(), { canPrepare: true, presentation: "designer" }); await screen.findByRole("table");
    vi.mocked(apiClient.getBlob).mockImplementation(async path => ({
      blob: new File(["image"], path.split("/").pop()!, { type: "image/png" }),
      filename: "material.png",
    }));
    vi.stubGlobal("URL", { createObjectURL: (file: File) => `blob:${file.name}`, revokeObjectURL: revokeUrl });
    const table = within(screen.getByRole("table"));
    expect(table.getAllByRole("columnheader").map(header => header.textContent)).toEqual([
      "Material type", "Photos / Reference", "Uploaded images", "Action",
    ]);
    expect(table.getAllByRole("row")).toHaveLength(3);
    const invalidate = vi.spyOn(view.client, "invalidateQueries");
    expect(screen.getAllByRole("button", { name: "Upload photos" })).toHaveLength(2);
    expect(screen.queryByText("Joinery")).not.toBeInTheDocument();
    expect(screen.queryByText(/pending$/)).not.toBeInTheDocument(); expect(screen.queryByText(/Choose two materials/)).not.toBeInTheDocument();
    vi.mocked(api.prepareMaterialSelectionRow).mockImplementation(async (_project, _selection, materialId) => saveResult(preparedRow(server.items[0]!, materialId)));
    vi.mocked(api.uploadMaterialSelectionRowImage).mockImplementation(saveRowUpload);
    let count = 0;
    for (const [label, materialId] of [["Laminate", "material-a"], ["ACR", "material-b"]]) {
      const files = [1, 2].map(option => new File([`${materialId}-${option}`], `${materialId}-${option}.png`, { type: "image/png" }));
      const uploads = within(materialTableRow(label!).cells[1]!);
      expect(uploads.getByRole("button", { name: "Upload photos" })).toBeVisible();
      const picker = uploads.getByLabelText("Choose photos");
      expect(picker).toHaveAttribute("multiple");
      await user.upload(picker, files);
      count += 2;
      await waitFor(() => expect(api.uploadMaterialSelectionRowImage).toHaveBeenCalledTimes(count));
    }
    for (const [name, materialId] of [["Laminate", "material-a"], ["ACR", "material-b"]] as const) {
      const row = materialTableRow(name);
      expect(row.cells).toHaveLength(4);
      expect(within(row.cells[3]!).getByRole("button", { name: "Send to Client" })).toBeVisible();
      const previews = within(row.cells[2]!);
      for (const option of [1, 2]) {
        const preview = await previews.findByRole("button", { name: `Enlarge Option ${option} material` });
        const thumbnail = within(preview).getByRole("img");
        expect(thumbnail).toHaveAttribute("src", `blob:${materialId}-option-${option}`);
        fireEvent.load(thumbnail);
        preview.focus();
        await user.keyboard("{Enter}");
        expect(screen.getByRole("dialog", { name: `Option ${option} material` })).toBeVisible();
        await user.keyboard("{Escape}");
        expect(preview).toHaveFocus();
      }
    }
    expect(api.prepareMaterialSelectionRow).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.uploadMaterialSelectionRowImage).mock.calls.map(call => [call[2], call[4], call[5].expectedVersion])).toEqual([["material-a", "option-1", 1], ["material-a", "option-2", 2], ["material-b", "option-1", 1], ["material-b", "option-2", 2]]);
    await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(4)); screen.getAllByRole("img").forEach(image => fireEvent.load(image));
    expect(screen.getAllByRole("button", { name: "Send to Client" }).every(button => !button.hasAttribute("disabled"))).toBe(true);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: api.materialSelectionKeys.all });
    expect(api.configureMaterialSelection).not.toHaveBeenCalled(); expect(api.initializeMaterialSelectionImages).not.toHaveBeenCalled();
    vi.mocked(api.actOnMaterialSelectionRow).mockImplementation(async () => server.items[0]!);
    await user.click(within(materialTableRow("ACR").cells[3]!).getByRole("button", { name: "Send to Client" }));
    expect(api.actOnMaterialSelectionRow).toHaveBeenCalledWith("project-a", "selection-a", "material-b", "pair-material-b", expect.objectContaining({ action: "publish", expectedVersion: 3, generation: 1 }));
    expect((await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });
  it("rejects three files before preparing a row, and retries just the second attachment after a partial upload", async () => {
    const user = userEvent.setup();
    setupExpanded(rowItem(), { canPrepare: true, presentation: "designer" });
    await screen.findByRole("table");
    const row = within(materialTableRow("Laminate"));
    const picker = row.getByLabelText("Choose photos");
    const files = ["first", "second", "third"].map(name => new File([name], `${name}.png`, { type: "image/png" }));
    await user.upload(picker, files);
    expect(row.getByRole("alert")).toHaveTextContent(/up to two photos/i);
    expect(api.prepareMaterialSelectionRow).not.toHaveBeenCalled();
    expect(api.uploadMaterialSelectionRowImage).not.toHaveBeenCalled();

    vi.mocked(api.prepareMaterialSelectionRow).mockImplementation(async (_project, _selection, id) => saveResult(preparedRow(server.items[0]!, id)));
    const upload = vi.mocked(api.uploadMaterialSelectionRowImage);
    upload.mockImplementationOnce(saveRowUpload).mockRejectedValueOnce(new Error("second upload interrupted")).mockImplementation(saveRowUpload);
    await user.upload(picker, files.slice(0, 2));
    expect(await row.findByRole("img", { name: "Option 1 material" })).toBeVisible();
    expect(row.queryByRole("img", { name: "Option 2 material" })).not.toBeInTheDocument();
    expect(row.getByRole("button", { name: "Send to Client" })).toBeDisabled();
    await user.click(await row.findByRole("button", { name: "Retry saved action" }));
    expect(await row.findByRole("img", { name: "Option 2 material" })).toBeVisible();
    expect(upload.mock.calls.map(call => call[4])).toEqual(["option-1", "option-2", "option-2"]);
    expect(upload.mock.calls[2]!.slice(2, 7)).toEqual(upload.mock.calls[1]!.slice(2, 7));
    expect(upload.mock.calls[2]![6]).toBe(files[1]);
    expect(api.prepareMaterialSelectionRow).toHaveBeenCalledTimes(1);
  });

  it("fills the empty slot for one file and asks which saved photo to replace when both exist", async () => {
    const user = userEvent.setup();
    const data = preparedRow(rowItem(), "material-a");
    const active = data.materialRows![0]!;
    active.rounds[0]!.options[0]!.image = round().options[0]!.image;
    setupExpanded(data, { canPrepare: true, presentation: "designer" });
    await screen.findByRole("table");
    const row = within(materialTableRow("Laminate"));
    const picker = row.getByLabelText("Choose photos");
    const upload = vi.mocked(api.uploadMaterialSelectionRowImage).mockImplementation(saveRowUpload);
    const file = new File(["second"], "second.png", { type: "image/png" });
    const replacement = new File(["replacement"], "replacement.png", { type: "image/png" });
    await user.upload(picker, file);
    await row.findByRole("img", { name: "Option 2 material" });
    expect(upload.mock.calls[0]![4]).toBe("option-2");
    await user.upload(picker, replacement);
    const target = await row.findByRole("button", { name: "Replace option 1" });
    await user.click(panelToggle());
    expect(target).not.toBeVisible();
    await user.click(panelToggle());
    expect(target).toBeVisible();
    expect(upload).toHaveBeenCalledTimes(1);
    await user.click(target);
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
    expect(upload.mock.calls[1]![4]).toBe("option-1");
    expect(upload.mock.calls[1]![6]).toBe(replacement);
  });

  it.each([1, 2] as const)("removes the option %i thumbnail and refills its slot independently", async slot => {
    const user = userEvent.setup();
    const data = preparedRow(rowItem(), "material-a");
    const pair = data.materialRows![0]!.rounds[0]!;
    pair.options.forEach((option, index) => { option.image = round().options[index]!.image; });
    setupExpanded(data, { canPrepare: true, presentation: "designer" });
    await screen.findByRole("table");
    const row = within(materialTableRow("Laminate"));
    const photos = within(materialTableRow("Laminate").cells[2]!);
    const other = slot === 1 ? 2 : 1;
    const previewName = `Enlarge Option ${slot} material`;
    const sibling = await photos.findByRole("img", { name: `Option ${other} material` });
    const preview = await photos.findByRole("button", { name: previewName });
    fireEvent.load(within(preview).getByRole("img"));
    await user.click(preview);
    expect(screen.getByRole("dialog")).toBeVisible();
    await user.keyboard("{Escape}");
    expect(api.removeMaterialSelectionRowImage).not.toHaveBeenCalled();

    const removal = vi.mocked(api.removeMaterialSelectionRowImage).mockImplementation(async (_project, _selection, _item, _round, optionId) => {
      const next = structuredClone(data);
      next.materialRows![0]!.version++;
      next.materialRows![0]!.rounds[0]!.options.find(option => option.id === optionId)!.image = null;
      return saveResult(next);
    });
    expect(row.queryByText("More actions")).not.toBeInTheDocument();
    const remove = photos.getByRole("button", { name: `Remove image for option ${slot}` });
    remove.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(photos.queryByRole("button", { name: previewName })).not.toBeInTheDocument());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(removal).toHaveBeenCalledWith("project-a", "selection-a", "material-a", pair.id, `option-${slot}`, expect.objectContaining({ expectedVersion: 1, generation: 1 }));
    expect(row.getByRole("button", { name: "Send to Client" })).toBeDisabled();
    expect(sibling).toBeVisible();

    const upload = vi.mocked(api.uploadMaterialSelectionRowImage).mockImplementation(saveRowUpload);
    const file = new File(["replacement"], "replacement.png", { type: "image/png" });
    await user.upload(row.getByLabelText("Choose photos"), file);
    expect(await photos.findByRole("button", { name: previewName })).toBeVisible();
    expect(upload.mock.calls[0]!.slice(2, 7)).toEqual(["material-a", pair.id, `option-${slot}`, expect.objectContaining({ expectedVersion: 2 }), file]);
    expect(sibling).toBeVisible();
    await waitFor(() => expect(row.getByRole("button", { name: "Send to Client" })).toBeEnabled());
  });

  it("shows an unavailable type explicitly for a saved item without its type", async () => {
    const data = rowItem();
    const material = data.materialRows![0]!;
    material.material = null;
    material.availableActions = [];
    data.configuredMaterials = data.configuredMaterials.map((entry, index) => index === 0 ? { ...entry, materialTypeName: null } : entry);
    setupExpanded(data, { canPrepare: true, presentation: "designer" });
    expect(await screen.findByRole("rowheader", { name: /material type unavailable/i })).toBeVisible();
    expect(screen.queryByText("Oak finish")).not.toBeInTheDocument();
  });

  it("keeps two Client radio groups independent and approving one leaves its sibling actionable", async () => {
    const user = userEvent.setup(); const data = rowItem(true);
    data.preparationMode = null; data.preparationSourceToken = null; data.configuredMaterials = [];
    setupExpanded(data, { presentation: "client" });
    const table = await screen.findByRole("table", { name: /Joinery/ });
    expect(within(table).getAllByRole("columnheader").map(cell => cell.textContent)).toEqual(["Material", "Brand", "Material options", "Status"]);
    expect(table).not.toHaveTextContent(/More actions|Details|MOQ|Pack size|Upload photos|Send to Client/i);
    await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(4)); screen.getAllByRole("img").forEach(image => fireEvent.load(image));
    expect(screen.queryByRole("button", { name: /remove image for option/i })).not.toBeInTheDocument();
    const laminate = within(materialTableRow("Laminate")); const acr = within(materialTableRow("ACR"));
    expect(laminate.getAllByText("Brand A")).toHaveLength(1);
    expect(laminate.getByText("Oak finish")).toBeVisible();
    const firstOption = laminate.getByRole("radio", { name: /Select option 1/ });
    firstOption.focus(); await user.keyboard(" "); await user.click(acr.getByRole("radio", { name: /Select option 2/ }));
    expect(laminate.getByRole("radio", { name: /Select option 1/ })).toBeChecked();
    const enlarge = laminate.getByRole("button", { name: "Enlarge Option 1 material" }); await user.click(enlarge); expect(screen.getByRole("dialog")).toBeVisible(); await user.keyboard("{Escape}"); expect(enlarge).toHaveFocus();
    vi.mocked(api.actOnMaterialSelectionRow).mockImplementation(async (_project, _selection, materialId) => saveResult({ ...data, materialRows: data.materialRows!.map(row => row.materialItemId !== materialId ? row : { ...row, version: 5, status: "approved", availableActions: [], rounds: row.rounds.map(value => ({ ...value, status: "approved", selectedOptionId: "option-1" })) }) }));
    await user.click(laminate.getByRole("button", { name: "Approve selected material" }));
    await waitFor(() => expect(laminate.queryByRole("radio")).not.toBeInTheDocument());
    expect(acr.getByRole("radio", { name: /Select option 2/ })).toBeChecked(); expect(acr.getByRole("button", { name: "Approve selected material" })).toBeEnabled();
    expect(api.actOnMaterialSelectionRow).toHaveBeenCalledWith("project-a", "selection-a", "material-a", "row-round-0", expect.objectContaining({ generation: 1, expectedVersion: 4, action: "approve", optionId: "option-1" }));
  });
  it("shows only Approve for Client material rows even when the API permits change requests", async () => {
    const data = rowItem(true);
    data.configuredMaterials = []; data.preparationMode = null;
    data.materialRows![1]!.availableActions = ["request_changes"];
    setupExpanded(data, { presentation: "client" });
    const table = await screen.findByRole("table", { name: "Materials for Joinery" });
    const laminateActions = within(materialTableRow("Laminate")).getAllByRole("cell").at(-1)!;
    expect(within(laminateActions).getAllByRole("button")).toEqual([within(laminateActions).getByRole("button", { name: "Approve selected material" })]);
    expect(within(materialTableRow("ACR")).queryByRole("button", { name: "Approve selected material" })).not.toBeInTheDocument();
    expect(within(table).queryByRole("button", { name: /Request changes|Send request/ })).not.toBeInTheDocument();
    expect(within(table).queryByRole("textbox", { name: "Reason" })).not.toBeInTheDocument();
  });
  it.each(["version", "source", "material", "generation", "round"])("retries the exact row preparation and refuses a changed replay %s", async mismatch => {
    const user = userEvent.setup(); const data = mismatch === "round" ? preparedRow(rowItem(), "material-a") : rowItem();
    if (mismatch === "round") data.materialRows![0]!.availableActions = ["prepare"];
    setupExpanded(data, { canPrepare: true, presentation: "designer" }); await screen.findByRole("table");
    const changed = preparedRow(data, "material-a");
    if (mismatch === "version") changed.materialRows![0]!.version += 2;
    if (mismatch === "source") changed.materialRows![0]!.sourceToken = "changed-source";
    if (mismatch === "material") changed.materialRows![0]!.material = { ...changed.materialRows![0]!.material!, brandName: "Different brand" };
    if (mismatch === "generation") changed.materialRows![0]!.generation = 2;
    if (mismatch === "round") { changed.materialRows![0]!.currentRoundId = "later-round"; changed.materialRows![0]!.rounds[0]!.id = "later-round"; }
    vi.mocked(api.prepareMaterialSelectionRow).mockRejectedValueOnce(new Error("response lost")).mockResolvedValueOnce(changed);
    await user.upload(within(materialTableRow("Laminate")).getByLabelText("Choose photos"), new File(["image"], "a.png", { type: "image/png" }));
    await user.click(await screen.findByRole("button", { name: "Retry saved action" }));
    await waitFor(() => expect(screen.getByText(/Review the latest material before retrying/)).toBeVisible());
    expect(vi.mocked(api.prepareMaterialSelectionRow).mock.calls[0]).toEqual(vi.mocked(api.prepareMaterialSelectionRow).mock.calls[1]); expect(api.uploadMaterialSelectionRowImage).not.toHaveBeenCalled();
  });
  it("retains the exact file and row command after an uncertain upload", async () => {
    const user = userEvent.setup(); const data = rowItem(); setupExpanded(data, { canPrepare: true, presentation: "designer" }); await screen.findByRole("table");
    const prepared = preparedRow(data, "material-a");
    vi.mocked(api.prepareMaterialSelectionRow).mockResolvedValue(prepared);
    vi.mocked(api.uploadMaterialSelectionRowImage).mockRejectedValueOnce(new Error("upload response lost")).mockImplementationOnce(async () => saveResult(prepared));
    const file = new File(["image"], "retained.png", { type: "image/png" });
    await user.upload(within(materialTableRow("Laminate")).getByLabelText("Choose photos"), file);
    await user.click(await screen.findByRole("button", { name: "Retry saved action" }));
    await waitFor(() => expect(api.uploadMaterialSelectionRowImage).toHaveBeenCalledTimes(2));
    const calls = vi.mocked(api.uploadMaterialSelectionRowImage).mock.calls;
    expect(calls[0]!.slice(0, 7)).toEqual(calls[1]!.slice(0, 7)); expect(calls[1]![6]).toBe(file); expect(api.prepareMaterialSelectionRow).toHaveBeenCalledTimes(1);
  });
  it("uses configured labels for invalid rows and disables edits when current access cannot be confirmed", async () => {
    const data = rowItem(); data.materialRows![0]!.material = null; data.materialRows![0]!.availableActions = []; data.materialRows![0]!.sourceToken = null; data.materialRows![0]!.issues = ["Brand is unavailable."];
    const view = setupExpanded(data, { canPrepare: true, presentation: "designer" }); await screen.findByRole("table");
    const invalid = within(materialTableRow("Laminate")); expect(invalid.getByText("Brand is unavailable.")).toBeVisible(); expect(invalid.getByRole("button", { name: "Upload photos" })).toBeDisabled();
    vi.mocked(api.getMaterialSelections).mockRejectedValue(new Error("offline"));
    await act(async () => { await view.client.invalidateQueries({ queryKey: api.materialSelectionKeys.all }); });
    expect(screen.getAllByRole("button", { name: "Upload photos" }).every(button => button.hasAttribute("disabled"))).toBe(true);
    vi.mocked(api.getMaterialSelections).mockRejectedValue(new ApiError(403, "FORBIDDEN", "Denied"));
    await act(async () => { await view.client.invalidateQueries({ queryKey: api.materialSelectionKeys.all }); });
    await waitFor(() => expect(screen.queryByRole("rowheader", { name: "ACR" })).not.toBeInTheDocument());
  });
  it("requires explicit confirmation of existing images when row metadata changes", async () => {
    const user = userEvent.setup(); const data = rowItem(true); const row = data.materialRows![0]!;
    row.rounds[0]!.status = "draft"; row.availableActions = ["prepare", "remove_image"]; row.material = { ...row.material!, brandName: "Changed brand" };
    setupExpanded(data, { canPrepare: true, presentation: "designer" }); await screen.findByRole("table"); const region = within(materialTableRow("Laminate"));
    vi.mocked(api.prepareMaterialSelectionRow).mockResolvedValue(data);
    await user.click(region.getByRole("button", { name: "Confirm image materials" })); expect(region.getByRole("alert")).toHaveTextContent("Confirm the existing image"); expect(api.prepareMaterialSelectionRow).not.toHaveBeenCalled();
    for (const checkbox of region.getAllByRole("checkbox")) await user.click(checkbox);
    await user.click(region.getByRole("button", { name: "Confirm image materials" }));
    await waitFor(() => expect(api.prepareMaterialSelectionRow).toHaveBeenCalledWith("project-a", "selection-a", "material-a", expect.objectContaining({ retainImages: [{ optionId: "option-1", imageId: "material-a-option-1" }, { optionId: "option-2", imageId: "material-a-option-2" }] })));
  });
  it("preserves empty row mode, disabled invalid rows, duplicate labels and historical generations", async () => {
    const data = rowItem(); data.materialRows![1]!.material = { ...data.materialRows![1]!.material!, materialTypeName: "Laminate" };
    data.materialRows!.push({ ...data.materialRows![0]!, generation: 0, rounds: [round("approved")], currentRoundId: "round-a", availableActions: [] });
    const view = setupExpanded(data, { canPrepare: true, presentation: "designer" }); await screen.findByRole("table");
    expect(screen.getAllByRole("rowheader", { name: "Laminate" })).toHaveLength(2);
    expect(screen.queryByRole("rowheader", { name: /Oak finish|Walnut finish/ })).not.toBeInTheDocument();
    const historySummary = screen.getByText("Previous material selections").closest("summary")!;
    expect(historySummary).toBeVisible();
    expect(within(historySummary).getByText("1 revision")).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Upload photos" })).toHaveLength(2);
    server.items = [{ ...data, materialRows: [], configuredMaterials: [], issues: ["Add saved materials in Configuration."] }];
    await act(async () => { await view.client.invalidateQueries({ queryKey: api.materialSelectionKeys.all }); });
    expect(screen.getByText("Add saved materials in Configuration.")).toBeVisible(); expect(screen.queryByRole("button", { name: "Upload photos" })).not.toBeInTheDocument();
  });
  it("opens the filtered dropdown with keyboard, navigates, dismisses and restores focus", async () => {
    const user = userEvent.setup(); setupExpanded(rowItem(), { canPrepare: true, presentation: "designer" });
    const candidate = { selectionId: "other-room", mainLineId: "main-a", lineItemId: "line-b", lineName: "Joinery", roomId: "room-b", roomName: "Bedroom", sourceToken: "other-source" };
    vi.mocked(api.getMaterialSelectionCandidates).mockResolvedValue({ projectId: "project-a", canAdd: true, issues: [], items: [{ ...candidate, selectionId: "selection-a", roomName: "Kitchen" }, candidate, { ...candidate, selectionId: "third", roomName: "Study" }] });
    const trigger = await screen.findByRole("button", { name: "Add Main Line" }); await waitFor(() => expect(trigger).toBeEnabled()); trigger.focus(); await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Joinery · Bedroom" })).toHaveFocus(); expect(screen.queryByRole("menuitem", { name: "Joinery · Kitchen" })).not.toBeInTheDocument();
    await user.keyboard("{ArrowDown}"); expect(screen.getByRole("menuitem", { name: "Joinery · Study" })).toHaveFocus(); await user.keyboard("{Home}"); expect(screen.getByRole("menuitem", { name: "Joinery · Bedroom" })).toHaveFocus();
    await user.keyboard("{Escape}"); expect(trigger).toHaveFocus(); expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    await user.click(trigger); await user.click(screen.getByRole("heading", { name: "Material selections" })); expect(screen.queryByRole("menu")).not.toBeInTheDocument(); expect(api.addMaterialSelection).not.toHaveBeenCalled();
  });

  it("shows distinct Designer history rounds with the same revision number", async () => {
    const user = userEvent.setup();
    const data = rowItem();
    const [first, second] = data.materialRows!;
    const approved = round("approved");
    const savedLaminate = { ...first!.material!, brandName: "Recorded brand" };
    data.materialRows!.push(
      { ...first!, material: savedLaminate, generation: 0, rounds: [{ ...approved, id: "saved-laminate", optionMode: "material_pair",
        options: approved.options.map(option => ({ ...option, material: null, materialItemId: first!.materialItemId, configuredMaterial: savedLaminate })) }],
        currentRoundId: "saved-laminate", availableActions: [] },
      { ...second!, generation: 0, rounds: [{ ...round("changes_requested"), id: "saved-acrylic", submittedAt: null }], currentRoundId: "saved-acrylic", availableActions: [] }
    );
    setupExpanded(data, { canPrepare: true, presentation: "designer" });
    const summary = (await screen.findByText(/Previous material selections/i)).closest("summary")!;
    expect(within(summary).getByText("2 revisions")).toBeVisible();
    await user.click(summary);
    const history = within(summary.closest("details")!);
    expect(history.getAllByText("Revision 1", { exact: true })).toHaveLength(2);
    expect(history.getByText("Latest", { exact: true })).toBeVisible();
    expect(history.getByText("Approved material", { exact: true })).toBeVisible();
    expect(history.getAllByText(/Recorded brand/)[0]).toBeVisible();
    expect(history.getAllByText("View details", { exact: true })).toHaveLength(2);
    expect(history.queryByRole("radio")).not.toBeInTheDocument();
    const approval = history.getAllByRole("article", { name: "Revision 1" })[0]!;
    await user.click(within(approval).getByText("View details", { exact: true }));
    for (const packSize of within(approval).getAllByText(/Pack size: 20 sheets/)) expect(packSize).toBeVisible();
  });
});

function brandChoices(): MaterialSelectionDetail {
  const data = rowItem();
  for (const row of data.materialRows!) {
    row.materialTypeId = "type-laminate";
    row.brandId = `brand-${row.materialItemId}`;
    row.selectedForType = false;
    row.material!.materialTypeName = "Laminate";
    row.availableActions = ["select_brand"];
  }
  return data;
}

function selectResult(data: MaterialSelectionDetail, id: string): MaterialSelectionDetail {
  const next = data.materialRows!.find(row => row.materialItemId === id)!.rounds.length ? structuredClone(data) : preparedRow(data, id);
  next.version += 1;
  for (const row of next.materialRows!) {
    row.selectedForType = row.materialItemId === id;
    row.availableActions = row.selectedForType ? ["prepare", "upload_image", "remove_image"] : ["select_brand"];
  }
  return next;
}

describe("material type brand selection", () => {
  it("persists the brand before upload and restores only the chosen item's photos on switching and reopening", async () => {
    const user = userEvent.setup();
    const view = setupExpanded(brandChoices(), { canPrepare: true, presentation: "designer" });
    vi.mocked(api.prepareMaterialSelectionRow).mockImplementation(async (_project, _selection, id, command) => {
      expect(command.selectBrand).toBe(true);
      return saveResult(selectResult(server.items[0]!, id));
    });
    vi.mocked(api.uploadMaterialSelectionRowImage).mockImplementation(saveRowUpload);
    const chooser = () => screen.getByRole("combobox", { name: "Brand for Laminate" });
    const table = within(await screen.findByRole("table"));
    expect(table.getAllByRole("columnheader").map(header => header.textContent)).toEqual([
      "Material type", "Brand", "Photos / Reference", "Uploaded images", "Action",
    ]);
    expect(screen.getAllByRole("rowheader")).toHaveLength(1);
    expect(chooser()).toHaveValue("");
    expect(screen.getByRole("button", { name: "Upload photos" })).toBeDisabled();
    await user.selectOptions(chooser(), "material-a");
    await waitFor(() => expect(chooser()).toHaveValue("material-a"));
    expect(api.prepareMaterialSelectionRow).toHaveBeenCalledWith("project-a", "selection-a", "material-a", expect.objectContaining({ generation: 1, expectedVersion: 0, sourceToken: "row-source-0", selectBrand: true }));
    await user.upload(screen.getByLabelText("Choose photos"), new File(["oak"], "oak.png", { type: "image/png" }));
    await screen.findByRole("img", { name: "Option 1 material" });
    await user.selectOptions(chooser(), "material-b");
    await waitFor(() => expect(chooser()).toHaveValue("material-b"));
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    await user.selectOptions(chooser(), "material-a");
    await screen.findByRole("img", { name: "Option 1 material" });
    const saved = server.items[0]!;
    view.unmount();
    setupExpanded(saved, { canPrepare: true, presentation: "designer" });
    await screen.findByRole("img", { name: "Option 1 material" });
    expect(chooser()).toHaveValue("material-a");
    expect(api.uploadMaterialSelectionRowImage).toHaveBeenCalledTimes(1);
  });

  it("uses type ids for equal display labels, distinguishes same-brand variants and shows the sole eligible choice", async () => {
    const data = brandChoices();
    const [a, b] = data.materialRows!;
    b!.brandId = a!.brandId;
    b!.material!.brandName = a!.material!.brandName;
    const other = structuredClone(a!);
    other.materialItemId = "separate-type-item";
    other.material!.id = other.materialItemId;
    other.materialTypeId = "second-type-id";
    other.selectedForType = true;
    other.availableActions = ["prepare"];
    data.materialRows!.push(other);
    data.configuredMaterials = data.materialRows!.map(row => ({ ...row.material!, selectable: true, issues: [] }));
    setupExpanded(data, { canPrepare: true, presentation: "designer" });
    const choosers = await screen.findAllByRole("combobox", { name: "Brand for Laminate" });
    expect(choosers).toHaveLength(2);
    expect(within(choosers[0]!).getByRole("option", { name: /Brand A · Oak finish · 20 sheets/ })).toBeVisible();
    expect(within(choosers[0]!).getByRole("option", { name: /Brand A · Walnut finish · Box 10 XL/ })).toBeVisible();
    expect(choosers[1]).toHaveValue("separate-type-item");
    expect(choosers[1]).toBeDisabled();
  });

  it("retries the exact brand choice after an unknown result and refreshes a stale choice", async () => {
    const user = userEvent.setup();
    setupExpanded(brandChoices(), { canPrepare: true, presentation: "designer" });
    const change = vi.mocked(api.prepareMaterialSelectionRow)
      .mockRejectedValueOnce(new ApiError(503, "OFFLINE", "Unavailable"))
      .mockImplementationOnce(async () => saveResult(selectResult(server.items[0]!, "material-a")))
      .mockRejectedValueOnce(new ApiError(409, "STALE", "This brand is no longer available."));
    const chooser = () => screen.getByRole("combobox", { name: "Brand for Laminate" });
    await screen.findByRole("table");
    await user.selectOptions(chooser(), "material-a");
    expect(screen.getByRole("button", { name: "Upload photos" })).toBeDisabled();
    await user.click(await screen.findByRole("button", { name: "Retry brand selection" }));
    await waitFor(() => expect(chooser()).toHaveValue("material-a"));
    expect(change.mock.calls[1]).toEqual(change.mock.calls[0]);
    const reads = vi.mocked(api.getMaterialSelections).mock.calls.length;
    await user.selectOptions(chooser(), "material-b");
    expect(await screen.findByRole("alert")).toHaveTextContent("This brand is no longer available.");
    expect(vi.mocked(api.getMaterialSelections).mock.calls.length).toBeGreaterThan(reads);
    expect(chooser()).toHaveValue("material-a");
    expect(api.uploadMaterialSelectionRowImage).not.toHaveBeenCalled();
  });

  it("uses current configured labels for the Designer picker and recorded labels for submitted evidence", async () => {
    const data = rowItem(true);
    const row = data.materialRows![0]!;
    data.materialRows = [row];
    Object.assign(row, { materialTypeId: "current-type", brandId: "current-brand", selectedForType: true });
    data.configuredMaterials = [{ ...data.configuredMaterials[0]!, brandName: "New brand", materialTypeName: "New type" }];
    const view = setupExpanded(data, { canPrepare: true, presentation: "designer" });
    const chooser = await screen.findByRole("combobox", { name: "Brand for New type" });
    expect(chooser).toHaveDisplayValue("New brand");
    const evidence = within(materialTableRow("New type")).getByText("Details", { selector: "summary" });
    await userEvent.click(evidence);
    expect(within(materialTableRow("New type")).getAllByText(/Oak finish · Brand A · Laminate/)[0]).toBeVisible();
    view.unmount();
    setupExpanded(data);
    await screen.findByRole("rowheader", { name: "Laminate" });
    expect(materialTableRow("Laminate")).toHaveTextContent("Brand A");
  });

  it("shows the submitted brand to the Client while choosing a photo", async () => {
    const data = rowItem(true);
    data.configuredMaterials = [];
    data.materialRows = [data.materialRows![0]!];
    setupExpanded(data);
    await screen.findByRole("rowheader", { name: "Laminate" });
    const region = materialTableRow("Laminate");
    expect(within(region).getByText("Brand A", { exact: true })).toBeVisible();
    expect(within(region).getAllByRole("radio")).toHaveLength(2);
    expect(within(region).queryByRole("combobox")).not.toBeInTheDocument();
  });
});
