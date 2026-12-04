import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MaterialSpecificationDefinition } from "../../../../shared/knowledge/materialConfigurationEngine";
import { ApiError, apiClient } from "../../api/client";
import { ProcurementMaterialConfigurationPage } from "./ProcurementMaterialConfigurationPage";
import { procurementMaterialKeys } from "./procurementMaterialConfigurationApi";

const auth = vi.hoisted(() => ({
  canManage: true, role: "procurement" as "procurement" | "super_admin"
}));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: auth.role, role: auth.role }, authorization: {} }) }));
vi.mock("../../auth/authorization", () => ({ hasFrontendPermission: () => auth.canManage }));
vi.mock("../../api/client", async importOriginal => {
  const original = await importOriginal<typeof import("../../api/client")>();
  return { ...original, apiClient: { ...original.apiClient, get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn() } };
});

const apiPrefix = "/procurement/material-configuration";
const adminPage = "/admin/procurement/material-configuration";
const line = { id: "line-laminate", name: "Laminate" };
const other = { id: "line-fabric", name: "Upholstery" };
const basket = { id: "basket-interiors", name: "Interiors", description: null };
const subBasket = { id: "sub-finishes", name: "Finishes" };
const item = (id: string) => ({
  mainLineId: id,
  name: id === line.id ? line.name : other.name,
  status: "active",
  version: 7,
  draftRevision: null,
  activeRevision: { id: `active-${id}`, revisionNumber: 1, status: "active", category: "work", materialItems: [] }
});
const material = {
  id: "material-one", description: "Waterproof laminate", brandId: "option-brand",
  materialTypeId: "option-material_type", packSize: "Box of 12", minimumOrderQuantity: 3
};
const specificationPath = `${apiPrefix}/material-types/${material.materialTypeId}/specifications`;
let specifications: readonly MaterialSpecificationDefinition[];
let materialTypeName: string;
const list = (...items: unknown[]) => ({ items, pagination: { offset: 0, limit: 30, total: items.length, hasMore: false } });

function setup(initialEntry = apiPrefix, client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  const router = createMemoryRouter([{ path: "*", element: <ProcurementMaterialConfigurationPage /> }], { initialEntries: [initialEntry] });
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
  return userEvent.setup();
}

async function openLine(user: ReturnType<typeof setup>, name: string) {
  await user.click(await screen.findByRole("button", { name: basket.name }));
  await user.click(await screen.findByRole("button", { name: subBasket.name }));
  await user.click(await screen.findByRole("button", { name }));
}

async function fillMaterial(user: ReturnType<typeof setup>, editor: HTMLElement) {
  const fields = within(editor);
  await fields.findByRole("option", { name: "Type One" });
  await user.selectOptions(fields.getByRole("combobox", { name: "Type of material" }), material.materialTypeId);
  await user.click(fields.getByLabelText("Brands", { selector: "summary" }));
  await user.click(fields.getByRole("checkbox", { name: "Brand One" }));
  await user.keyboard("{Escape}");
  fireEvent.change(fields.getByRole("textbox", { name: "Description" }), { target: { value: material.description } });
  fireEvent.change(fields.getByRole("combobox", { name: "Pack size" }), { target: { value: material.packSize } });
  fireEvent.change(fields.getByRole("textbox", { name: "MOQ (minimum order quantity)" }), { target: { value: String(material.minimumOrderQuantity) } });
}

beforeEach(() => {
  auth.canManage = true;
  auth.role = "procurement";
  specifications = [];
  materialTypeName = "Type One";
  vi.resetAllMocks();
  vi.mocked(apiClient.get).mockImplementation(async path => {
    const url = new URL(path, "http://test");
    const route = url.pathname.replace(apiPrefix, "");
    if (url.pathname === specificationPath) return { items: specifications };
    if (route.endsWith("/vendor-prices")) return { items: [] };
    if (route === "/baskets") return list(basket);
    if (route === `/baskets/${basket.id}/sub-baskets`) return list(subBasket);
    if (route === `/baskets/${basket.id}/main-lines`) {
      return url.searchParams.get("subBasketId") === subBasket.id ? list(line, other) : list();
    }
    if (route.startsWith("/main-lines/")) {
      const id = route.split("/").at(-1)!;
      return item(id);
    }
    if (route === "/material-options") {
      const kind = url.searchParams.get("kind");
      return { items: [{ id: `option-${kind}`, kind, name: kind === "brand" ? "Brand One" : materialTypeName }] };
    }
    throw new Error(`Unexpected route ${route}`);
  });
});

describe("Procurement Material Configuration", () => {
  it("shows workbook actions between the Main Line heading and the material editor for Super Admin", async () => {
    auth.role = "super_admin";
    setup(`${adminPage}?mainLineId=${line.id}`);

    const heading = await screen.findByRole("heading", { name: line.name });
    const editor = await screen.findByRole("region", { name: "Material Mode" });
    for (const name of ["Download template", "Export saved items", "Upload workbook"]) {
      const action = screen.getByRole("button", { name });
      expect(action).toBeVisible();
      expect(heading.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(action.compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("saves typed specification values and optional pack quantities with the selected type", async () => {
    specifications = [{
      id: "spec-v1", materialTypeId: material.materialTypeId, revisionNumber: 1, version: 2, status: "active", updatedAt: "2026-12-04",
      fields: [
        { id: "thickness", label: "Thickness", kind: "decimal", required: true, unit: "mm", minimum: "1" },
        { id: "finish", label: "Finish", kind: "choice", required: true, choices: [{ id: "matte", label: "Matte" }] },
        { id: "sealed", label: "Sealed", kind: "boolean", required: true }
      ]
    }];
    const user = setup();
    const current = item(line.id);
    vi.mocked(apiClient.put).mockResolvedValue({ ...current, version: 8 });
    await openLine(user, line.name);
    const editor = within(await screen.findByRole("region", { name: "Material Mode" }));
    await fillMaterial(user, screen.getByRole("region", { name: "Material Mode" }));
    const thickness = await editor.findByRole("textbox", { name: "Thickness (mm)" });
    await user.click(editor.getByRole("button", { name: "Add item" }));
    expect(thickness).toHaveAttribute("aria-invalid", "true");
    expect(apiClient.put).not.toHaveBeenCalled();
    await user.type(thickness, "01.2500");
    await user.selectOptions(editor.getByRole("combobox", { name: "Finish" }), "matte");
    await user.selectOptions(editor.getByRole("combobox", { name: "Sealed" }), "false");
    await user.type(editor.getByRole("textbox", { name: "Pack quantity" }), "12.0");
    await user.type(editor.getByRole("textbox", { name: "Pack unit" }), "sheets");
    await user.click(editor.getByRole("button", { name: "Add item" }));
    await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith(expect.any(String), {
      category: "material", expectedVersion: 7,
      itemChange: { operation: "add", id: expect.any(String), value: expect.objectContaining({
        specification: { definitionId: "spec-v1", values: { thickness: "1.25", finish: "matte", sealed: false } },
        packQuantity: { quantity: "12", unit: "sheets" }
      }) }
    }));
    expect(screen.queryByRole("button", { name: "Manage specifications" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload workbook" })).not.toBeInTheDocument();
  });

  it("shows active type fields before a brand is selected and identifies saved items with no values", async () => {
    specifications = [{
      id: "spec-v1", materialTypeId: material.materialTypeId, revisionNumber: 1, version: 2, status: "active", updatedAt: "2026-12-04",
      fields: [{ id: "thickness", label: "Thickness", kind: "decimal", required: true, unit: "mm" }]
    }];
    const current = item(line.id);
    const saved = { ...current, activeRevision: { ...current.activeRevision, materialItems: [material] } };
    const original = vi.mocked(apiClient.get).getMockImplementation()!;
    vi.mocked(apiClient.get).mockImplementation((path, options) =>
      path === `${apiPrefix}/main-lines/${line.id}` ? Promise.resolve(saved as never) : original(path, options));
    const user = setup();
    await openLine(user, line.name);
    await screen.findByRole("option", { name: "Type One" });
    await user.selectOptions(screen.getByRole("combobox", { name: "Type of material" }), material.materialTypeId);
    const typeSpecifications = within(await screen.findByRole("region", { name: "Material type specifications" }));
    expect(await typeSpecifications.findByText("Active specification · Version 1")).toBeVisible();
    expect(typeSpecifications.getByText("Thickness (mm)")).toBeVisible();
    expect(typeSpecifications.queryByRole("button", { name: /specification/ })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /Details for Waterproof laminate/ }));
    expect(screen.getByText("No specification values saved for this item.")).toBeVisible();
  });

  it("shows and edits a saved item's retired specification with its historical unit", async () => {
    const retired: MaterialSpecificationDefinition = {
      id: "spec-v1", materialTypeId: material.materialTypeId, revisionNumber: 1, version: 3, status: "retired", updatedAt: "2026-12-04",
      fields: [{ id: "thickness", label: "Thickness", kind: "decimal", required: true, unit: "mm" }]
    };
    specifications = [retired, { ...retired, id: "spec-v2", revisionNumber: 2, status: "active", fields: [
      { id: "thickness", label: "Panel thickness", kind: "decimal", required: true, unit: "cm" }
    ] }];
    const current = item(line.id);
    const pinned = { definitionId: retired.id, values: { thickness: "12.5" } };
    const saved = { ...current, activeRevision: { ...current.activeRevision, materialItems: [{ ...material, specification: pinned }] } };
    const original = vi.mocked(apiClient.get).getMockImplementation()!;
    vi.mocked(apiClient.get).mockImplementation((path, options) =>
      path === `${apiPrefix}/main-lines/${line.id}` ? Promise.resolve(saved as never) : original(path, options));
    vi.mocked(apiClient.put).mockResolvedValue({ ...saved, version: 8 });
    const user = setup();
    await openLine(user, line.name);
    await user.click(await screen.findByRole("button", { name: /Details for Waterproof laminate/ }));
    expect(await screen.findByText("12.5 mm")).toBeVisible();
    await user.click(screen.getByRole("button", { name: /Edit Waterproof laminate/ }));
    expect(await screen.findByRole("textbox", { name: "Thickness (mm)" })).toHaveValue("12.5");
    expect(screen.queryByRole("textbox", { name: "Panel thickness (cm)" })).not.toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Description" }), " revised");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith(expect.any(String), {
      category: "material", expectedVersion: 7,
      itemChange: { operation: "update", id: material.id, value: expect.objectContaining({ specification: pinned }) }
    }));
  });

  it("updates an existing pinned row and adds a brand with the active specification in one save", async () => {
    const pinned = { definitionId: "spec-v1", values: { thickness: "12.5" } };
    const retired: MaterialSpecificationDefinition = {
      id: pinned.definitionId, materialTypeId: material.materialTypeId, revisionNumber: 1, version: 3, status: "retired", updatedAt: "2026-12-04",
      fields: [{ id: "thickness", label: "Thickness", kind: "decimal", required: true, unit: "mm" }]
    };
    specifications = [retired, { ...retired, id: "spec-v2", revisionNumber: 2, status: "active", fields: [
      { id: "thickness", label: "Panel thickness", kind: "decimal", required: true, unit: "cm" }
    ] }];
    const current = item(line.id);
    const saved = { ...current, activeRevision: { ...current.activeRevision, materialItems: [{ ...material, specification: pinned }] } };
    const original = vi.mocked(apiClient.get).getMockImplementation()!;
    vi.mocked(apiClient.get).mockImplementation((path, options) => {
      if (path === `${apiPrefix}/main-lines/${line.id}`) return Promise.resolve(saved as never);
      if (path.includes("/material-options?kind=brand")) return Promise.resolve({ items: [
        { id: material.brandId, kind: "brand", name: "Brand One" }, { id: "brand-two", kind: "brand", name: "Brand Two" }
      ] } as never);
      return original(path, options);
    });
    vi.mocked(apiClient.put).mockResolvedValue({ ...saved, version: 8 });
    const user = setup();
    await openLine(user, line.name);
    await user.click(await screen.findByRole("button", { name: /Edit Waterproof laminate/ }));
    await user.click(screen.getByLabelText("Brands", { selector: "summary" }));
    await user.click(screen.getByRole("checkbox", { name: "Brand Two" }));
    await user.keyboard("{Escape}");
    await user.type(await screen.findByRole("textbox", { name: "Panel thickness (cm)" }), "1.5");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(apiClient.put).toHaveBeenCalledOnce());
    expect(apiClient.put).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
      brandSelection: {
        materialTypeId: material.materialTypeId, brandIds: [material.brandId, "brand-two"], editedItemId: material.id,
        newItemDetails: expect.objectContaining({ specification: { definitionId: "spec-v2", values: { thickness: "1.5" } } }),
        editedItemDetails: expect.objectContaining({ specification: pinned })
      }
    }));
  });

  it("adds a variant against the selected saved row and excludes brands from its group", async () => {
    const current = item(line.id);
    const groupId = "group-one";
    const saved = { ...current, activeRevision: { ...current.activeRevision, materialItems: [
      { ...material, materialGroupId: groupId },
      { ...material, id: "sibling", description: "Sibling", brandId: "brand-two", materialGroupId: groupId },
      { ...material, id: "unrelated", description: "Independent item", brandId: "brand-three" }
    ] } };
    const original = vi.mocked(apiClient.get).getMockImplementation()!;
    vi.mocked(apiClient.get).mockImplementation((path, options) => {
      if (path === `${apiPrefix}/main-lines/${line.id}`) return Promise.resolve(saved as never);
      if (path.includes("/material-options?kind=brand")) return Promise.resolve({ items: [
        { id: material.brandId, kind: "brand", name: "Brand One" }, { id: "brand-two", kind: "brand", name: "Brand Two" },
        { id: "brand-three", kind: "brand", name: "Brand Three" }
      ] } as never);
      return original(path, options);
    });
    vi.mocked(apiClient.put).mockResolvedValue({ ...saved, version: 8 });
    const user = setup();
    await openLine(user, line.name);
    await user.click(await screen.findByRole("button", { name: /Add variant for Waterproof laminate/ }));
    expect(screen.getByRole("combobox", { name: "Type of material" })).toBeDisabled();
    const brands = screen.getByRole("combobox", { name: "Brand" });
    expect(brands).toHaveValue("");
    expect(within(brands).queryByRole("option", { name: "Brand One" })).not.toBeInTheDocument();
    expect(within(brands).queryByRole("option", { name: "Brand Two" })).not.toBeInTheDocument();
    await user.selectOptions(brands, "brand-three");
    await user.click(screen.getByRole("button", { name: "Save variant" }));
    await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith(expect.any(String), {
      category: "material", expectedVersion: 7,
      itemChange: { operation: "add", id: expect.any(String), variantOfId: material.id, value: {
        description: material.description, brandId: "brand-three", packSize: material.packSize,
        minimumOrderQuantity: material.minimumOrderQuantity, materialTypeId: material.materialTypeId
      } }
    }));
  });

  it("lets Super Admin rename a type, activate its definition, and see its history", async () => {
    auth.role = "super_admin";
    const draft: MaterialSpecificationDefinition = {
      id: "spec-v1", materialTypeId: material.materialTypeId, revisionNumber: 1, version: 1, status: "draft", updatedAt: "2026-12-04",
      fields: [{ id: "new-field", label: "Finish", kind: "text", required: false }]
    };
    vi.mocked(apiClient.post).mockImplementation(async (_path, command) => {
      specifications = [(command as { action: string }).action === "activate" ? { ...draft, status: "active", version: 2 } : draft];
      return { items: specifications } as never;
    });
    vi.mocked(apiClient.patch).mockImplementation(async () => {
      materialTypeName = "Acoustic panel";
      return { id: material.materialTypeId, kind: "material_type", name: materialTypeName } as never;
    });
    const user = setup(`${adminPage}?mainLineId=${line.id}`);
    await screen.findByRole("option", { name: "Type One" });
    await user.selectOptions(screen.getByRole("combobox", { name: "Type of material" }), material.materialTypeId);
    const summary = within(await screen.findByRole("region", { name: "Material type specifications" }));
    const trigger = await summary.findByRole("button", { name: "Add specification" });
    expect(summary.getByText("No active specification for this type.")).toBeVisible();
    trigger.focus();
    await user.keyboard("{Enter}");
    const dialog = within(await screen.findByRole("dialog", { name: "Specifications for Type One" }));
    await user.clear(dialog.getByRole("textbox", { name: "Material type name" }));
    await user.type(dialog.getByRole("textbox", { name: "Material type name" }), "Acoustic panel");
    await user.click(dialog.getByRole("button", { name: "Rename type" }));
    expect(apiClient.patch).toHaveBeenCalledWith(`${apiPrefix}/material-types/${material.materialTypeId}`, { expectedName: "Type One", newName: "Acoustic panel" });
    expect(await screen.findByRole("dialog", { name: "Specifications for Acoustic panel" })).toBeVisible();
    await user.click(dialog.getByRole("button", { name: "Add specification field" }));
    await user.type(dialog.getByRole("textbox", { name: "Field label" }), "Finish");
    await user.click(dialog.getByRole("button", { name: "Save specification draft" }));
    expect(apiClient.post).toHaveBeenCalledWith(specificationPath, { action: "save_draft", expectedVersion: 0, fields: [
      { id: expect.any(String), label: "Finish", kind: "text", required: false }
    ] });
    await dialog.findByRole("button", { name: "Activate version 1" });
    await user.click(dialog.getByRole("button", { name: "Close specifications" }));
    expect(await summary.findByText("Draft version 1 awaiting activation.")).toBeVisible();
    await user.click(summary.getByRole("button", { name: "Manage specifications" }));
    const reopened = within(await screen.findByRole("dialog", { name: "Specifications for Acoustic panel" }));
    await user.click(await reopened.findByRole("button", { name: "Activate version 1" }));
    expect(apiClient.post).toHaveBeenLastCalledWith(specificationPath, { action: "activate", definitionId: draft.id, expectedVersion: 1 });
    expect(await reopened.findByText("Version 1 · active")).toBeVisible();
    expect(within(reopened.getByRole("region", { name: "Active specification · Version 1" })).getByText("Finish")).toBeVisible();
    await user.click(reopened.getByRole("button", { name: "Close specifications" }));
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(screen.getByRole("combobox", { name: "Type of material" })).toHaveValue(material.materialTypeId);
    expect(summary.getByText("Finish")).toBeVisible();
    expect(summary.getByRole("button", { name: "Manage specifications" })).toBeVisible();
  });

  it("saves consumption only for the Main Line's configured work unit and material pack unit", async () => {
    auth.role = "super_admin";
    const detailPath = `${apiPrefix}/main-lines/${line.id}`;
    const current = item(line.id);
    const savedMaterial = { ...material, packQuantity: { quantity: "12", unit: "kg" } };
    const revision = { ...current.activeRevision, workUomId: "uom-square-feet", workUomLabel: "sq-ft", materialItems: [savedMaterial] };
    const original = vi.mocked(apiClient.get).getMockImplementation()!;
    let saved = { ...current, activeRevision: revision };
    vi.mocked(apiClient.get).mockImplementation((path, options) => path === detailPath ? Promise.resolve(saved as never) : original(path, options));
    const consumption = { workUomId: "uom-square-feet", unitsPerWorkUnit: "0.75", materialUnit: "kg" };
    vi.mocked(apiClient.put).mockImplementation(async () => {
      const updatedMaterial = { ...savedMaterial, consumption };
      saved = { ...saved, version: 8, activeRevision: { ...revision, materialItems: [updatedMaterial] } };
      return saved as never;
    });
    const user = setup(`${adminPage}?mainLineId=${line.id}`);
    await user.click(await screen.findByRole("button", { name: /Details for Waterproof laminate/ }));
    await user.click(screen.getByRole("button", { name: "Set consumption" }));
    const dialog = within(screen.getByRole("dialog", { name: "Consumption for Waterproof laminate" }));
    expect(dialog.getByRole("textbox", { name: "Material unit" })).toHaveAttribute("readonly");
    await user.type(dialog.getByRole("textbox", { name: "Material quantity per sq-ft" }), "0.750");
    await user.click(dialog.getByRole("button", { name: "Save consumption" }));
    await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith(`${detailPath}/revisions/${revision.id}/material-items/${material.id}/consumption`, {
      expectedVersion: 7, consumption
    }));
    expect(await screen.findByText("0.75 kg per sq-ft")).toBeVisible();
  });

  it("uses active vendor IDs and paise for new prices and limits current-price edits to end dates", async () => {
    auth.role = "super_admin";
    const vendor = { id: "vendor-one", name: "Fixture Vendor", status: "active" };
    const detailPath = `${apiPrefix}/main-lines/${line.id}`;
    const pricePath = `${detailPath}/material-items/${material.id}/vendor-prices`;
    const current = item(line.id);
    const saved = { ...current, activeRevision: { ...current.activeRevision, materialItems: [{ ...material, packQuantity: { quantity: "12", unit: "kg" } }] } };
    const activeRate = {
      id: "rate-one", vendorId: vendor.id, vendorName: vendor.name, version: 1, basis: "per_pack", pricePaise: 15000,
      effectiveFrom: "2021-01-01", effectiveTo: null, priceUnit: "kg"
    };
    const original = vi.mocked(apiClient.get).getMockImplementation()!;
    vi.mocked(apiClient.get).mockImplementation((path, options) => {
      if (path === detailPath) return Promise.resolve(saved as never);
      if (path === pricePath) return Promise.resolve({ items: [activeRate] } as never);
      if (path.startsWith("/procurement/vendors?")) return Promise.resolve({ items: [vendor], offset: 0, limit: 20, total: 1 } as never);
      return original(path, options);
    });
    vi.mocked(apiClient.put).mockResolvedValue({ items: [activeRate] });
    const user = setup(`${adminPage}?mainLineId=${line.id}`);
    await user.click(await screen.findByRole("button", { name: /Details for Waterproof laminate/ }));
    await user.click(await screen.findByRole("button", { name: "Edit price for Fixture Vendor starting 2021-01-01" }));
    const currentDialog = within(screen.getByRole("dialog", { name: "Edit vendor price" }));
    expect(currentDialog.getByRole("textbox", { name: "Price (₹ before GST)" })).toBeDisabled();
    expect(currentDialog.getByRole("combobox", { name: "Price basis" })).toBeDisabled();
    expect(currentDialog.getByLabelText(/Effective until/)).toBeEnabled();
    await user.click(currentDialog.getByRole("button", { name: /^Close$/ }));
    await user.click(screen.getByRole("button", { name: "Add vendor price" }));
    const newDialog = within(screen.getByRole("dialog", { name: "Add vendor price" }));
    await newDialog.findByRole("option", { name: vendor.name });
    await user.selectOptions(newDialog.getByRole("combobox", { name: "Vendor" }), vendor.id);
    await user.type(newDialog.getByRole("textbox", { name: "Price (₹ before GST)" }), "125.40");
    await user.selectOptions(newDialog.getByRole("combobox", { name: "Price basis" }), "per_unit");
    fireEvent.change(newDialog.getByLabelText(/Effective from/), { target: { value: "2090-01-01" } });
    await user.click(newDialog.getByRole("button", { name: "Save vendor price" }));
    await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith(pricePath, {
      expectedVersion: 0, vendorId: vendor.id, pricePaise: 12540, basis: "per_unit",
      effectiveFrom: "2090-01-01", effectiveTo: null
    }));
  });

  it("opens a Main Line from its basket hierarchy and saves in Material Mode only", async () => {
    const user = setup();
    const current = item(line.id);
    vi.mocked(apiClient.put).mockResolvedValue({
      ...current, version: 8, draftRevision: {
        ...current.activeRevision, id: "draft-laminate", status: "draft", revisionNumber: 2,
        materialItems: [material]
      }
    });
    await openLine(user, line.name);
    const editor = await screen.findByRole("region", { name: "Material Mode" });
    expect(within(editor).queryByRole("textbox", { name: /Price .* per pack/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Overview" })).not.toBeInTheDocument();
    await fillMaterial(user, editor);
    await user.click(within(editor).getByRole("button", { name: "Add item" }));
    expect(await within(editor).findByRole("row", { name: /Waterproof laminate/ })).toBeInTheDocument();
    expect(apiClient.put).toHaveBeenCalledWith(`${apiPrefix}/main-lines/${line.id}/revisions/active-${line.id}/material-configuration`, {
      category: "material", expectedVersion: 7,
      itemChange: { operation: "add", id: expect.any(String), value: {
        description: "Waterproof laminate", brandId: "option-brand", materialTypeId: "option-material_type",
        packSize: "Box of 12", minimumOrderQuantity: 3
      } }
    });
    await user.click(screen.getByRole("button", { name: "Back to Main Lines" }));
    await user.click(screen.getByRole("button", { name: other.name }));
    expect(await screen.findByRole("heading", { name: other.name })).toBeInTheDocument();
    expect(screen.queryByText("Waterproof laminate")).not.toBeInTheDocument();
  });

  it("shows saved materials with read-only permission", async () => {
    auth.canManage = false;
    const user = setup();
    await openLine(user, line.name);
    expect(await screen.findByText("No material items added yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add item" })).not.toBeInTheDocument();
    expect(apiClient.put).not.toHaveBeenCalled();
  });

  it("saves an active-only Main Line from the Super Admin link and reuses the returned draft", async () => {
    auth.role = "super_admin";
    const detailPath = `${apiPrefix}/main-lines/${line.id}`;
    const current = item(line.id);
    const draft = { ...current, version: 9, draftRevision: {
      ...current.activeRevision, id: `draft-${line.id}`, revisionNumber: 2, status: "draft", materialItems: [material]
    } };
    const revisedItem = { ...material, description: "Revised laminate" };
    const updated = { ...draft, version: 10, draftRevision: { ...draft.draftRevision, materialItems: [revisedItem] } };
    const original = vi.mocked(apiClient.get).getMockImplementation()!;
    let saved: typeof current | typeof draft = current;
    vi.mocked(apiClient.get).mockImplementation((path, options) =>
      path === detailPath ? Promise.resolve(saved as never) : original(path, options));
    vi.mocked(apiClient.put)
      .mockImplementationOnce(async () => {
        saved = draft;
        return saved as never;
      })
      .mockImplementationOnce(async () => {
        saved = updated;
        return saved as never;
      });
    const user = setup(`${adminPage}?mainLineId=${line.id}`);
    expect(await screen.findByRole("heading", { name: line.name })).toBeVisible();
    const editor = await screen.findByRole("region", { name: "Material Mode" });
    expect(apiClient.get).toHaveBeenCalledWith(detailPath);
    expect(within(editor).queryByRole("textbox", { name: /Price .* per pack/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Create a draft revision in Configuration/)).not.toBeInTheDocument();
    await fillMaterial(user, editor);
    await user.click(within(editor).getByRole("button", { name: "Add item" }));
    const row = await within(editor).findByRole("row", { name: /Waterproof laminate/ });
    expect(apiClient.put).toHaveBeenNthCalledWith(1, `${detailPath}/revisions/active-${line.id}/material-configuration`, {
      category: "material", expectedVersion: 7,
      itemChange: { operation: "add", id: expect.any(String), value: {
        description: material.description, brandId: material.brandId, materialTypeId: material.materialTypeId,
        packSize: material.packSize, minimumOrderQuantity: material.minimumOrderQuantity
      } }
    });
    const edit = within(row).getByRole("button", { name: /^Edit Waterproof laminate/ });
    await waitFor(() => expect(edit).toBeEnabled());
    await user.click(edit);
    fireEvent.change(within(editor).getByRole("textbox", { name: "Description" }), { target: { value: revisedItem.description } });
    await user.click(within(editor).getByRole("button", { name: "Save changes" }));
    expect(await within(editor).findByRole("row", { name: /Revised laminate/ })).toBeVisible();
    expect(apiClient.put).toHaveBeenNthCalledWith(2, `${detailPath}/revisions/draft-${line.id}/material-configuration`, expect.objectContaining({
      category: "material", expectedVersion: 9
    }));
  });

  it.each(["super_admin", "procurement"] as const)("keeps archived items read-only for %s", async role => {
    auth.role = role;
    const original = vi.mocked(apiClient.get).getMockImplementation()!;
    const current = item(line.id);
    const archived = { ...current, status: "archived", activeRevision: {
      ...current.activeRevision, materialItems: [{
        ...material, leadTime: "under_3_days", verificationBeforeDelivery: true,
        verificationAfterDelivery: false, stockCheckRequired: true
      }]
    } };
    vi.mocked(apiClient.get).mockImplementation((path, options) =>
      path === `${apiPrefix}/main-lines/${line.id}` ? Promise.resolve(archived as never) : original(path, options));
    const user = setup(role === "super_admin" ? adminPage : apiPrefix);
    await openLine(user, line.name);
    const row = await screen.findByRole("row", { name: /Waterproof laminate/ });
    expect(screen.getByText("Archived materials are read-only.")).toBeVisible();
    expect(screen.queryByRole("columnheader", { name: /Price per pack/ })).not.toBeInTheDocument();
    expect(within(row).queryByText("Incomplete")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add item" })).not.toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: /^Edit / })).not.toBeInTheDocument();
    expect(within(row).getByRole("button", { name: /^Details for / })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Back to Main Lines" }));
    expect(screen.getByRole("button", { name: line.name })).toHaveFocus();
  });

  it("keeps a linked Main Line open until the user confirms discarding unsaved edits", async () => {
    auth.role = "super_admin";
    const user = setup(`${adminPage}?mainLineId=${line.id}`);
    const editor = await screen.findByRole("region", { name: "Material Mode" });
    await user.type(within(editor).getByRole("textbox", { name: "Description" }), "Unsaved finish");
    await user.click(screen.getByRole("button", { name: "Back to Main Lines" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(within(editor).getByRole("textbox", { name: "Description" })).toHaveValue("Unsaved finish");
    await user.click(within(confirm).getByRole("button", { name: "Discard changes" }));
    expect(await screen.findByRole("heading", { name: "Material Configuration" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Material Configuration" })).toHaveFocus();
  });

  it("retains unsaved edits when a background refresh fails", async () => {
    auth.role = "super_admin";
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const original = vi.mocked(apiClient.get).getMockImplementation()!;
    let unavailable = false;
    vi.mocked(apiClient.get).mockImplementation((path, options) =>
      unavailable && path === `${apiPrefix}/main-lines/${line.id}`
        ? Promise.reject(new ApiError(503, "UNAVAILABLE", "Try again")) : original(path, options));
    const user = setup(`${adminPage}?mainLineId=${line.id}`, client);
    const editor = await screen.findByRole("region", { name: "Material Mode" });
    await user.type(within(editor).getByRole("textbox", { name: "Description" }), "Retain this finish");
    unavailable = true;
    await act(() => client.invalidateQueries({ queryKey: procurementMaterialKeys.item(line.id) }));
    expect(await screen.findByText(/Could not refresh material settings/)).toBeVisible();
    expect(within(editor).queryByRole("button", { name: "Add item" })).not.toBeInTheDocument();
    unavailable = false;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await within(editor).findByRole("textbox", { name: "Description" })).toHaveValue("Retain this finish");
  });
});
