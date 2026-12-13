import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { server } from "../../test/server";
import { authorizationFor } from "../../test/authFixtures";
import { WorkingCalendarPanel } from "./WorkingCalendarPanel";

vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ status: "authenticated", user: { id: "admin-one", role: "super_admin" }, authorization: authorizationFor("super_admin", ["workflow_timelines.read", "workflow_timelines.update"]) }) }));
const stored = { version: 4, timezone: "Asia/Kolkata", excludedWeekdays: [0, 6], holidays: [], updatedAt: null, updatedById: null };
function mount() { const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }); return render(<QueryClientProvider client={client}><WorkingCalendarPanel /></QueryClientProvider>); }
describe("Working calendar configuration", () => {
  it("saves only the independent calendar revision and preserves input until success", async () => {
    const bodies: unknown[] = [];
    server.use(http.get("/api/v1/admin/working-calendar", () => HttpResponse.json({ data: stored })), http.put("/api/v1/admin/working-calendar", async ({ request }) => { bodies.push(await request.json()); return HttpResponse.json({ data: { ...stored, version: 5, holidays: ["2026-12-25"] } }); }));
    const user = userEvent.setup(); mount();
    await user.type(await screen.findByRole("textbox", { name: "Holidays" }), "2026-12-25");
    await user.type(screen.getByRole("textbox", { name: "Reason for calendar change" }), "Annual holiday schedule");
    await user.click(screen.getByRole("button", { name: "Save working calendar" }));
    await waitFor(() => expect(bodies).toEqual([{ expectedVersion: 4, timezone: "Asia/Kolkata", excludedWeekdays: [0, 6], holidays: ["2026-12-25"], reason: "Annual holiday schedule" }]));
    expect(await screen.findByRole("status")).toHaveTextContent("Existing plans retain their saved calendar");
  });
  it("rejects duplicate holidays without a write", async () => {
    const write = vi.fn(); server.use(http.get("/api/v1/admin/working-calendar", () => HttpResponse.json({ data: stored })), http.put("/api/v1/admin/working-calendar", () => { write(); return HttpResponse.json({ data: stored }); }));
    const user = userEvent.setup(); mount();
    await user.type(await screen.findByRole("textbox", { name: "Holidays" }), "2026-12-25\n2026-12-25");
    await user.type(screen.getByRole("textbox", { name: "Reason for calendar change" }), "Holiday schedule");
    await user.click(screen.getByRole("button", { name: "Save working calendar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("only once"); expect(write).not.toHaveBeenCalled();
  });
  it("retains a conflicting draft and requires discard before another save", async () => {
    let version = 4;
    server.use(http.get("/api/v1/admin/working-calendar", () => HttpResponse.json({ data: { ...stored, version } })), http.put("/api/v1/admin/working-calendar", () => { version = 5; return HttpResponse.json({ error: { code: "CONFLICT", message: "Calendar changed" } }, { status: 409 }); }));
    const user = userEvent.setup(); mount();
    await user.type(await screen.findByRole("textbox", { name: "Holidays" }), "2026-12-25");
    await user.type(screen.getByRole("textbox", { name: "Reason for calendar change" }), "Annual schedule");
    await user.click(screen.getByRole("button", { name: "Save working calendar" }));
    await screen.findByText(/Another administrator changed/);
    expect(screen.getByRole("textbox", { name: "Holidays" })).toHaveValue("2026-12-25");
    expect(screen.getByRole("button", { name: "Save working calendar" })).toBeDisabled();
  });
});
