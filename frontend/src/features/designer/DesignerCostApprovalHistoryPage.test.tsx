import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CustomCostingHistoryItem, CustomCostingHistoryRevision } from "../../../../shared/estimation/estimateCustomCosting";
import { authorizationFor } from "../../test/authFixtures";
import { server } from "../../test/server";
import { customCostingHistoryFixture } from "../leads/customCosting.test-support";
import { customCostingKeys } from "../leads/customCostingApi";
import { DesignerCostApprovalHistoryPage } from "./DesignerCostApprovalHistoryPage";

const access = vi.hoisted(() => ({ read: true, id: "designer-one", role: "designer" }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: access.id, role: access.role }, authorization: authorizationFor("designer", access.read ? ["design.custom_costing.read"] : []) }) }));
const endpoint = "/api/v1/designer/custom-costing-history";
const page = (items: CustomCostingHistoryItem[], offset = 0, total = items.length) => ({ data: { items, pagination: { total, offset, limit: 20, hasMore: offset + 20 < total } } });
const clone = <T,>(value: T): T => structuredClone(value);

function renderHistory() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const tree = () => <QueryClientProvider client={client}><MemoryRouter><main><DesignerCostApprovalHistoryPage /></main></MemoryRouter></QueryClientProvider>;
  return { client, tree, ...render(tree()) };
}
function revision(item: CustomCostingHistoryItem, input: Partial<CustomCostingHistoryRevision>): CustomCostingHistoryRevision { return { ...clone(item.latestDecision), ...input }; }
async function openItem(name = "POP false ceiling") {
  const trigger = await screen.findByRole("button", { name: `View cost history for ${name}` });
  await userEvent.setup().click(trigger);
  return { trigger, panel: await screen.findByRole("dialog", { name }) };
}
beforeEach(() => { access.read = true; access.id = "designer-one"; access.role = "designer"; });

describe("Designer Cost approval history", () => {
  it("renders one item row with three immutable revisions and stored money", async () => {
    const item = customCostingHistoryFixture();
    const original = revision(item, { id: "decision-original", occurredAt: "2026-11-29T01:05:34Z" });
    const repeated = revision(item, { id: "decision-repeated", occurredAt: "2026-11-29T01:05:35Z", repeatedApproval: true });
    const latest = revision(item, { id: "decision-latest", occurredAt: "2026-11-29T01:05:45Z", note: "Final ceiling review" });
    item.latestDecision = latest; item.revisions = [latest, repeated, original];
    server.use(http.get(endpoint, () => HttpResponse.json(page([item]))));
    renderHistory();
    expect(await screen.findByText("1 Custom item")).toBeVisible();
    expect(screen.getByRole("table")).toBeVisible();
    for (const heading of ["Item", "Project / room", "Latest status", "Latest activity", "Latest approved amount"]) expect(screen.getByRole("columnheader", { name: heading })).toBeVisible();
    expect(screen.getAllByText("POP false ceiling")).toHaveLength(1);
    const { panel } = await openItem();
    expect(within(panel).getByRole("heading", { name: "Latest approved cost" })).toBeVisible();
    expect(within(panel).getByRole("heading", { name: "Revision history" })).toBeVisible();
    expect(panel.querySelectorAll(".cost-approval-history__revision")).toHaveLength(2);
    expect(within(panel).getByText("Repeated approval")).toBeVisible();
    expect(within(panel).getByText("Final ceiling review")).toBeVisible();
    expect(within(panel).getAllByText("₹1,000.00").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /accept|decline|save|approve|request changes|reassign|edit/i })).not.toBeInTheDocument();
    expect((await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });

  it("uses the newest approved revision for the table and panel when latest activity requests changes", async () => {
    const item = customCostingHistoryFixture();
    const approved = revision(item, { id: "approved", occurredAt: "2026-11-28T10:00:00Z", selling: { ...item.latestDecision.selling!, amountPaise: 150000 } });
    const changes = revision(item, { id: "changes", action: "changes_requested", occurredAt: "2026-11-29T11:00:00Z", selling: null, note: "Confirm the revised dimensions" });
    item.latestDecision = changes; item.revisions = [changes, approved];
    server.use(http.get(endpoint, () => HttpResponse.json(page([item])))); renderHistory();
    const row = (await screen.findByRole("button", { name: "View cost history for POP false ceiling" })).closest("tr")!;
    expect(within(row).getByText("Changes requested")).toBeVisible(); expect(within(row).getByText("₹1,500.00")).toBeVisible();
    const { panel } = await openItem();
    expect(within(panel).getByRole("heading", { name: "Latest approved cost" })).toBeVisible();
    expect(within(panel).getByText("₹1,500.00")).toBeVisible();
    expect(within(panel).getAllByText("Confirm the revised dimensions").length).toBeGreaterThanOrEqual(1);
    expect(panel.querySelectorAll(".cost-approval-history__revision")).toHaveLength(1);
  });

  it("does not borrow latest item metadata for an older revision with missing historical context", async () => {
    const item = customCostingHistoryFixture();
    const legacy = revision(item, { id: "legacy", occurredAt: "2026-11-28T10:00:00Z", context: null,
      selling: { ...item.latestDecision.selling!, ratePaise: 123400, amountPaise: 246800 } });
    item.revisions = [item.latestDecision, legacy];
    server.use(http.get(endpoint, () => HttpResponse.json(page([item])))); renderHistory();
    await screen.findByText("POP false ceiling");
    const { panel } = await openItem();
    const legacyArticle = panel.querySelector<HTMLElement>(".cost-approval-history__revision")!;
    await userEvent.setup().click(within(legacyArticle).getByText(/Approved/));
    expect(within(legacyArticle).getAllByText("Not recorded")).toHaveLength(4);
    expect(within(legacyArticle).getByText("Recorded unit amount before GST")).toBeVisible();
    expect(within(legacyArticle).getByText("Recorded line amount before GST")).toBeVisible();
    expect(within(legacyArticle).queryByText("Sub-Vendor")).not.toBeInTheDocument();
    expect(within(legacyArticle).queryByText(/sq-ft/)).not.toBeInTheDocument();
    expect(within(legacyArticle).getByText("₹1,234.00")).toBeVisible();
    expect(within(legacyArticle).getByText("₹2,468.00")).toBeVisible();
  });

  it("keeps same-name items with different stable identities separate", async () => {
    const first = customCostingHistoryFixture(); const second = clone(first);
    second.id = "second-group"; second.lineId = "line-two"; second.latestDecision.id = "decision-two"; second.revisions[0]!.id = "decision-two";
    server.use(http.get(endpoint, () => HttpResponse.json(page([first, second])))); renderHistory();
    expect(await screen.findByText("2 Custom items")).toBeVisible(); expect(screen.getAllByText("POP false ceiling")).toHaveLength(2);
  });

  it("shows recovered labels as current metadata and unavailable fallbacks", async () => {
    const recovered = customCostingHistoryFixture(); recovered.context = { ...recovered.context!, itemName: "Recovered ceiling", roomName: "Recovered kitchen", itemNameProvenance: "recovered_current", roomNameProvenance: "recovered_current" };
    const unavailable = clone(recovered); unavailable.id = "unavailable"; unavailable.context = null;
    server.use(http.get(endpoint, () => HttpResponse.json(page([recovered, unavailable])))); renderHistory();
    expect(await screen.findByText("Recovered ceiling")).toBeVisible(); expect(screen.getByText("Current item name")).toBeVisible();
    expect(screen.getByText(/Recovered kitchen/)).toBeVisible(); expect(screen.getByText(/current room name/)).toBeVisible(); expect(screen.getByText("Item name not recorded")).toBeVisible();
  });

  it("shows changes requested revisions without inventing approved money", async () => {
    const item = customCostingHistoryFixture(); const changes = revision(item, { id: "changes", action: "changes_requested", selling: null, costs: null, note: "Confirm dimensions" });
    item.latestDecision = changes; item.revisions = [changes]; server.use(http.get(endpoint, () => HttpResponse.json(page([item])))); renderHistory();
    expect((await screen.findAllByText("Changes requested"))[0]).toBeVisible();
    expect(screen.getByText("Not approved")).toBeVisible();
    const { panel } = await openItem();
    expect(within(panel).getByText("No approved cost recorded.")).toBeVisible();
    const revisionRow = panel.querySelector<HTMLElement>(".cost-approval-history__revision")!;
    expect(within(revisionRow).getAllByText("Confirm dimensions").length).toBeGreaterThanOrEqual(1);
    await userEvent.setup().click(within(revisionRow).getByText("Changes requested"));
    expect(within(revisionRow).getByText("Base costs not recorded.")).toBeVisible();
  });

  it("labels latest-action filters, pages groups, and resets offset", async () => {
    const requests: URLSearchParams[] = [];
    server.use(http.get(endpoint, ({ request }) => { const query = new URL(request.url).searchParams; requests.push(query); const item = customCostingHistoryFixture(); const offset = Number(query.get("offset")); item.id = `group-${offset}`; item.context = { ...item.context!, itemName: `Item page ${offset}` }; return HttpResponse.json(page([item], offset, 21)); }));
    const user = userEvent.setup(); renderHistory(); await screen.findByText("Item page 0");
    expect(screen.getByLabelText("Show items")).toHaveTextContent("All itemsLatest approvedLatest changes requested");
    await user.click(screen.getByRole("button", { name: "Next items" })); await screen.findByText("Item page 20"); expect(requests.at(-1)?.get("offset")).toBe("20");
    await user.selectOptions(screen.getByLabelText("Show items"), "approved"); await screen.findByText("Item page 0"); expect(requests.at(-1)?.get("offset")).toBe("0"); expect(requests.at(-1)?.get("action")).toBe("approved");
    await user.selectOptions(screen.getByLabelText("Show items"), "changes_requested"); await waitFor(() => expect(requests.at(-1)?.get("action")).toBe("changes_requested"));
  });

  it("opens from the keyboard and restores focus after Escape", async () => {
    server.use(http.get(endpoint, () => HttpResponse.json(page([customCostingHistoryFixture()])))); renderHistory();
    const trigger = await screen.findByRole("button", { name: "View cost history for POP false ceiling" });
    trigger.focus(); await userEvent.setup().keyboard("{Enter}");
    expect(await screen.findByRole("dialog", { name: "POP false ceiling" })).toHaveAccessibleDescription("Harbour House · Kitchen");
    await userEvent.setup().keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "POP false ceiling" })).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it("restores the opening row after the close control and backdrop", async () => {
    server.use(http.get(endpoint, () => HttpResponse.json(page([customCostingHistoryFixture()])))); renderHistory();
    const trigger = await screen.findByRole("button", { name: "View cost history for POP false ceiling" });
    trigger.focus(); fireEvent.click(trigger);
    let panel = await screen.findByRole("dialog", { name: "POP false ceiling" });
    fireEvent.click(within(panel).getByRole("button", { name: "Close pop false ceiling" }));
    await waitFor(() => expect(trigger).toHaveFocus());
    fireEvent.click(trigger); panel = await screen.findByRole("dialog", { name: "POP false ceiling" });
    const backdrop = panel.parentElement?.querySelector<HTMLButtonElement>(".ui-drawer-backdrop");
    expect(backdrop).not.toBeNull(); fireEvent.click(backdrop!);
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("updates an open panel from refreshed history and closes it when the item disappears", async () => {
    let items = [customCostingHistoryFixture()];
    server.use(http.get(endpoint, () => HttpResponse.json(page(items))));
    const { client } = renderHistory();
    const { panel } = await openItem();
    let latestSection = within(panel).getByRole("heading", { name: "Latest approved cost" }).closest<HTMLElement>("section")!;
    expect(within(latestSection).getAllByText("₹1,692.31")).toHaveLength(2);

    const refreshed = clone(items[0]!);
    const newerApproval = revision(refreshed, {
      id: "new-approved-revision",
      occurredAt: "2026-11-29T12:00:00Z",
      selling: { ...refreshed.latestDecision.selling!, amountPaise: 225000 },
      note: "Approved after refresh",
    });
    refreshed.latestDecision = newerApproval;
    refreshed.revisions = [newerApproval, ...refreshed.revisions];
    items = [refreshed];
    await act(async () => { await client.invalidateQueries({ queryKey: customCostingKeys.all }); });
    latestSection = within(panel).getByRole("heading", { name: "Latest approved cost" }).closest<HTMLElement>("section")!;
    expect(await within(latestSection).findByText("₹2,250.00")).toBeVisible();
    expect(within(latestSection).getByText("Approved after refresh")).toBeVisible();

    items = [];
    await act(async () => { await client.invalidateQueries({ queryKey: customCostingKeys.all }); });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "POP false ceiling" })).not.toBeInTheDocument());
  });

  it("shows loading, empty and recoverable error states", async () => {
    let resolve!: () => void; let fail = true; const wait = new Promise<void>(done => { resolve = done; });
    server.use(http.get(endpoint, async () => { await wait; return fail ? HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Try later" } }, { status: 503 }) : HttpResponse.json(page([])); }));
    renderHistory(); expect(screen.getByRole("status")).toHaveTextContent("Loading cost approval history"); resolve();
    expect(await screen.findByRole("alert")).toHaveTextContent("Cost approval history could not be refreshed"); fail = false;
    await userEvent.setup().click(screen.getByRole("button", { name: "Retry cost approval history" })); expect(await screen.findByText("No Custom items in this view.")).toBeVisible();
  });

  it("treats a missing route as recoverable rather than access denial", async () => {
    server.use(http.get(endpoint, () => HttpResponse.json({ error: { code: "NOT_FOUND", message: "Route not found" } }, { status: 404 }))); renderHistory();
    expect(await screen.findByRole("alert")).toHaveTextContent("Cost approval history could not be refreshed"); expect(screen.queryByText("Your current access does not allow Cost approval history.")).not.toBeInTheDocument();
  });

  it("hides cached private history after permission loss", async () => {
    let forbidden = false; server.use(http.get(endpoint, () => forbidden ? HttpResponse.json({ error: { code: "FORBIDDEN", message: "Denied" } }, { status: 403 }) : HttpResponse.json(page([customCostingHistoryFixture()]))));
    const { client } = renderHistory(); await screen.findByText("POP false ceiling"); forbidden = true; await act(async () => { await client.invalidateQueries({ queryKey: customCostingKeys.all }); });
    expect(await screen.findByRole("alert")).toHaveTextContent("Your current access does not allow"); expect(screen.queryByText("POP false ceiling")).not.toBeInTheDocument();
  });

  it("isolates actor caches and resets the filter", async () => {
    let lastAction: string | null = null;
    server.use(http.get(endpoint, ({ request }) => { lastAction = new URL(request.url).searchParams.get("action"); const item = customCostingHistoryFixture(); item.id = access.id; item.context = { ...item.context!, itemName: `${access.id} costing` }; return HttpResponse.json(page([item])); }));
    const { rerender, tree } = renderHistory(); await screen.findByText("designer-one costing"); await userEvent.setup().selectOptions(screen.getByLabelText("Show items"), "approved"); await waitFor(() => expect(lastAction).toBe("approved"));
    access.id = "designer-two"; rerender(tree()); expect(screen.queryByText("designer-one costing")).not.toBeInTheDocument(); await screen.findByText("designer-two costing"); expect(screen.getByLabelText("Show items")).toHaveValue("");
  });

  it.each(["permission", "role"])("does not fetch history without eligible %s", async reason => {
    if (reason === "permission") access.read = false; else access.role = "super_admin";
    const read = vi.fn(); server.use(http.get(endpoint, () => { read(); return HttpResponse.json(page([])); })); renderHistory();
    expect(screen.getByText("Your current access does not allow Cost approval history.")).toBeVisible(); expect(read).not.toHaveBeenCalled();
  });
});
