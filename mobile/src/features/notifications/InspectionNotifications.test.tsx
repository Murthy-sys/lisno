import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react-native";
import type { AuthenticatedSession } from "../../contracts/session";
import { useConfiguredRuntime } from "../../runtime/RuntimeProvider";
import { InspectionNotifications } from "./InspectionNotifications";
jest.mock("../../runtime/RuntimeProvider", () => ({ useConfiguredRuntime: jest.fn() }));
const item = { id: "notice-a", projectId: "project-a", projectName: "Synthetic project", kind: "inspection_overdue", title: "Inspection overdue", message: "Royal Emulsion · Kitchen", status: "active", createdAt: "2026-12-09T00:00:00Z", readAt: null, deepLink: "/projects/project-a/inspections?inspectionScope=scope-a&inspectionTask=task-a&inspectionSchedule=schedule-a" };
function setup() {
  const session = { user: { id: "designer-a", role: "designer" } } as AuthenticatedSession;
  const get = jest.fn(async (path: string) => path.includes("/inspections?") ? { scope: { id: "scope-a", itemName: "Royal Emulsion", roomName: "Kitchen" }, schedule: { state: "overdue", nextTask: { dueDate: "2026-12-08" } } } : { items: [item], unreadCount: 1, offset: 0, limit: 20, total: 1 });
  const post = jest.fn(async () => ({}));
  jest.mocked(useConfiguredRuntime).mockReturnValue({ environment: { environment: { id: "test" } }, runtime: { api: { authenticated: { get, post } } } } as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return { get, post, show: () => render(<QueryClientProvider client={client}><InspectionNotifications session={session} /></QueryClientProvider>) };
}
it("reads the alert and opens only the scoped inspector context", async () => {
  const t = setup(); await t.show();
  await fireEvent.press(await screen.findByRole("button", { name: "Open Inspection overdue" }));
  await screen.findByText("Next inspection: 2026-12-08");
  expect(t.post).toHaveBeenCalledWith("/procurement-lifecycle/notifications/notice-a/read", {});
  expect(t.get).toHaveBeenCalledWith("/inspector/projects/project-a/procurement-lifecycle/inspections?scopeId=scope-a", expect.anything());
  expect(screen.getByText(/Reading this notification does not complete/)).toBeTruthy();
});
it("does not navigate after a failed acknowledgment", async () => {
  const t = setup(); t.post.mockRejectedValue(new Error("Forbidden")); await t.show();
  await fireEvent.press(await screen.findByRole("button", { name: "Open Inspection overdue" }));
  await screen.findByText("This notification could not be opened. Refresh to check current access.");
  expect(t.get.mock.calls.some(([path]) => path.includes("/inspections?"))).toBe(false);
});
