import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import { normalizeKnowledgeMaterialItems } from "../../../../shared/knowledge/knowledgeMaterial";
import * as api from "./knowledgeApi";
import { KnowledgeMaterialModePanel, type KnowledgeMaterialModePanelHandle } from "./KnowledgeMaterialModePanel";
import type { KnowledgeItemDetail, KnowledgeMaterialConfiguration, KnowledgeMaterialItem } from "./knowledgeTypes";

vi.mock("./knowledgeApi", async original => ({ ...await original<typeof import("./knowledgeApi")>(),
  listKnowledgeMaterialOptions: vi.fn(), createKnowledgeMaterialOption: vi.fn(), updateKnowledgeMaterialConfiguration: vi.fn(), getKnowledgeItem: vi.fn()
}));
const metadata = { createdById: "admin", updatedById: "admin", createdAt: "2026-11-29T00:00:00Z", updatedAt: "2026-11-29T00:00:00Z" };
const completeness = { percentage: 0, sections: [], blockers: [], warnings: [] };
const rowA: KnowledgeMaterialItem = { id: "entry-a", description: "Laminate ABC", brandId: "brand-a", materialTypeId: "material_type-a", packSize: "Pack of 10", minimumOrderQuantity: 2,
  pricePaise: 10235, verificationBeforeDelivery: true, verificationAfterDelivery: false, stockCheckRequired: true, leadTime: "under_3_days" };
const rowB: KnowledgeMaterialItem = { ...rowA, id: "entry-b", description: "Laminate XYZ", brandId: "brand-b", packSize: "20 sheets", minimumOrderQuantity: 5, pricePaise: 60500 };
function itemFor(material: KnowledgeMaterialConfiguration = {}, materialItems?: readonly KnowledgeMaterialItem[]): KnowledgeItemDetail {
  const draftRevision = { ...metadata, id: "revision-a", mainLineId: "line-a", revisionNumber: 1, status: "draft" as const, sourceRevisionId: null,
    contentDigest: null, completeness, activatedAt: null, activatedById: null, supersededAt: null, supersededById: null, version: 1,
    category: "material" as const, material, ...(materialItems === undefined ? {} : { materialItems }) };
  return { ...metadata, id: "line-a", mainLineId: "line-a", mainLineName: "Board", itemType: "main_line", completionRequired: false,
    basketId: "basket-a", basketName: "Interiors", subBasketId: "sub-a", subBasketName: "Finishes", description: null, status: "draft",
    activeRevisionId: null, draftRevisionId: draftRevision.id, revisionNumber: 1, uomId: null, priorityId: null, modeIds: [], surfaceIds: [], vendorIds: [],
    completeness, allowedActions: ["update_section"], activeRevision: null, draftRevision, blockers: [], warnings: [], version: 7 };
}
let server: KnowledgeItemDetail;
function setup(item = itemFor(), editable = true) {
  server = structuredClone(item);
  const ref = createRef<KnowledgeMaterialModePanelHandle>();
  const props = { item, editable, canCreateOptions: editable, onDirtyChange: vi.fn(), onSavingChange: vi.fn(), onSaveErrorChange: vi.fn(), onAnnouncement: vi.fn() };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const view = (next = props) => <QueryClientProvider client={client}><KnowledgeMaterialModePanel {...next} ref={ref} /></QueryClientProvider>;
  const rendered = render(view());
  return { ...rendered, ref, props, rerenderItem: (next: KnowledgeItemDetail) => rendered.rerender(view({ ...props, item: next })) };
}
async function fillRequired(description = "Moisture-resistant board") {
  const user = userEvent.setup();
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Type of material" })).toBeEnabled());
  fireEvent.change(screen.getByRole("combobox", { name: "Type of material" }), { target: { value: "material_type-a" } });
  await user.click(screen.getByLabelText("Brands", { selector: "summary" }));
  const brand = screen.getByRole("checkbox", { name: "Brand ABC" });
  if (!((brand as HTMLInputElement).checked)) await user.click(brand);
  await user.keyboard("{Escape}");
  fireEvent.change(screen.getByRole("textbox", { name: "Description" }), { target: { value: description } });
  fireEvent.change(screen.getByRole("textbox", { name: "MOQ (minimum order quantity)" }), { target: { value: "3" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Pack size" }), { target: { value: "Box of 12 XL" } });
}
const savedTable = () => screen.getByRole("table", { name: "Saved material items" });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.listKnowledgeMaterialOptions).mockImplementation(async ({ kind }) => ({ items: kind === "brand"
    ? [{ id: "brand-a", kind, name: "Brand ABC" }, { id: "brand-b", kind, name: "Brand XYZ" }, { id: "brand-c", kind, name: "Brand C" }]
    : [{ id: `${kind}-a`, kind, name: kind === "material_type" ? "Laminate" : "20 kg" }] }));
  vi.mocked(api.createKnowledgeMaterialOption).mockImplementation(async input => ({ id: "new-option", ...input }));
  vi.mocked(api.getKnowledgeItem).mockImplementation(async () => structuredClone(server));
  vi.mocked(api.updateKnowledgeMaterialConfiguration).mockImplementation(async (_line, _revision, input) => {
    if (input.expectedVersion !== server.version) throw new ApiError(409, "VERSION_CONFLICT", "Changed");
    if (input.brandSelection) {
      const { materialTypeId, brandIds, newItemDetails } = input.brandSelection;
      const rows = normalizeKnowledgeMaterialItems(server.draftRevision!);
      const next = rows.filter(row => row.materialTypeId !== materialTypeId || !row.brandId || brandIds.includes(row.brandId));
      for (const brandId of brandIds) if (!next.some(row => row.materialTypeId === materialTypeId && row.brandId === brandId)) {
        next.push({ ...newItemDetails, id: `entry-${brandId}`, materialTypeId, brandId });
      }
      server = { ...server, version: server.version + 1, draftRevision: { ...server.draftRevision!, material: null, materialItems: next } };
      return structuredClone(server);
    }
    const change = input.itemChange!;
    const rows = normalizeKnowledgeMaterialItems(server.draftRevision!);
    const next = change.operation === "add" ? [...rows, { id: change.id, ...change.value }]
      : change.operation === "remove" ? rows.filter(row => row.id !== change.id)
      : rows.map(row => row.id === change.id ? { id: change.id, ...change.value } : row);
    server = { ...server, version: server.version + 1, draftRevision: { ...server.draftRevision!, material: null, materialItems: next } };
    return structuredClone(server);
  });
});

describe("Material saved items", () => {
  it("adds per-item fields with exact paise, preserves earlier items and clears only the successful form", async () => {
    const user = userEvent.setup(); const panel = setup(itemFor({}, [rowB])); await fillRequired();
    await user.click(within(screen.getByRole("group", { name: "Physical verification before delivery" })).getByRole("radio", { name: "Yes" }));
    await user.click(within(screen.getByRole("group", { name: "Physical verification after delivery" })).getByRole("radio", { name: "No" }));
    await user.click(within(screen.getByRole("group", { name: "Check stock before ordering" })).getByRole("radio", { name: "Yes" }));
    await user.click(screen.getByRole("radio", { name: "<3 days" }));
    await user.type(screen.getByRole("textbox", { name: "Price (₹ per pack, before GST)" }), "102.35");
    await act(async () => { expect(await panel.ref.current?.save()).toBe(true); });
    expect(api.updateKnowledgeMaterialConfiguration).toHaveBeenCalledWith("line-a", "revision-a", {
      expectedVersion: 7, category: "material", itemChange: { operation: "add", id: expect.any(String), value: {
        description: "Moisture-resistant board", brandId: "brand-a", packSize: "Box of 12 XL", minimumOrderQuantity: 3,
        verificationBeforeDelivery: true, verificationAfterDelivery: false, stockCheckRequired: true,
        leadTime: "under_3_days", materialTypeId: "material_type-a", pricePaise: 10235 } }
    });
    expect(server.draftRevision?.materialItems?.[0]).toEqual(rowB);
    expect(within(savedTable()).getByRole("row", { name: /Laminate XYZ/ })).toHaveTextContent("Brand XYZ");
    expect(within(savedTable()).getByRole("row", { name: /Moisture-resistant board/ })).toHaveTextContent("₹102.35");
    expect(screen.getByText("2 items")).toBeInTheDocument(); expect(screen.getByRole("textbox", { name: "Description" })).toHaveValue("");
    await waitFor(() => expect(panel.props.onDirtyChange).toHaveBeenLastCalledWith(false));
  });
  it("preselects saved brands, creates or reuses a brand inline and saves the complete membership", async () => {
    const user = userEvent.setup();
    setup(itemFor({}, [rowA]));
    await screen.findByRole("option", { name: "Laminate" });
    await user.selectOptions(screen.getByRole("combobox", { name: "Type of material" }), "material_type-a");
    await user.click(screen.getByLabelText("Brands", { selector: "summary" }));
    expect(screen.getByRole("checkbox", { name: "Brand ABC" })).toBeChecked();
    await user.click(screen.getByRole("checkbox", { name: "Brand XYZ" }));
    await user.click(screen.getByRole("button", { name: "Add brand" }));
    await user.type(screen.getByRole("textbox", { name: "New brand" }), "brand abc");
    await user.click(screen.getByRole("button", { name: "Save brand" }));
    expect(api.createKnowledgeMaterialOption).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Add brand" }));
    await user.type(screen.getByRole("textbox", { name: "New brand" }), "Brand Three");
    await user.click(screen.getByRole("button", { name: "Save brand" }));
    expect(await screen.findByRole("checkbox", { name: "Brand Three" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Brand XYZ" })).toBeChecked();
    await user.keyboard("{Escape}");
    await user.type(screen.getByRole("textbox", { name: "Description" }), "Laminate board");
    await user.type(screen.getByRole("combobox", { name: "Pack size" }), "12 sheets");
    await user.type(screen.getByRole("textbox", { name: "MOQ (minimum order quantity)" }), "2");
    await user.click(screen.getByRole("button", { name: "Save brands" }));
    await waitFor(() => expect(server.draftRevision!.materialItems!).toHaveLength(3));
    expect(server.draftRevision!.materialItems![0]).toEqual(rowA);
    expect(api.updateKnowledgeMaterialConfiguration).toHaveBeenCalledWith("line-a", "revision-a", expect.objectContaining({
      brandSelection: expect.objectContaining({ materialTypeId: "material_type-a", brandIds: ["brand-a", "brand-b", "new-option"] })
    }));
  });

  it("edits a saved material through the Brands multi-select and restores all checked brands when reopened", async () => {
    const user = userEvent.setup();
    const panel = setup(itemFor({}, [rowA, rowB]));
    await user.click(screen.getByRole("button", { name: "Edit Laminate ABC (1)" }));
    await user.click(screen.getByLabelText("Brands", { selector: "summary" }));
    expect(screen.getByRole("checkbox", { name: "Brand ABC" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Brand XYZ" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Add brand" })).toBeEnabled();
    await user.click(screen.getByRole("checkbox", { name: "Brand C" }));
    await user.keyboard("{Escape}");
    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), { target: { value: "Updated board" } });
    const updated = { ...rowA, description: "Updated board" };
    const saved = { ...itemFor({}, [updated, rowB, { ...updated, id: "entry-c", brandId: "brand-c" }]), version: 8 };
    vi.mocked(api.updateKnowledgeMaterialConfiguration).mockResolvedValueOnce(saved);
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(api.updateKnowledgeMaterialConfiguration).toHaveBeenCalledTimes(1));
    expect(api.updateKnowledgeMaterialConfiguration).toHaveBeenCalledWith("line-a", "revision-a", {
      category: "material", expectedVersion: 7, brandSelection: expect.objectContaining({
        materialTypeId: "material_type-a", editedItemId: "entry-a", brandIds: ["brand-a", "brand-b", "brand-c"],
        newItemDetails: expect.objectContaining({ description: "Updated board", packSize: "Pack of 10" })
      })
    });
    panel.rerenderItem(saved);
    await user.click(await screen.findByRole("button", { name: "Edit Updated board (1)" }));
    await user.click(screen.getByLabelText("Brands", { selector: "summary" }));
    for (const name of ["Brand ABC", "Brand XYZ", "Brand C"]) {
      expect(screen.getByRole("checkbox", { name })).toBeChecked();
    }
    expect(within(savedTable()).getByRole("row", { name: /Laminate XYZ/ })).toHaveTextContent("20 sheets");
  });

  it("keeps unset choices absent and preserves explicit zero price and No", async () => {
    const panel = setup(); await fillRequired();
    fireEvent.change(screen.getByRole("textbox", { name: "Price (₹ per pack, before GST)" }), { target: { value: "0" } });
    fireEvent.click(within(screen.getByRole("group", { name: "Check stock before ordering" })).getByRole("radio", { name: "No" }));
    await act(async () => { expect(await panel.ref.current?.save()).toBe(true); });
    expect(server.draftRevision?.materialItems?.[0]).toMatchObject({ pricePaise: 0, stockCheckRequired: false });
    expect(server.draftRevision?.materialItems?.[0]).not.toHaveProperty("verificationBeforeDelivery");
    expect(within(savedTable()).getByText("Incomplete")).toBeInTheDocument();
  });
  it("updates one row by ID, preserving large safe integer paise and neighbouring values", async () => {
    const user = userEvent.setup(); const panel = setup(itemFor({}, [{ ...rowA, pricePaise: Number.MAX_SAFE_INTEGER - 2 }, rowB]));
    await user.click(screen.getByRole("button", { name: "Edit Laminate ABC (1)" }));
    expect(screen.getByRole("textbox", { name: "Price (₹ per pack, before GST)" })).toHaveValue("90071992547409.89");
    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), { target: { value: "Updated description" } });
    await act(async () => { expect(await panel.ref.current?.save()).toBe(true); });
    expect(server.draftRevision?.materialItems?.[0]).toMatchObject({ id: "entry-a", description: "Updated description", pricePaise: Number.MAX_SAFE_INTEGER - 2 });
    expect(server.draftRevision?.materialItems?.[1]).toEqual(rowB); expect(screen.getByText("2 items")).toBeInTheDocument();
  });
  it.each([["Price (₹ per pack, before GST)", "1.005"], ["MOQ (minimum order quantity)", "1.5"]])("rejects invalid %s without writing", async (label, value) => {
    const panel = setup(); await fillRequired(); fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });
    await act(async () => { expect(await panel.ref.current?.save()).toBe(false); });
    expect(api.updateKnowledgeMaterialConfiguration).not.toHaveBeenCalled(); expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: label })).toHaveValue(value);
  });
  it("requires each item's description, brand, pack, MOQ and material type", async () => {
    const panel = setup(); fireEvent.change(screen.getByRole("textbox", { name: "Description" }), { target: { value: "Only a description" } });
    await act(async () => { expect(await panel.ref.current?.save()).toBe(false); });
    expect(api.updateKnowledgeMaterialConfiguration).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("description, brand, pack size, MOQ and material type");
  });
  it("adds reusable dropdown types and returns focus after a delayed response", async () => {
    const user = userEvent.setup(); setup(); let finishCreate!: (option: { id: string; kind: "material_type"; name: string }) => void;
    vi.mocked(api.createKnowledgeMaterialOption).mockImplementationOnce(() => new Promise(resolve => { finishCreate = resolve; }));
    const select = screen.getByRole("combobox", { name: "Type of material" });
    await waitFor(() => expect(select).toBeEnabled()); await user.selectOptions(select, "__add__");
    const name = screen.getByRole("textbox", { name: "New type of material" }); expect(name).toHaveFocus(); await user.type(name, "Oak veneer");
    await user.click(screen.getByRole("button", { name: "Add type of material" })); await waitFor(() => expect(select).toBeDisabled());
    await act(async () => { finishCreate({ id: "new-option", kind: "material_type", name: "Oak veneer" }); });
    await waitFor(() => expect(select).toHaveValue("new-option")); expect(select).toHaveFocus();
  });
  it("retains edits and add ID after a failed request without showing an unsaved table row", async () => {
    const panel = setup(itemFor({}, [rowB])); await fillRequired("Second item");
    vi.mocked(api.updateKnowledgeMaterialConfiguration).mockRejectedValueOnce(new Error("Offline"));
    await act(async () => { expect(await panel.ref.current?.save()).toBe(false); });
    expect(screen.getByRole("textbox", { name: "Description" })).toHaveValue("Second item");
    expect(within(savedTable()).queryByText("Second item")).not.toBeInTheDocument();
    const firstId = vi.mocked(api.updateKnowledgeMaterialConfiguration).mock.lastCall?.[2].itemChange?.id;
    await act(async () => { expect(await panel.ref.current?.save()).toBe(true); });
    expect(vi.mocked(api.updateKnowledgeMaterialConfiguration).mock.lastCall?.[2].itemChange?.id).toBe(firstId); expect(screen.getByText("2 items")).toBeInTheDocument();
  });
  it("retains dirty edit CAS on refresh and exposes recovery for stale requests", async () => {
    const user = userEvent.setup(); const panel = setup(itemFor({}, [rowA, rowB]));
    await user.click(screen.getByRole("button", { name: "Edit Laminate ABC (1)" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), { target: { value: "Local edit" } });
    panel.rerenderItem({ ...itemFor({}, [{ ...rowA, description: "Other edit" }, rowB]), version: 9 });
    vi.mocked(api.updateKnowledgeMaterialConfiguration).mockRejectedValueOnce(new ApiError(409, "VERSION_CONFLICT", "Changed"));
    await act(async () => { expect(await panel.ref.current?.save()).toBe(false); });
    expect(vi.mocked(api.updateKnowledgeMaterialConfiguration).mock.lastCall?.[2].expectedVersion).toBe(7);
    expect(screen.getByRole("textbox", { name: "Description" })).toHaveValue("Local edit");
    expect(screen.getByRole("button", { name: "Discard edits and load saved values" })).toBeInTheDocument();
  });
  it("protects dirty row switches and cancel editing with the existing save/discard dialog", async () => {
    const user = userEvent.setup(); setup(itemFor({}, [rowA, rowB])); await user.click(screen.getByRole("button", { name: "Edit Laminate ABC (1)" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), { target: { value: "Unsaved" } });
    await user.click(screen.getByRole("button", { name: "Edit Laminate XYZ (2)" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Stay here" })); expect(screen.getByRole("textbox", { name: "Description" })).toHaveValue("Unsaved");
    await user.click(screen.getByRole("button", { name: "Cancel editing" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Discard changes" }));
    expect(screen.getByRole("textbox", { name: "Description" })).toHaveValue(""); expect(within(savedTable()).getByText("Laminate ABC")).toBeInTheDocument();
    expect(api.updateKnowledgeMaterialConfiguration).not.toHaveBeenCalled();
  });
  it("removes only the confirmed row and keeps the table intact after a failure", async () => {
    const user = userEvent.setup(); setup(itemFor({}, [rowA, rowB])); await user.click(screen.getByRole("button", { name: "Remove Laminate ABC (1)" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Remove Laminate ABC from this draft?");
    vi.mocked(api.updateKnowledgeMaterialConfiguration).mockRejectedValueOnce(new Error("Offline"));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Remove item" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Offline"); expect(server.draftRevision?.materialItems).toHaveLength(2);
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Remove item" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(server.draftRevision?.materialItems).toEqual([rowB]); expect(screen.getByText("1 item")).toBeInTheDocument();
  });

  it("shows the consumption guard when a mapped item cannot be removed", async () => {
    const user = userEvent.setup();
    setup(itemFor({}, [{ ...rowA, consumption: { workUomId: "sq-ft", unitsPerWorkUnit: "1", materialUnit: "kg" } }]));
    const message = "Remove the Work consumption mapping before changing or removing this Material item.";
    vi.mocked(api.updateKnowledgeMaterialConfiguration).mockRejectedValueOnce(new ApiError(409, "MATERIAL_CONSUMPTION_IN_USE", message));
    await user.click(screen.getByRole("button", { name: "Remove Laminate ABC (1)" }));
    const dialog = within(screen.getByRole("alertdialog"));
    await user.click(dialog.getByRole("button", { name: "Remove item" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent(message);
    expect(within(savedTable()).getByRole("row", { name: /Laminate ABC/ })).toBeInTheDocument();
  });
  it("renders legacy single items readonly; explicit empty list never resurrects legacy data", async () => {
    const user = userEvent.setup(); const panel = setup(itemFor(rowA), false); await screen.findByText("Brand ABC");
    expect(screen.getByText("1 item")).toBeInTheDocument(); expect(screen.queryByRole("button", { name: /^Edit / })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Remove / })).not.toBeInTheDocument(); expect(screen.queryByRole("textbox", { name: "Description" })).not.toBeInTheDocument();
    const details = screen.getByRole("button", { name: "Details for Laminate ABC (1)" }); details.focus(); await user.keyboard("{Enter}"); expect(details).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("<3 days")).toBeInTheDocument(); panel.rerenderItem({ ...itemFor(rowA, []), version: 8 });
    expect(await screen.findByText("No material items added yet.")).toBeInTheDocument();
  });
  it("shows dropdown errors and unavailable saved references explicitly", async () => {
    vi.mocked(api.listKnowledgeMaterialOptions).mockRejectedValue(new Error("Offline")); setup(itemFor({}, [rowA]), false);
    await screen.findByRole("button", { name: "Retry brands" }); expect(screen.getByText("Brand unavailable")).toBeInTheDocument(); expect(screen.getByText("Material type unavailable")).toBeInTheDocument();
  });
});
