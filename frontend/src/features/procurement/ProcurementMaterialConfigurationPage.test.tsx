import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
  return { ...original, apiClient: { ...original.apiClient, get: vi.fn(), put: vi.fn() } };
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
  vi.resetAllMocks();
  vi.mocked(apiClient.get).mockImplementation(async path => {
    const url = new URL(path, "http://test");
    const route = url.pathname.replace(apiPrefix, "");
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
      return { items: [{ id: `option-${kind}`, kind, name: kind === "brand" ? "Brand One" : "Type One" }] };
    }
    throw new Error(`Unexpected route ${route}`);
  });
});

describe("Procurement Material Configuration", () => {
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
