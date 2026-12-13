import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "../../test/server";
import { authorizationFor } from "../../test/authFixtures";
import { PMWorkflowQueryNotice } from "./PMWorkflowQueryNotice";
import { PMNotifications } from "./PMNotifications";

const identity = vi.hoisted(() => ({ role: "procurement" as "procurement" | "site_manager" }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ status: "authenticated", user: { id: "recipient", role: identity.role }, authorization: authorizationFor(identity.role, ["pm.notifications.read"]) }) }));
const endpoint = "/api/v1/projects/project-one/pm/workflow/queries/query-one";
const data = { query: { id: "query-one", version: 2, title: "Confirm tile delivery", description: "Confirm the remaining cartons", category: "shortage", raisedById: "manager-one", assignedToId: "recipient", priority: "high", mandatory: true, status: "open", evidenceIds: ["evidence-one"], dependencyIds: [], sourceId: null, resolutionRemarks: null, createdAt: "2026-12-12T08:00:00Z", resolvedAt: null }, assignedToName: "Procurement member", raisedByName: "Project manager", history: [{ id: "event-one", action: "create_query", actorName: "Project manager", at: "2026-12-12T08:00:00Z", reason: "Confirm cartons" }] };
const notice = { id: "notice-one", projectId: "project-one", entityId: "query-one", family: "stage_workflow", action: "create_query", title: "Confirm tile delivery", at: "2026-12-12T08:00:00Z", read: false };
function mount(children: React.ReactNode) { const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }); return { ...render(<QueryClientProvider client={client}><MemoryRouter>{children}</MemoryRouter></QueryClientProvider>), client }; }
beforeEach(() => { identity.role = "procurement"; server.use(http.get(endpoint, () => HttpResponse.json({ data }))); });
describe("Workflow query recipient notice", () => {
  it("opens the exact notified query without exposing manager mutation controls", async () => {
    const receipts: string[] = [];
    server.use(http.get("/api/v1/project-manager/notifications", () => HttpResponse.json({ data: { items: [notice], total: 1, unreadTotal: 1 } })), http.post("/api/v1/project-manager/notifications/:noticeId/read", ({ params }) => { receipts.push(String(params.noticeId)); return HttpResponse.json({ data: { read: true } }); }));
    const user = userEvent.setup(); mount(<PMNotifications />);
    await user.click(await screen.findByRole("button", { name: "Project updates, 1 unread" }));
    await user.click(screen.getByRole("button", { name: "Confirm tile delivery" }));
    const dialog = await screen.findByRole("dialog", { name: "Execution query" });
    expect(await within(dialog).findByText("Confirm the remaining cartons")).toBeVisible();
    expect(within(dialog).getByText("Procurement member")).toBeVisible();
    expect(within(dialog).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Save|Resolve|Approve/ })).not.toBeInTheDocument();
    await waitFor(() => expect(receipts).toEqual(["notice-one"]));
  });
  it("retains a manager deep link to the exact execution query", async () => {
    identity.role = "site_manager";
    server.use(http.get("/api/v1/project-manager/notifications", () => HttpResponse.json({ data: { items: [notice], total: 1, unreadTotal: 1 } })));
    mount(<PMNotifications />); await userEvent.click(await screen.findByRole("button", { name: "Project updates, 1 unread" }));
    expect(screen.getByRole("link", { name: "Open execution query" })).toHaveAttribute("href", "/projects/project-one/execution?stage=execution&query=query-one");
  });
  it("uses the query-specific attachment endpoint and reports revoked evidence access", async () => {
    const reads: string[] = [];
    server.use(http.get(`${endpoint}/evidence/:evidenceId`, ({ request }) => { reads.push(new URL(request.url).pathname); return HttpResponse.json({ error: { code: "PM_NOT_FOUND", message: "Evidence no longer available" } }, { status: 404 }); }));
    mount(<PMWorkflowQueryNotice projectId="project-one" queryId="query-one" onClose={() => undefined} />);
    await userEvent.click(await screen.findByRole("button", { name: "Attachment 1" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Evidence no longer available");
    expect(reads).toEqual(["/api/v1/projects/project-one/pm/workflow/queries/query-one/evidence/evidence-one"]);
  });
  it("hides cached details when recipient access is revoked", async () => {
    const { client } = mount(<PMWorkflowQueryNotice projectId="project-one" queryId="query-one" onClose={() => undefined} />);
    await screen.findByText("Confirm the remaining cartons");
    server.use(http.get(endpoint, () => HttpResponse.json({ error: { code: "PM_NOT_FOUND", message: "No current assignment" } }, { status: 404 })));
    await act(async () => { await client.invalidateQueries({ queryKey: ["project-manager"] }); });
    expect(await screen.findByRole("alert")).toHaveTextContent("no longer available");
    expect(screen.queryByText("Confirm the remaining cartons")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Attachment 1" })).not.toBeInTheDocument();
  });
});
