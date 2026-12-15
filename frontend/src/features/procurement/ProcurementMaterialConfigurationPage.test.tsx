import axe from "axe-core";
import { Workbook } from "exceljs";
import { MATERIAL_WORKBOOK_TECHNICAL_HEADERS } from "../../../../shared/knowledge/materialConfigurationWorkbook";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MaterialSpecificationDefinition } from "../../../../shared/knowledge/materialConfigurationEngine";
import { ApiError, apiClient } from "../../api/client";
import { createMaterialCatalogueBuffer } from "./materialWorkbook";
import { ProcurementMaterialConfigurationPage } from "./ProcurementMaterialConfigurationPage";
import { procurementMaterialKeys } from "./procurementMaterialConfigurationApi";

const auth = vi.hoisted(() => ({
  canManage: true, role: "procurement" as "procurement" | "super_admin"
}));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: auth.role, role: auth.role }, authorization: {} }) }));
vi.mock("../../auth/authorization", () => ({ hasFrontendPermission: () => auth.canManage }));
vi.mock("../../api/client", async importOriginal => {
  const original = await importOriginal<typeof import("../../api/client")>();
  return { ...original, apiClient: { ...original.apiClient, get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } };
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
let materialWorkbookEnabled: boolean;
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

async function chooseType(user: ReturnType<typeof setup>, editor: HTMLElement, name = "Type One") {
  const fields = within(editor);
  const category = fields.getByRole("combobox", { name: "Material Category" });
  if ((category as HTMLInputElement).value !== "Board materials") {
    await user.click(category);
    await user.click(await fields.findByRole("option", { name: "Board materials" }));
  }
  const type = fields.getByRole("combobox", { name: "Type of material" });
  if ((type as HTMLInputElement).value !== name) {
    await user.click(type);
    await user.click(await fields.findByRole("option", { name }));
  }
}

async function fillMaterial(user: ReturnType<typeof setup>, editor: HTMLElement) {
  const fields = within(editor);
  await chooseType(user, editor);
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
  materialWorkbookEnabled = false;
  vi.resetAllMocks();
  vi.mocked(apiClient.get).mockImplementation(async path => {
    const url = new URL(path, "http://test");
    const route = url.pathname.replace(apiPrefix, "");
    if (url.pathname === specificationPath) return { items: specifications };
    if (route.endsWith("/vendor-prices")) return { items: [] };
    if (route === "/material-names") return { items: [{ id: "material-board", name: "Acoustic board", categoryId: "option-material_category", materialTypeId: material.materialTypeId }] };
    if (route === "/units") return { items: [
      { id: "unit-sqft", name: "Square foot", code: "SQFT", decimalScale: 2, purposes: ["work"] },
      { id: "unit-box", name: "Box", code: "BOX", decimalScale: 0 }
    ] };
    if (route === "/baskets") return { ...list(basket), materialWorkbookEnabled };
    if (route === `/baskets/${basket.id}/sub-baskets`) return list(subBasket);
    if (route === `/baskets/${basket.id}/main-lines`) {
      return url.searchParams.get("subBasketId") === subBasket.id ? list(line, other) : list();
    }
    if (route.startsWith("/main-lines/")) {
      const id = route.split("/").at(-1)!;
      return item(id);
    }
    if (route === "/workbook") return { lines: [], hierarchy: [{ mainBasket: basket.name, mainBasketId: basket.id, subBasket: subBasket.name, subBasketId: subBasket.id, mainLine: line.name, mainLineId: line.id, revisionId: "r1", expectedVersion: 1 }] };
    if (route === "/master-options") {
      const kind = url.searchParams.get("kind");
      const categoryId = url.searchParams.get("categoryId");
      const selectedId = url.searchParams.get("selectedId");
      const category = { id: "option-material_category", kind: "material_category", name: "Board materials", active: true, displayOrder: 0, version: 1 };
      const type = { id: material.materialTypeId, kind: "material_type", name: materialTypeName, categoryId: category.id, active: true, displayOrder: 0, version: 1 };
      const metal = { ...category, id: "metal", name: "Metal" };
      const options = kind === "material_category" ? [category] : categoryId === category.id ? [type] : [];
      return { items: options, nextOffset: null, selected: [category, type, metal].find(option => option.id === selectedId) };
    }
    if (route === "/material-options") {
      const kind = url.searchParams.get("kind");
      return { items: [{ id: `option-${kind}`, kind, name: kind === "brand" ? "Brand One" : kind === "material_category" ? "Board materials" : materialTypeName }] };
    }
    throw new Error(`Unexpected route ${route}`);
  });
});

describe("Procurement Material Configuration", () => {
  it.each([
    { enabled: false, permitted: true },
    { enabled: true, permitted: false }
  ])("hides workbook actions when capability=$enabled and permission=$permitted", async ({ enabled, permitted }) => {
    materialWorkbookEnabled = enabled;
    auth.canManage = permitted;
    setup();
    await screen.findByRole("button", { name: basket.name });
    for (const name of ["Download template", "Export saved items", "Upload workbook"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(apiClient.post).not.toHaveBeenCalled();
  });

  it("previews and applies the catalogue workbook above the Main Baskets for Procurement", async () => {
    materialWorkbookEnabled = true;
    vi.mocked(apiClient.post).mockResolvedValueOnce({ issues: [], previewToken: "reviewed",
      rows: [{ row: 6, operation: "update", description: material.description }] })
      .mockResolvedValueOnce({ appliedCount: 1 });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const user = setup(apiPrefix, client);
    const basketButton = await screen.findByRole("button", { name: basket.name });
    for (const name of ["Download template", "Export saved items", "Upload workbook"]) {
      const action = screen.getByRole("button", { name });
      expect(action).toBeVisible();
      expect(action.compareDocumentPosition(basketButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    const buffer = await createMaterialCatalogueBuffer({ lines: [{ mainBasket: basket.name, subBasket: subBasket.name,
      mainLine: line.name, revisionId: "revision-1", expectedVersion: 1, items: [material] }] });
    const file = new File([buffer], "catalogue.xlsx");
    Object.defineProperty(file, "arrayBuffer", { value: async () => buffer });
    await user.upload(screen.getByLabelText("Choose material workbook"), file);
    expect(await screen.findByText("catalogue.xlsx")).toBeVisible();
    await waitFor(() => expect(screen.getByRole("button", { name: "Apply" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("1 material row applied.")).toBeVisible();
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["procurement-material-master-options"] }));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["material-specification-masters"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["procurement-material-configuration", "catalogue"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["ai-estimator-knowledge", "masters"] });
    expect(apiClient.post).toHaveBeenNthCalledWith(1, `${apiPrefix}/workbook/preview`, {
      rows: [expect.objectContaining({ mainBasket: basket.name, subBasket: subBasket.name, mainLine: line.name })]
    }, expect.anything());
    expect(apiClient.post).toHaveBeenNthCalledWith(2, `${apiPrefix}/workbook/apply`, expect.objectContaining({
      previewToken: "reviewed", idempotencyKey: expect.any(String)
    }), expect.anything());
  });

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

  it("keeps keyboard focus on category and type while dependent material fields reset", async () => {
    const user = setup();
    await openLine(user, line.name);
    const editor = await screen.findByRole("region", { name: "Material Mode" });
    const fields = within(editor);
    const category = fields.getByRole("combobox", { name: "Material Category" });
    await user.click(category);
    await fields.findByRole("option", { name: "Board materials" });
    await user.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => expect(category).toHaveValue("Board materials"));
    expect(fields.getByRole("combobox", { name: "Material Category" })).toBe(category);
    expect(category).toHaveFocus();
    const type = fields.getByRole("combobox", { name: "Type of material" });
    await user.click(type);
    await fields.findByRole("option", { name: "Type One" });
    await user.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => expect(type).toHaveValue("Type One"));
    expect(fields.getByRole("combobox", { name: "Type of material" })).toBe(type);
    expect(type).toHaveFocus();
  });

  it("uses the same active Configuration units in both dropdowns and offers inline master creation", async () => {
    auth.role = "super_admin";
    let unitCreated = false;
    const newUnit = { id: "unit-roll", name: "Roll", code: "ROLL", decimalScale: 0 };
    const existingGet = vi.mocked(apiClient.get).getMockImplementation()!;
    vi.mocked(apiClient.get).mockImplementation(async (...args) => {
      const result = await existingGet(...args);
      return args[0] === `${apiPrefix}/units` && unitCreated
        ? { items: [...(result as { items: unknown[] }).items, newUnit] } : result;
    });
    vi.mocked(apiClient.post).mockImplementation(async path => {
      if (path.endsWith("/units")) { unitCreated = true; return newUnit; }
      if (path.endsWith("/master-options")) return { id: "metal", kind: "material_category", name: "Metal", active: true, displayOrder: 0, version: 1 };
      throw new Error(`Unexpected route ${path}`);
    });
    const user = setup(`${adminPage}?mainLineId=${line.id}`);
    const editor = await screen.findByRole("region", { name: "Material Mode" });
    const category = within(editor).getByRole("combobox", { name: "Material Category" });
    await user.click(category);
    await user.click(await within(editor).findByRole("button", { name: "Add material category" }));
    await user.type(within(editor).getByRole("textbox", { name: "New material category" }), "Metal");
    await user.click(within(editor).getByRole("button", { name: "Save material category" }));
    await waitFor(() => expect(within(editor).getByRole("combobox", { name: "Material Category" })).toHaveValue("Metal"));
    expect(within(editor).queryByText(/Commercial Details|Quality & Inspection|Delivery instructions and storage/)).not.toBeInTheDocument();

    const materialUnit = within(editor).getByRole<HTMLSelectElement>("combobox", { name: "Material Unit" });
    const packUnit = within(editor).getByRole<HTMLSelectElement>("combobox", { name: "Pack Unit" });
    for (const select of [materialUnit, packUnit]) {
      expect(select.options[0]?.text).toBe("Add unit");
      expect(within(select).getByRole("option", { name: /Square foot/ })).toBeInTheDocument();
      expect(within(select).getByRole("option", { name: /Box/ })).toBeInTheDocument();
    }
    await user.selectOptions(packUnit, packUnit.options[0]!);
    const addUnit = within(await screen.findByRole("dialog", { name: "Quick add UOM" }));
    await user.type(addUnit.getByRole("textbox", { name: "Name" }), "Roll");
    await user.click(addUnit.getByRole("button", { name: "Add UOM" }));
    await waitFor(() => expect(packUnit).toHaveValue("unit-roll"));
    expect(within(materialUnit).getByRole("option", { name: /Roll/ })).toBeInTheDocument();
  });

  it("saves distinct material and pack units with independently assigned delivery verifier roles", async () => {
    const user = setup();
    vi.mocked(apiClient.put).mockResolvedValue({ ...item(line.id), version: 8 });
    await openLine(user, line.name);
    const editor = await screen.findByRole("region", { name: "Material Mode" });
    const fields = within(editor);
    await chooseType(user, editor);
    const names = fields.getByRole("combobox", { name: "Material Name" });
    await user.type(names, "Acoustic");
    await user.click(await fields.findByRole("option", { name: "Acoustic board" }));
    await fillMaterial(user, editor);
    await user.selectOptions(fields.getByRole("combobox", { name: "Material Unit" }), "unit-sqft");
    await user.selectOptions(fields.getByRole("combobox", { name: "Pack Unit" }), "unit-box");
    await user.type(fields.getByRole("textbox", { name: "Pack quantity" }), "16");
    await user.type(fields.getByRole("textbox", { name: "Lead time (days)" }), "4");
    await user.click(within(fields.getByRole("group", { name: "Physical verification before delivery" })).getByRole("radio", { name: "Yes" }));
    await user.click(within(fields.getByRole("group", { name: "Physical verification after delivery" })).getByRole("radio", { name: "Yes" }));
    await user.click(fields.getByRole("button", { name: "Add item" }));
    expect(await fields.findByText("Select at least one before-delivery verifier.")).toBeVisible();
    expect(await fields.findByText("Select at least one after-delivery verifier.")).toBeVisible();
    expect(apiClient.put).not.toHaveBeenCalled();
    const before = within(fields.getByRole("group", { name: "Before-delivery verification responsibilities" }));
    await user.click(before.getByRole("checkbox", { name: "Designer" }));
    await user.click(before.getByRole("checkbox", { name: "Procurement" }));
    const after = within(fields.getByRole("group", { name: "After-delivery verification responsibilities" }));
    await user.click(after.getByRole("checkbox", { name: "Project Manager" }));
    await user.click(within(fields.getByRole("group", { name: "Physical verification after delivery" })).getByRole("radio", { name: "No" }));
    const confirmation = within(await screen.findByRole("alertdialog", { name: "Turn off delivery verification?" }));
    await user.click(confirmation.getByRole("button", { name: "Keep verification" }));
    expect(after.getByRole("checkbox", { name: "Project Manager" })).toBeChecked();
    await user.click(fields.getByRole("button", { name: "Add item" }));
    await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
      itemChange: expect.objectContaining({ operation: "add", value: expect.objectContaining({
        beforeDeliveryResponsibleRoles: ["designer", "procurement"], afterDeliveryResponsibleRoles: ["site_manager"],
        packQuantity: { quantity: "16", unit: "Square foot" },
        details: expect.objectContaining({ materialId: "material-board", materialUnitId: "unit-sqft", packUnitId: "unit-box", leadTimeDays: 4 })
      }) })
    })));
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
    await user.selectOptions(editor.getAllByRole("combobox", { name: "Finish" }).find(element => element.tagName === "SELECT")!, "matte");
    await user.selectOptions(editor.getByRole("combobox", { name: "Sealed" }), "false");
    await user.type(editor.getByRole("textbox", { name: "Pack quantity" }), "12.0");
    await user.type(editor.getByRole("textbox", { name: "Pack contents unit" }), "sheets");
    await user.click(editor.getByRole("button", { name: "Add item" }));
    await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith(expect.any(String), {
      category: "material", expectedVersion: 7,
      itemChange: { operation: "add", id: expect.any(String), value: expect.objectContaining({
        specification: { definitionId: "spec-v1", values: { thickness: "1.25", finish: "matte", sealed: false } },
        packQuantity: { quantity: "12", unit: "sheets" }
      }) }
    }));
    expect(screen.queryByRole("button", { name: "Manage specifications" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload workbook" })).toBeVisible();
  });

  it("confirms a material type change and carries over technical values with matching field rules", async () => {
    const original = vi.mocked(apiClient.get).getMockImplementation()!;
    const categoryId = "option-material_category";
    const firstFields = [
      { id: "finish", label: "Current finish", kind: "text" as const, required: false },
      { id: "thickness", label: "Original thickness", kind: "decimal" as const, required: false, unit: "mm" }
    ];
    const first = {
      id: "spec-first", materialTypeId: material.materialTypeId, categoryId, revisionNumber: 1, version: 1,
      status: "active" as const, updatedAt: "2026-12-04", fields: firstFields
    };
    specifications = [first];
    vi.mocked(apiClient.get).mockImplementation(async (path, options) => {
      if (path === `${apiPrefix}/material-types/type-two/specifications`) return { items: [{
        ...first, id: "spec-second", materialTypeId: "type-two", fields: [
          { ...firstFields[0], label: "New finish" }, { ...firstFields[1], label: "New thickness", unit: "cm" }
        ]
      }] } as never;
      const result = await original(path, options);
      if (path.includes("master-options?kind=material_type")) {
        const type = { id: "type-two", name: "Type Two", kind: "material_type", categoryId, active: true, displayOrder: 0, version: 1 };
        const page = result as { items: readonly unknown[]; selected?: unknown };
        if (path.includes("selectedId=type-two")) return { ...page, selected: type } as never;
        if (path.includes("categoryId=")) return { ...page, items: [...page.items, type] } as never;
      }
      return result;
    });
    const user = setup();
    await openLine(user, line.name);
    const editor = screen.getByRole("region", { name: "Material Mode" });
    await chooseType(user, editor);
    const fields = within(editor);
    await user.type(await fields.findByRole("textbox", { name: "Current finish" }), "Satiny");
    await user.type(fields.getByRole("textbox", { name: "Original thickness (mm)" }), "12.5");
    await chooseType(user, editor, "Type Two");
    const confirmation = within(await screen.findByRole("alertdialog", { name: "Change material category or type?" }));
    await user.click(confirmation.getByRole("button", { name: "Keep current selection" }));
    expect(fields.getByRole("textbox", { name: "Current finish" })).toHaveValue("Satiny");
    await chooseType(user, editor, "Type Two");
    await user.click(await screen.findByRole("button", { name: "Change and review specifications" }));
    expect(await fields.findByText("Review these specification values for the selected type: Original thickness.")).toBeVisible();
    expect(fields.getByRole("textbox", { name: "New finish" })).toHaveValue("Satiny");
    expect(fields.getByRole("textbox", { name: "New thickness (cm)" })).toHaveValue("");
  });

  it("initializes specification defaults and preserves a deliberate clear while editing other fields", async () => {
    specifications = [{
      id: "spec-defaults", materialTypeId: material.materialTypeId, revisionNumber: 1, version: 1, status: "active",
      updatedAt: "2026-12-04", fields: [
        { id: "finish", label: "Default finish", kind: "text", required: false, defaultValue: "Matte" },
        { id: "sealed", label: "Sealed by default", kind: "boolean", required: true, defaultValue: false }
      ]
    }];
    const user = setup();
    await openLine(user, line.name);
    const editor = screen.getByRole("region", { name: "Material Mode" });
    await chooseType(user, editor);
    const finish = await within(editor).findByRole("textbox", { name: "Default finish" });
    const sealed = within(editor).getByRole("combobox", { name: "Sealed by default" });
    expect(finish).toHaveValue("Matte");
    expect(sealed).toHaveValue("false");
    await user.clear(finish);
    await user.selectOptions(sealed, "true");
    expect(finish).toHaveValue("");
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
    await screen.findByRole("combobox", { name: "Type of material" });
    await chooseType(user, screen.getByRole("region", { name: "Material Mode" }));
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

  it("deletes only the selected saved row through the existing confirmation", async () => {
    const current = item(line.id);
    const groupId = "group-one";
    const details = { categoryId: "option-material_category" };
    const saved = { ...current, activeRevision: { ...current.activeRevision, materialItems: [
      { ...material, details, materialGroupId: groupId },
      { ...material, details, id: "sibling", description: "Sibling", brandId: "brand-two", materialGroupId: groupId },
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
    expect(screen.queryByRole("button", { name: /Add variant/ })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /Delete Waterproof laminate/ }));
    const confirmation = within(await screen.findByRole("alertdialog", { name: "Remove material item?" }));
    expect(apiClient.put).not.toHaveBeenCalled();
    await user.click(confirmation.getByRole("button", { name: "Remove item" }));
    await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith(expect.any(String), {
      category: "material", expectedVersion: 7,
      itemChange: { operation: "remove", id: material.id }
    }));
  });

  it("opens a saved legacy material directly for editing without exposing Add variant", async () => {
    const current = item(line.id);
    const saved = { ...current, activeRevision: { ...current.activeRevision, materialItems: [material] } };
    const original = vi.mocked(apiClient.get).getMockImplementation()!;
    vi.mocked(apiClient.get).mockImplementation((path, options) =>
      path === `${apiPrefix}/main-lines/${line.id}` ? Promise.resolve(saved as never) : original(path, options));
    const user = setup();
    await openLine(user, line.name);
    expect(screen.queryByRole("button", { name: /Add variant/ })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /Edit Waterproof laminate/ }));
    expect(screen.getByRole("heading", { name: "Edit Material" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Material Category" })).toBeEnabled();
    expect(apiClient.put).not.toHaveBeenCalled();
  });

  it("lets Super Admin rename a type, activate its definition, and see its history", async () => {
    auth.role = "super_admin";
    const draft: MaterialSpecificationDefinition = {
      id: "spec-v1", materialTypeId: material.materialTypeId, categoryId: "option-material_category", revisionNumber: 1, version: 1, status: "draft", updatedAt: "2026-12-04",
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
    await screen.findByRole("combobox", { name: "Type of material" });
    await chooseType(user, screen.getByRole("region", { name: "Material Mode" }));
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
    expect(apiClient.post).toHaveBeenCalledWith(specificationPath, { action: "save_draft", categoryId: "option-material_category", expectedVersion: 0, fields: [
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
    expect(screen.getByRole("combobox", { name: "Type of material" })).toHaveValue(materialTypeName);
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
    expect(within(editor).getByRole("heading", { name: "Add Material" })).toBeInTheDocument();
    expect(within(editor).queryByRole("heading", { name: "Mode" })).not.toBeInTheDocument();
    expect(editor).toHaveClass("knowledge-material-mode--compact");
    const information = within(editor).getByRole("combobox", { name: "Material Category" }).closest("fieldset");
    expect(information).toHaveClass("material-information-grid");
    expect(within(information!).getByRole("combobox", { name: "Type of material" })).toBeInTheDocument();
    expect(within(information!).getByRole("combobox", { name: "Material Name" })).toBeInTheDocument();
    expect(within(information!).getByLabelText("Material Image")).toBeInTheDocument();
    const technical = within(editor).getByText("Technical Specifications").closest("details")!;
    expect(technical.open).toBe(false);
    await user.click(within(editor).getByText("Technical Specifications"));
    expect(technical.open).toBe(true);
    expect(within(editor).queryByRole("textbox", { name: /Price .* per pack/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Overview" })).not.toBeInTheDocument();
    await fillMaterial(user, editor);
    await user.click(within(editor).getByRole("button", { name: "Add item" }));
    expect(await within(editor).findByRole("row", { name: /Waterproof laminate/ })).toBeInTheDocument();
    expect(apiClient.put).toHaveBeenCalledWith(`${apiPrefix}/main-lines/${line.id}/revisions/active-${line.id}/material-configuration`, {
      category: "material", expectedVersion: 7,
      itemChange: { operation: "add", id: expect.any(String), value: {
        description: "Waterproof laminate", brandId: "option-brand", materialTypeId: "option-material_type",
        packSize: "Box of 12", minimumOrderQuantity: 3, details: { categoryId: "option-material_category" }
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
        packSize: material.packSize, minimumOrderQuantity: material.minimumOrderQuantity, details: { categoryId: "option-material_category" }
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

it("expands the 12 material technical fields without product controls and preserves values when collapsed", async () => {
  auth.role = "super_admin";
  const user = setup(`${adminPage}?mainLineId=${line.id}`);
  const editor = await screen.findByRole("region", { name: "Material Mode" });
  const fields = within(editor);
  const toggle = fields.getByText("Technical Specifications", { selector: "summary" });
  const panel = toggle.closest("details")!;
  expect(panel).not.toHaveAttribute("open");
  await user.click(toggle);
  expect(panel).toHaveAttribute("open");
  for (const label of ["Length", "Width", "Height", "Thickness", "Diameter", "Weight", "Colour", "Finish", "Material Grade", "Material Composition", "Technical Rating", "Warranty Period"]) {
    expect(fields.getByLabelText(label, { exact: true })).toBeVisible();
  }
  expect(fields.queryByLabelText("Product Model")).not.toBeInTheDocument();
  expect(fields.queryByLabelText("Product Code")).not.toBeInTheDocument();
  expect(fields.queryByLabelText("Technical Datasheet")).not.toBeInTheDocument();
  expect(fields.queryByText(/Select a brand to enter its model/)).not.toBeInTheDocument();
  await fillMaterial(user, editor);
  fireEvent.change(fields.getByLabelText("Length", { exact: true }), { target: { value: "0" } });
  fireEvent.change(fields.getByLabelText("Length unit"), { target: { value: "mm" } });
  expect(fields.queryByText(/Product details for|Technical product details for/)).not.toBeInTheDocument();
  expect(fields.queryByLabelText("Product Model")).not.toBeInTheDocument();
  await user.click(toggle);
  expect(panel).not.toHaveAttribute("open");
  await user.click(toggle);
  expect(fields.getByLabelText("Length", { exact: true })).toHaveValue(0);
  vi.mocked(apiClient.put).mockResolvedValue({ ...item(line.id), version: 8 });
  await user.click(fields.getByRole("button", { name: "Add item" }));
  await waitFor(() => expect(apiClient.put).toHaveBeenCalled());
  expect(JSON.stringify(vi.mocked(apiClient.put).mock.calls[0]?.[1])).toContain('"technicalDetails":{"length":{"value":0,"unit":"mm"}}');
});

it("reveals invalid technical values when saving a collapsed panel", async () => {
  auth.role = "super_admin";
  const user = setup(`${adminPage}?mainLineId=${line.id}`);
  const editor = await screen.findByRole("region", { name: "Material Mode" });
  const fields = within(editor);
  await fillMaterial(user, editor);
  const toggle = fields.getByText("Technical Specifications", { selector: "summary" });
  const panel = toggle.closest("details")!;
  await user.click(toggle);
  fireEvent.change(fields.getByLabelText("Length", { exact: true }), { target: { value: "-1" } });
  fireEvent.change(fields.getByLabelText("Length unit"), { target: { value: "mm" } });
  await user.click(toggle);
  expect(panel).not.toHaveAttribute("open");
  await user.click(fields.getByRole("button", { name: "Add item" }));
  expect(panel).toHaveAttribute("open");
  expect(fields.getByLabelText("Length", { exact: true })).toHaveAttribute("aria-invalid", "true");
  expect(apiClient.put).not.toHaveBeenCalled();
});

it("omits both product sections for multiple brands and preserves saved product data on an unrelated edit", async () => {
  auth.role = "super_admin";
  const product = { model: "MODEL-A", code: "CODE-A", datasheetId: "saved-pdf", catalogueId: "saved-catalogue",
    warrantyMonths: 36, sizes: ["1200 x 600"], finishes: ["Matte"], variants: ["Warm grey"] };
  const current = item(line.id);
  const saved = { ...current, activeRevision: { ...current.activeRevision, materialItems: [
    { ...material, materialGroupId: "group-one", details: { categoryId: "option-material_category", product } },
    { ...material, id: "material-two", brandId: "brand-two", materialGroupId: "group-one",
      details: { categoryId: "option-material_category", product: { model: "MODEL-B", code: "CODE-B" } } }
  ] } };
  const original = vi.mocked(apiClient.get).getMockImplementation()!;
  vi.mocked(apiClient.get).mockImplementation((path, options) => {
    if (path === `${apiPrefix}/main-lines/${line.id}`) return Promise.resolve(saved as never);
    if (path.includes("/material-options?kind=brand")) return Promise.resolve({ items: [
      { id: material.brandId, kind: "brand", name: "Brand One" }, { id: "brand-two", kind: "brand", name: "Brand Two" }
    ] } as never);
    return original(path, options);
  });
  vi.mocked(apiClient.put).mockResolvedValue({ ...saved, version: 8 });
  const user = setup(`${adminPage}?mainLineId=${line.id}`);
  const editor = await screen.findByRole("region", { name: "Material Mode" });
  const fields = within(editor);
  await user.click((await fields.findAllByRole("button", { name: /^Edit Waterproof laminate/ }))[0]!);
  await user.click(fields.getByText("Technical Specifications", { selector: "summary" }));
  await user.click(fields.getByLabelText("Brands", { selector: "summary" }));
  expect(fields.getByRole("checkbox", { name: "Brand One" })).toBeChecked();
  expect(fields.getByRole("checkbox", { name: "Brand Two" })).toBeChecked();
  await user.keyboard("{Escape}");
  for (const label of ["Product Model", "Product Code", "Technical Datasheet", "Available sizes", "Available finishes", "Available variants", "Product catalogue", "Product warranty (months)"]) {
    expect(fields.queryByLabelText(label)).not.toBeInTheDocument();
  }
  expect(fields.queryByText(/Product details for|Technical product details for/)).not.toBeInTheDocument();
  fireEvent.change(fields.getByRole("textbox", { name: "Description" }), { target: { value: "Updated laminate description" } });
  await user.click(fields.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(apiClient.put).toHaveBeenCalledOnce());
  expect(apiClient.put).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
    itemChange: expect.objectContaining({ operation: "update", id: material.id,
      value: expect.objectContaining({ description: "Updated laminate description", details: expect.objectContaining({ product }) }) })
  }));
});


it("downloads catalogue template XLSX with every technical field in the main worksheet", async () => {
  materialWorkbookEnabled = true;
  const createObjectURL = vi.fn((_blob: Blob) => "blob:catalogue-template");
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  const anchor = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function(this: HTMLAnchorElement) {
    expect(this.download).toBe("Lisno-material-catalogue-template.xlsx");
  });
  try {
    const user = setup();
    await user.click(await screen.findByRole("button", { name: "Download template" }));
    expect(await screen.findByText("Material template downloaded.")).toBeVisible();
    expect(anchor).toHaveBeenCalledOnce();
    const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(createObjectURL.mock.calls[0]![0]);
    });
    const book = new Workbook();
    await book.xlsx.load(bytes);
    const main = book.getWorksheet("Material Configuration")!;
    const headers = main.getRow(5).values as unknown[];
    expect(headers.slice(headers.indexOf("Length"), headers.indexOf("Length") + 20)).toEqual(MATERIAL_WORKBOOK_TECHNICAL_HEADERS);
    for (const header of ["leadTime", "Specification", "clearFields", "Brand Products", "packQuantity"]) expect(headers).not.toContain(header);
    for (const header of ["Lead Time Days", "Pack Unit", "Pack Quantity"]) expect(headers.filter(value => value === header)).toHaveLength(1);
    expect(book.getWorksheet("Material Specifications")!.rowCount).toBe(1);
  } finally {
    anchor.mockRestore();
  }
});


describe("Material Configuration catalogue presentation", () => {
  it.each(["procurement", "super_admin"] as const)("renders truthful columns and authorized actions for %s", async role => {
    auth.role = role;
    const user = setup(role === "super_admin" ? adminPage : apiPrefix);
    const main = await screen.findByRole("button", { name: basket.name });
    expect(main).toHaveAttribute("aria-expanded", "false");
    await user.click(main);
    expect(main).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByText("1 Sub Basket")).toBeVisible();
    expect(await screen.findByText("2 Main Lines")).toBeVisible();
    await user.click(screen.getByRole("button", { name: subBasket.name }));
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("columnheader").map(node => node.textContent)).toEqual([
      "#", "Main Line (Work Item)", "Code", "Type", "Technical Specification", "Actions"
    ]);
    expect(within(table).getAllByText("Not configured")).toHaveLength(6);
    expect(within(table).getByText("01")).toBeVisible();
    expect(screen.queryByText("ML-POP-001")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload" })).not.toBeInTheDocument();
    if (role === "super_admin") {
      expect(screen.getByRole("button", { name: "Add Main Line" })).toBeVisible();
      expect(screen.getByRole("button", { name: `Delete ${line.name}` })).toBeVisible();
    } else {
      expect(screen.queryByRole("button", { name: "Add Main Line" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Delete / })).not.toBeInTheDocument();
    }
    expect((await axe.run(screen.getByRole("region", { name: "Material Configuration" }), { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
    await user.click(screen.getByRole("button", { name: `Edit materials for ${line.name}` }));
    await screen.findByRole("region", { name: "Material Mode" });
    await user.click(screen.getByRole("button", { name: "Back to Main Lines" }));
    expect(screen.getByRole("button", { name: `Edit materials for ${line.name}` })).toHaveFocus();
  });

  it("uses total counts instead of loaded rows and numbers subsequent pages continuously", async () => {
    const original = vi.mocked(apiClient.get).getMockImplementation()!;
    vi.mocked(apiClient.get).mockImplementation((path, options) => {
      const url = new URL(path, "http://test");
      if (url.pathname === `${apiPrefix}/baskets/${basket.id}/main-lines` && url.searchParams.has("subBasketId")) {
        const offset = Number(url.searchParams.get("offset"));
        return Promise.resolve({ items: offset ? [other] : [line], pagination: { total: 35, offset, limit: 30, hasMore: offset === 0 } });
      }
      return original(path, options);
    });
    const user = setup();
    await user.click(await screen.findByRole("button", { name: basket.name }));
    expect(await screen.findByText("35 Main Lines")).toBeVisible();
    await user.click(screen.getByRole("button", { name: subBasket.name }));
    await screen.findByRole("button", { name: line.name });
    await user.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByRole("button", { name: other.name })).toBeVisible();
    expect(screen.getByText("02")).toBeVisible();
    expect(screen.getByText("35 Main Lines")).toBeVisible();
    expect(vi.mocked(apiClient.get).mock.calls.some(([path]) => path.includes("limit=1"))).toBe(true);
  });

  it("does not turn a failed count into zero and recovers from the expanded list", async () => {
    const original = vi.mocked(apiClient.get).getMockImplementation()!;
    vi.mocked(apiClient.get).mockImplementation((path, options) => {
      const url = new URL(path, "http://test");
      return url.searchParams.get("limit") === "1" ? Promise.reject(new Error("Unavailable")) : original(path, options);
    });
    const user = setup();
    await user.click(await screen.findByRole("button", { name: basket.name }));
    expect(await screen.findByText("Count unavailable")).toBeVisible();
    expect(screen.queryByText("0 Main Lines")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: subBasket.name }));
    expect(await screen.findByText("2 Main Lines")).toBeVisible();
  });

  it("retains direct Main Lines and read-only actions", async () => {
    auth.canManage = false;
    const original = vi.mocked(apiClient.get).getMockImplementation()!;
    vi.mocked(apiClient.get).mockImplementation((path, options) => {
      const url = new URL(path, "http://test");
      return url.pathname.endsWith("/main-lines") && url.searchParams.get("ungrouped") === "true"
        ? Promise.resolve(list({ ...other, name: "A long direct Main Line retained outside any Sub Basket" })) : original(path, options);
    });
    const user = setup();
    await user.click(await screen.findByRole("button", { name: basket.name }));
    await user.click(await screen.findByRole("button", { name: "Items directly under Main Basket" }));
    expect(screen.getByRole("button", { name: "View materials for A long direct Main Line retained outside any Sub Basket" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Edit materials/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Delete / })).not.toBeInTheDocument();
  });
});


it("keeps last-direct-row deletion mounted when catalogue refresh fails and retries without deleting again", async () => {
  auth.role = "super_admin";
  const original = vi.mocked(apiClient.get).getMockImplementation()!;
  let deleted = false;
  let refreshFails = true;
  const current = { ...line, mainLineId: line.id, mainLineName: line.name, basketId: basket.id, basketName: basket.name,
    subBasketId: null, subBasketName: null, version: 4, status: "draft", allowedActions: ["archive"], itemType: "main_line" };
  vi.mocked(apiClient.get).mockImplementation((path, options) => {
    const url = new URL(path, "http://test");
    if (url.pathname === `/admin/ai-estimator-knowledge/main-lines/${line.id}`) return Promise.resolve(current);
    if (url.pathname === `${apiPrefix}/baskets/${basket.id}/main-lines` && url.searchParams.get("ungrouped") === "true") {
      return deleted && refreshFails ? Promise.reject(new Error("Catalogue unavailable"))
        : Promise.resolve(deleted ? list() : list({ ...line, status: "draft" }));
    }
    return original(path, options);
  });
  vi.mocked(apiClient.delete).mockImplementation(async () => { deleted = true; return { mainLineId: line.id, deleted: true }; });
  const user = setup(adminPage);
  await user.click(await screen.findByRole("button", { name: basket.name }));
  await user.click(await screen.findByRole("button", { name: "Items directly under Main Basket" }));
  await user.click(screen.getByRole("button", { name: `Delete ${line.name}` }));
  await user.type(await screen.findByRole("textbox", { name: "Reason" }), "Remove obsolete line");
  await waitFor(() => expect(screen.getByRole("button", { name: "Delete permanently" })).toBeEnabled());
  await user.click(screen.getByRole("button", { name: "Delete permanently" }));
  expect(await screen.findByRole("button", { name: "Retry catalogue refresh" })).toBeVisible();
  expect(apiClient.delete).toHaveBeenCalledOnce();
  refreshFails = false;
  await user.click(screen.getByRole("button", { name: "Retry catalogue refresh" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(apiClient.delete).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "Items directly under Main Basket" })).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText("No Main Lines are available.")).toBeVisible();
  expect(document.activeElement).not.toBe(document.body);
});
