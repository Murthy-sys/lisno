import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import type { KnowledgeItemDetail, KnowledgeMainLine } from "../ai-estimator-knowledge/knowledgeTypes";
import { getKnowledgeItem } from "../ai-estimator-knowledge/knowledgeApi";
import { MaterialCatalogueCreateAction, MaterialCatalogueDeleteDialog } from "./MaterialCatalogueStructureActions";
import { procurementMaterialKeys } from "./procurementMaterialConfigurationApi";

const state = vi.hoisted(() => ({ role: "super_admin", allowed: true, create: null as unknown, deletion: null as unknown }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { role: state.role }, authorization: {} }) }));
vi.mock("../../auth/authorization", () => ({ hasFrontendPermission: () => state.allowed }));
vi.mock("../ai-estimator-knowledge/knowledgeApi", () => ({ getKnowledgeItem: vi.fn() }));
vi.mock("../ai-estimator-knowledge/CreateKnowledgeItemDialog", () => ({ CreateKnowledgeItemDialog: (props: unknown) => {
  state.create = props;
  return <div role="dialog" aria-label="Create Main Line" />;
} }));
vi.mock("../ai-estimator-knowledge/KnowledgeMainLineDeleteDialog", () => ({ KnowledgeMainLineDeleteDialog: (props: unknown) => {
  state.deletion = props;
  return <div role="dialog" aria-label="Reviewed deletion" />;
} }));

const actor = { createdById: "admin-a", updatedById: "admin-a", createdAt: "2026-12-15T10:00:00Z", updatedAt: "2026-12-15T10:00:00Z" };
const line: KnowledgeMainLine = { ...actor, id: "line-a", basketId: "basket-a", subBasketId: "sub-a", name: "Ceiling",
  version: 3, completionRequired: false, description: null, displayOrder: 0, status: "draft", activeRevisionId: null, draftRevisionId: null };
const detail: KnowledgeItemDetail = { ...actor, id: line.id, mainLineId: line.id, basketId: line.basketId, subBasketId: line.subBasketId,
  basketName: "Ceilings", subBasketName: "Finishes", mainLineName: line.name, status: "draft", version: 3, allowedActions: ["archive"],
  completionRequired: false, description: null, activeRevisionId: null, draftRevisionId: null, revisionNumber: null,
  uomId: null, priorityId: null, modeIds: [], surfaceIds: [], vendorIds: [],
  completeness: { percentage: 0, sections: [], blockers: [], warnings: [] }, activeRevision: null, draftRevision: null, blockers: [], warnings: [] };
const list = (id: string) => ({ items: [{ ...line, id }], pagination: { total: 2, limit: 30, offset: 0, hasMore: false } });
function setup(children: React.ReactNode, client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  const view = render(<QueryClientProvider client={client}>{children}</QueryClientProvider>);
  return { ...view, client, user: userEvent.setup() };
}
function deletion(onClose = vi.fn()) {
  return <MaterialCatalogueDeleteDialog line={line} basketId={line.basketId} subBasketId="sub-a" onClose={onClose}
    returnFocusRef={createRef()} fallbackFocusRef={createRef()} />;
}
beforeEach(() => {
  vi.resetAllMocks();
  state.role = "super_admin"; state.allowed = true; state.create = null; state.deletion = null;
  vi.mocked(getKnowledgeItem).mockResolvedValue(detail);
});

describe("Material catalogue structural integration", () => {
  it.each([{ role: "procurement", allowed: true }, { role: "super_admin", allowed: false }])("does not expose creation for $role when permission=$allowed", ({ role, allowed }) => {
    Object.assign(state, { role, allowed });
    setup(<MaterialCatalogueCreateAction basketId="basket-a" subBasketId="sub-a" />);
    expect(screen.queryByRole("button", { name: "Add Main Line" })).not.toBeInTheDocument();
    expect(state.create).toBeNull();
  });

  it("passes stable classification to existing creation and refreshes procurement caches", async () => {
    const { client, user } = setup(<MaterialCatalogueCreateAction basketId="basket-a" subBasketId="sub-a" />);
    const invalidate = vi.spyOn(client, "invalidateQueries");
    await user.click(screen.getByRole("button", { name: "Add Main Line" }));
    const props = state.create as { initialBasketId: string; initialSubBasketId: string; onCreated: () => Promise<void> };
    expect(props).toMatchObject({ initialBasketId: "basket-a", initialSubBasketId: "sub-a" });
    await act(() => props.onCreated());
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["procurement-material-configuration"] }, { throwOnError: true });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Main Line" })).toHaveFocus();
  });

  it("keeps creation open when its catalogue refresh fails", async () => {
    const { client, user } = setup(<MaterialCatalogueCreateAction basketId="basket-a" subBasketId="sub-a" />);
    vi.spyOn(client, "invalidateQueries").mockRejectedValueOnce(new Error("Refresh failed"));
    await user.click(screen.getByRole("button", { name: "Add Main Line" }));
    await expect((state.create as { onCreated: () => Promise<void> }).onCreated()).rejects.toThrow("Refresh failed");
    expect(screen.getByRole("dialog", { name: "Create Main Line" })).toBeVisible();
  });

  it("requires matching current detail before opening the established deletion flow", async () => {
    vi.mocked(getKnowledgeItem).mockResolvedValue({ ...detail, subBasketId: "moved" });
    setup(deletion());
    expect(await screen.findByText(/This Main Line has moved/)).toBeVisible();
    expect(state.deletion).toBeNull();
  });

  it("removes only matching procurement rows/details and retries refresh without repeating deletion", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const key = [...procurementMaterialKeys.mainLines("basket-a", "sub-a"), "super_admin"];
    const otherKey = [...procurementMaterialKeys.mainLines("basket-b", "sub-b"), "super_admin"];
    client.setQueryData(key, { pages: [list(line.id)], pageParams: [0] });
    client.setQueryData(otherKey, { pages: [list("line-b")], pageParams: [0] });
    client.setQueryData(procurementMaterialKeys.item(line.id), { mainLineId: line.id });
    const close = vi.fn();
    const { user } = setup(deletion(close), client);
    await screen.findByRole("dialog", { name: "Reviewed deletion" });
    const props = state.deletion as { target: KnowledgeItemDetail; onCommitted: () => void; onDeleted: () => void };
    expect(props.target).toBe(detail);
    const invalidate = vi.spyOn(client, "invalidateQueries").mockRejectedValueOnce(new Error("Refresh failed"));
    act(() => props.onCommitted());
    expect(client.getQueryData(procurementMaterialKeys.item(line.id))).toBeUndefined();
    expect(client.getQueryData(key)).toMatchObject({ pages: [{ items: [], pagination: { total: 1 } }] });
    expect(client.getQueryData(otherKey)).toMatchObject({ pages: [{ items: [{ id: "line-b" }], pagination: { total: 2 } }] });
    act(() => props.onDeleted());
    expect(await screen.findByText(/The Main Line was deleted, but/)).toBeVisible();
    expect(close).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Retry catalogue refresh" }));
    await waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["procurement-material-configuration"] }, { throwOnError: true });
    expect(getKnowledgeItem).toHaveBeenCalledOnce();
  });
});
