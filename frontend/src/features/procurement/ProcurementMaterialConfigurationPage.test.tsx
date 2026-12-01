import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../../api/client";
import { ProcurementMaterialConfigurationPage } from "./ProcurementMaterialConfigurationPage";

const auth = vi.hoisted(() => ({ canManage: true }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ authorization: {} }) }));
vi.mock("../../auth/authorization", () => ({ hasFrontendPermission: () => auth.canManage }));
vi.mock("../../api/client", async importOriginal => {
  const original = await importOriginal<typeof import("../../api/client")>();
  return { ...original, apiClient: { ...original.apiClient, get: vi.fn(), put: vi.fn() } };
});

const apiPrefix = "/procurement/material-configuration";
const line = { id: "line-laminate", name: "Laminate" };
const other = { id: "line-fabric", name: "Upholstery" };
const basket = { id: "basket-interiors", name: "Interiors", description: null };
const subBasket = { id: "sub-finishes", name: "Finishes" };
const item = (id: string) => ({
  mainLineId: id,
  version: 7,
  draftRevision: null,
  activeRevision: { id: `active-${id}`, revisionNumber: 1, status: "active", category: "work", materialItems: [] }
});
const list = (...items: unknown[]) => ({ items, pagination: { offset: 0, limit: 30, total: items.length, hasMore: false } });

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><ProcurementMaterialConfigurationPage /></QueryClientProvider>);
  return userEvent.setup();
}

async function openLine(user: ReturnType<typeof setup>, name: string) {
  await user.click(await screen.findByRole("button", { name: basket.name }));
  await user.click(await screen.findByRole("button", { name: subBasket.name }));
  await user.click(await screen.findByRole("button", { name }));
}

beforeEach(() => {
  auth.canManage = true;
  vi.resetAllMocks();
  vi.mocked(apiClient.get).mockImplementation(async path => {
    const url = new URL(path, "http://test");
    const route = url.pathname.replace(apiPrefix, "");
    if (route === "/baskets") return list(basket);
    if (route === `/baskets/${basket.id}/sub-baskets`) return list(subBasket);
    if (route === `/baskets/${basket.id}/main-lines`) {
      return url.searchParams.get("subBasketId") === subBasket.id ? list(line, other) : list();
    }
    if (route.startsWith("/main-lines/")) return item(route.split("/").at(-1)!);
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
        materialItems: [{ id: "material-one", description: "Waterproof laminate", brandId: "option-brand",
          materialTypeId: "option-material_type", packSize: "Box of 12", minimumOrderQuantity: 3 }]
      }
    });
    await openLine(user, line.name);
    const editor = await screen.findByRole("region", { name: "Material Mode" });
    expect(within(editor).queryByRole("textbox", { name: /Price .* per pack/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Overview" })).not.toBeInTheDocument();
    await within(editor).findByRole("option", { name: "Type One" });
    await user.selectOptions(within(editor).getByRole("combobox", { name: "Type of material" }), "option-material_type");
    await user.click(within(editor).getByLabelText("Brands", { selector: "summary" }));
    await user.click(within(editor).getByRole("checkbox", { name: "Brand One" }));
    await user.keyboard("{Escape}");
    fireEvent.change(within(editor).getByRole("textbox", { name: "Description" }), { target: { value: "Waterproof laminate" } });
    fireEvent.change(within(editor).getByRole("combobox", { name: "Pack size" }), { target: { value: "Box of 12" } });
    fireEvent.change(within(editor).getByRole("textbox", { name: "MOQ (minimum order quantity)" }), { target: { value: "3" } });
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
});
