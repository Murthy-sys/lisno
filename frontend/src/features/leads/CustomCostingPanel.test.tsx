import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { delay, http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { authorizationFor } from "../../test/authFixtures";
import { FeedbackProvider } from "../../components/feedback/FeedbackProvider";
import { server } from "../../test/server";
import { CustomCostingDialog, CustomCostingPanel } from "./CustomCostingPanel";
import { useCustomCostingWorkspace } from "./customCostingApi";
import { customCostingFixture, customCostingRequestFixture, customCostingSuggestionsFixture } from "./customCosting.test-support";

const access = vi.hoisted(() => ({ read: true, manage: true }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "sales-one", role: "estimator_sales" }, authorization: authorizationFor("estimator_sales", [
  ...(access.read ? ["estimation.custom_costing.read" as const] : []), ...(access.manage ? ["estimation.custom_costing.manage" as const] : [])
]) }) }));
beforeEach(() => { access.read = true; access.manage = true; });
const endpoint = "/api/v1/estimates/estimate-one/custom-costing";
const requesterWorkspace = () => {
  const data = { ...customCostingFixture(), assignment: null, canReadCosts: false };
  data.lines[0] = { ...data.lines[0]!, canSave: false, canApprove: false, canRequestChanges: false, state: "awaiting_assignment" };
  return data;
};
function renderPanel(hasUnsavedChanges = false, estimateId: string | undefined = "estimate-one") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const content = (unsaved: boolean) => <QueryClientProvider client={client}><MemoryRouter><FeedbackProvider>
    <CustomCostingPanel estimateId={estimateId} hasUnsavedChanges={unsaved} />
  </FeedbackProvider></MemoryRouter></QueryClientProvider>;
  const view = render(content(hasUnsavedChanges));
  return { ...view, client, rerenderPanel: (unsaved = hasUnsavedChanges) => view.rerender(content(unsaved)) };
}

describe("CustomCostingPanel", () => {
  it("automatically shows the shared assignment picker and sends then cancels versioned costing requests", async () => {
    const data = requesterWorkspace();
    const page = customCostingSuggestionsFixture();
    let body: unknown; let cancellation: unknown;
    const pending = { ...customCostingRequestFixture(), version: 3, canCancel: true };
    server.use(http.get(endpoint, () => HttpResponse.json({ data })), http.get(`${endpoint}/designer-suggestions`, () => HttpResponse.json({ data: page })),
      http.post(`${endpoint}/requests`, async ({ request }) => {
        body = await request.json(); data.requests = [pending]; page.pendingRequests = [pending]; return HttpResponse.json({ data: pending });
      }), http.post(`${endpoint}/requests/request-one/cancel`, async ({ request }) => {
        cancellation = await request.json(); page.pendingRequests = []; data.requests = [{ ...pending, status: "cancelled", canCancel: false }];
        return HttpResponse.json({ data: data.requests[0] });
      }));
    const user = userEvent.setup(); const view = renderPanel(); const invalidate = vi.spyOn(view.client, "invalidateQueries");
    const send = await screen.findByRole("button", { name: "Send assignment request to Mira" });
    const list = screen.getByRole("list", { name: "Designer suggestions" });
    expect(within(list).getByRole("heading", { name: "Mira" })).toBeVisible();
    expect(within(list).getByText("Projects handling")).toBeVisible();
    expect(within(list).getByText("2")).toBeVisible();
    expect(within(list).getByText("Preferred language")).toBeVisible();
    expect(within(list).getByText("English, Hindi")).toBeVisible();
    expect(within(list).getByText("Pune")).toBeVisible();
    expect(within(list).getByText("Preferred language matches project · Same area/location")).toBeVisible();
    expect(screen.getByText("1 active Designers")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Request Designer costing" })).not.toBeInTheDocument();
    await waitFor(() => expect(send).toBeEnabled()); send.focus(); await user.keyboard("{Enter}");
    await waitFor(() => expect(body).toEqual({ designerId: "designer-one", expectedSourceRevision: "a".repeat(64), expectedAssignmentVersion: 2, idempotencyKey: expect.any(String) }));
    expect(await within(list).findByText("Request sent")).toBeVisible();
    expect(within(list).queryByRole("button", { name: "Send assignment request to Mira" })).not.toBeInTheDocument();
    const cancel = within(list).getByRole("button", { name: "Cancel assignment request to Mira" });
    await waitFor(() => expect(cancel).toBeEnabled()); await user.click(cancel);
    await waitFor(() => expect(cancellation).toEqual({ expectedVersion: 3, idempotencyKey: expect.any(String) }));
    expect(await within(list).findByRole("button", { name: "Send assignment request to Mira" })).toBeEnabled();
    for (const key of [["estimate-custom-costing"], ["leads"], ["quotation"], ["estimates"], ["admin-projects"]]) expect(invalidate).toHaveBeenCalledWith({ queryKey: key });
    expect(screen.queryByLabelText(/Base cost for/)).not.toBeInTheDocument();
  });

  it.each([false, true])("requires saving scope without loading candidates when already assigned is %s", async assigned => {
    const suggestions = vi.fn(); server.use(http.get(endpoint, () => HttpResponse.json({ data: assigned ? customCostingFixture() : requesterWorkspace() })), http.get(`${endpoint}/designer-suggestions`, suggestions));
    renderPanel(true);
    if (assigned) expect(await screen.findByRole("button", { name: "Request another costing Designer" })).toBeDisabled();
    else expect(await screen.findByRole("textbox", { name: "Search Designers by name" })).toBeDisabled();
    expect(screen.getByText("Save your item changes before requesting or updating costing.")).toBeVisible();
    expect(screen.queryByText("Loading active Designers…")).not.toBeInTheDocument(); expect(suggestions).not.toHaveBeenCalled();
  });

  it("keeps loaded candidates non-mutable until newer item changes are saved", async () => {
    const read = vi.fn(() => HttpResponse.json({ data: customCostingSuggestionsFixture() }));
    server.use(http.get(endpoint, () => HttpResponse.json({ data: requesterWorkspace() })), http.get(`${endpoint}/designer-suggestions`, read));
    const view = renderPanel(); const send = await screen.findByRole("button", { name: "Send assignment request to Mira" });
    await waitFor(() => expect(send).toBeEnabled()); const reads = read.mock.calls.length;
    view.rerenderPanel(true); expect(send).toBeDisabled(); expect(read).toHaveBeenCalledTimes(reads);
    view.rerenderPanel(false); await waitFor(() => expect(send).toBeEnabled());
  });

  it("retains the exact uncertain request and prevents another assignment action", async () => {
    let calls = 0; const bodies: unknown[] = [];
    server.use(http.get(endpoint, () => HttpResponse.json({ data: requesterWorkspace() })), http.get(`${endpoint}/designer-suggestions`, () => HttpResponse.json({ data: customCostingSuggestionsFixture() })),
      http.post(`${endpoint}/requests`, async ({ request }) => { bodies.push(await request.json()); calls += 1; return calls === 1 ? HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Response unavailable" } }, { status: 503 }) : HttpResponse.json({ data: { ...customCostingRequestFixture(), canCancel: true } }); }));
    const user = userEvent.setup(); renderPanel();
    const send = await screen.findByRole("button", { name: "Send assignment request to Mira" }); await waitFor(() => expect(send).toBeEnabled()); await user.click(send);
    const retry = await screen.findByRole("button", { name: "Retry same request" }); expect(send).toBeDisabled();
    expect(screen.getByRole("button", { name: "Search" })).toBeDisabled(); await user.click(retry);
    await waitFor(() => expect(bodies).toHaveLength(2)); expect(bodies[1]).toEqual(bodies[0]);
  });

  it("keeps an uncertain assignment dialog open and retries the original command before restoring focus", async () => {
    const bodies: unknown[] = [];
    server.use(http.get(endpoint, () => HttpResponse.json({ data: requesterWorkspace() })), http.get(`${endpoint}/designer-suggestions`, () => HttpResponse.json({ data: customCostingSuggestionsFixture() })),
      http.post(`${endpoint}/requests`, async ({ request }) => {
        bodies.push(await request.json()); return bodies.length === 1 ? HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Response unavailable" } }, { status: 503 })
          : HttpResponse.json({ data: { ...customCostingRequestFixture(), canCancel: true } });
      }));
    function Harness() {
      const workspaceQuery = useCustomCostingWorkspace("estimate-one"); const [open, setOpen] = useState(false); const trigger = useRef<HTMLButtonElement>(null);
      return <><button ref={trigger} onClick={() => setOpen(true)}>Assign Designer for Custom cabinet</button>
        {open ? <CustomCostingDialog lineName="Custom cabinet" roomName="Kitchen" estimateId="estimate-one" workspaceQuery={workspaceQuery}
          hasUnsavedChanges={false} onClose={() => setOpen(false)} returnFocusRef={trigger} /> : null}</>;
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(<QueryClientProvider client={client}><MemoryRouter><FeedbackProvider><Harness /></FeedbackProvider></MemoryRouter></QueryClientProvider>);
    const user = userEvent.setup(); const trigger = screen.getByRole("button", { name: "Assign Designer for Custom cabinet" }); await user.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Assign Designer" });
    expect(within(dialog).queryByRole("heading", { name: "Custom item costing" })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("list", { name: "Custom item costing status" })).not.toBeInTheDocument();
    const send = await within(dialog).findByRole("button", { name: "Send assignment request to Mira" }); await user.click(send);
    const retry = await within(dialog).findByRole("button", { name: "Retry same request" }); await user.keyboard("{Escape}");
    expect(dialog).toBeVisible(); expect(dialog).toHaveAttribute("aria-busy", "true");
    await user.click(retry); await waitFor(() => expect(bodies).toHaveLength(2)); expect(bodies[1]).toEqual(bodies[0]);
    await waitFor(() => expect(dialog).not.toHaveAttribute("aria-busy", "true")); await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Assign Designer" })).not.toBeInTheDocument()); expect(trigger).toHaveFocus();
  });

  it("searches and pages active Designers with the same workload and matching fields", async () => {
    const queries: URLSearchParams[] = [];
    server.use(http.get(endpoint, () => HttpResponse.json({ data: requesterWorkspace() })), http.get(`${endpoint}/designer-suggestions`, ({ request }) => {
      const query = new URL(request.url).searchParams; queries.push(query); const offset = Number(query.get("offset"));
      const page = customCostingSuggestionsFixture();
      return HttpResponse.json({ data: { ...page, items: query.get("search") ? [] : [{ ...page.items[0], name: offset ? "Second Designer" : "First Designer" }],
        pagination: { limit: 20, offset, total: 21, hasMore: offset === 0 } } });
    }));
    const user = userEvent.setup(); renderPanel(); await screen.findByRole("heading", { name: "First Designer" });
    expect(screen.getByText("21 active Designers")).toBeVisible(); expect(screen.getByRole("button", { name: "Previous Designers" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next Designers" })); await screen.findByRole("heading", { name: "Second Designer" });
    await user.type(screen.getByRole("textbox", { name: "Search Designers by name" }), "No match"); await user.click(screen.getByRole("button", { name: "Search" }));
    expect(await screen.findByText("No active Designers match this search.")).toBeVisible();
    expect(queries.some(query => query.get("offset") === "20" && query.get("limit") === "20")).toBe(true);
    expect(queries.some(query => query.get("search") === "No match" && query.get("offset") === "0")).toBe(true);
  });

  it("shows loading, recoverable error and empty candidate states", async () => {
    let calls = 0;
    server.use(http.get(endpoint, () => HttpResponse.json({ data: requesterWorkspace() })), http.get(`${endpoint}/designer-suggestions`, async () => {
      await delay(25); return ++calls === 1 ? HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Unavailable" } }, { status: 503 })
        : HttpResponse.json({ data: { ...customCostingSuggestionsFixture(), items: [], pagination: { limit: 20, offset: 0, total: 0, hasMore: false } } });
    }));
    const user = userEvent.setup(); renderPanel(); expect(await screen.findByText("Loading active Designers…")).toBeVisible();
    await user.click(await screen.findByRole("button", { name: "Retry Designers" })); expect(await screen.findByText("No active Designers match this search.")).toBeVisible();
    expect(screen.getByText("0 active Designers")).toBeVisible();
  });

  it.each(["read", "manage"] as const)("does not load candidates without %s permission and removes them after permission loss", async permission => {
    const read = vi.fn(() => HttpResponse.json({ data: customCostingSuggestionsFixture() }));
    server.use(http.get(endpoint, () => HttpResponse.json({ data: requesterWorkspace() })), http.get(`${endpoint}/designer-suggestions`, read));
    const view = renderPanel(); await screen.findByRole("button", { name: "Send assignment request to Mira" }); const calls = read.mock.calls.length;
    access[permission] = false; view.rerenderPanel();
    expect(screen.queryByRole("list", { name: "Designer suggestions" })).not.toBeInTheDocument();
    expect(screen.queryByText("Mira", { exact: true })).not.toBeInTheDocument(); expect(read).toHaveBeenCalledTimes(calls);
    view.unmount(); renderPanel();
    if (permission === "read") expect(screen.getByText("Your current access does not allow custom costing review.")).toBeVisible();
    else expect(await screen.findByText("You do not have permission to request a costing Designer.")).toBeVisible();
    expect(read).toHaveBeenCalledTimes(calls);
  });

  it("hides cached candidate identities after access denial", async () => {
    let denied = false;
    server.use(http.get(endpoint, () => HttpResponse.json({ data: requesterWorkspace() })), http.get(`${endpoint}/designer-suggestions`, () => denied
      ? HttpResponse.json({ error: { code: "FORBIDDEN", message: "Access revoked" } }, { status: 403 }) : HttpResponse.json({ data: customCostingSuggestionsFixture() })));
    const view = renderPanel(); await screen.findByRole("button", { name: "Send assignment request to Mira" }); denied = true;
    await act(async () => { await view.client.invalidateQueries({ queryKey: ["estimate-custom-costing", "suggestions"] }); });
    expect(await screen.findByText("Your current access does not allow requesting a Designer.")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Mira" })).not.toBeInTheDocument();
  });

  it("refreshes a rejected stale source before allowing another request", async () => {
    const workspace = requesterWorkspace(); const page = customCostingSuggestionsFixture(); const bodies: unknown[] = [];
    server.use(http.get(endpoint, () => HttpResponse.json({ data: workspace })), http.get(`${endpoint}/designer-suggestions`, () => HttpResponse.json({ data: page })),
      http.post(`${endpoint}/requests`, async ({ request }) => {
        bodies.push(await request.json()); workspace.sourceRevision = page.sourceRevision = "c".repeat(64); workspace.assignmentVersion = page.assignmentVersion = 4;
        return bodies.length === 1 ? HttpResponse.json({ error: { code: "STALE", message: "Costing scope changed." } }, { status: 409 })
          : HttpResponse.json({ data: { ...customCostingRequestFixture(), canCancel: true } });
      }));
    const user = userEvent.setup(); renderPanel(); const send = await screen.findByRole("button", { name: "Send assignment request to Mira" });
    await user.click(send); await screen.findByText("Costing scope changed."); expect(send).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Refresh costing requests" })); await waitFor(() => expect(send).toBeEnabled()); await user.click(send);
    await waitFor(() => expect(bodies).toHaveLength(2)); expect(bodies[1]).toEqual({ designerId: "designer-one", expectedSourceRevision: "c".repeat(64), expectedAssignmentVersion: 4, idempotencyKey: expect.any(String) });
    expect((bodies[1] as { idempotencyKey: string }).idempotencyKey).not.toBe((bodies[0] as { idempotencyKey: string }).idempotencyKey);
  });

  it("keeps mismatched candidate source versions disabled until refreshed", async () => {
    const page = { ...customCostingSuggestionsFixture(), sourceRevision: "d".repeat(64) };
    server.use(http.get(endpoint, () => HttpResponse.json({ data: requesterWorkspace() })), http.get(`${endpoint}/designer-suggestions`, () => HttpResponse.json({ data: page })));
    const user = userEvent.setup(); renderPanel(); const send = await screen.findByRole("button", { name: "Send assignment request to Mira" });
    expect(send).toBeDisabled(); page.sourceRevision = "a".repeat(64); await user.click(screen.getByRole("button", { name: "Refresh Designers" }));
    await waitFor(() => expect(send).toBeEnabled());
  });

  it("shows an accepted costing Designer from the refreshed picker and preserves keyboard focus", async () => {
    const page = customCostingSuggestionsFixture();
    server.use(http.get(endpoint, () => HttpResponse.json({ data: requesterWorkspace() })), http.get(`${endpoint}/designer-suggestions`, () => HttpResponse.json({ data: page })));
    const view = renderPanel(); const search = await screen.findByRole("textbox", { name: "Search Designers by name" });
    await screen.findByRole("button", { name: "Send assignment request to Mira" }); search.focus();
    page.currentDesigner = { id: "designer-elsewhere", name: "Accepted Designer" }; page.assignmentVersion = 3;
    await act(async () => { await view.client.invalidateQueries({ queryKey: ["estimate-custom-costing", "suggestions"] }); });
    expect(await screen.findByText("Accepted Designer")).toBeVisible();
    expect(screen.getByText("Accepted Designer").closest("p")).toHaveFocus();
    expect(screen.queryByRole("list", { name: "Designer suggestions" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Request another costing Designer" })).toBeEnabled();
  });

  it("retains explicit server eligibility and cancellation restrictions", async () => {
    const page = customCostingSuggestionsFixture(); page.pendingRequests = [{ ...customCostingRequestFixture(), canCancel: false }];
    page.items.push({ ...page.items[0]!, id: "designer-two", name: "Unavailable Designer", eligible: false, blockedReason: "Designer is unavailable for requests." });
    server.use(http.get(endpoint, () => HttpResponse.json({ data: requesterWorkspace() })), http.get(`${endpoint}/designer-suggestions`, () => HttpResponse.json({ data: page })));
    renderPanel(); expect(await screen.findByText("Request sent")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Cancel assignment request to Mira" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send assignment request to Unavailable Designer" })).toBeDisabled();
    expect(screen.getByText("Designer is unavailable for requests.")).toBeVisible();
  });

  it("does not load suggestions before a draft exists or when the server disallows requests", async () => {
    const read = vi.fn(); server.use(http.get(endpoint, () => HttpResponse.json({ data: { ...requesterWorkspace(), canRequestDesigner: false } })), http.get(`${endpoint}/designer-suggestions`, read));
    const draft = renderPanel(false, ""); expect(screen.getByText("Save the selected Custom items before requesting Designer costing.")).toBeVisible(); draft.unmount();
    renderPanel(); await screen.findByText("Custom cabinet · Kitchen"); expect(screen.queryByRole("textbox", { name: "Search Designers by name" })).not.toBeInTheDocument(); expect(read).not.toHaveBeenCalled();
  });
});
