import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { renderWithQuery } from "../../test/render";
import { PMNotifications } from "./PMNotifications";
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "vendor-user", role: "vendor" }, authorization: { role: "vendor", permissions: ["pm.notifications.read"] } }) }));
vi.mock("./projectManagerApi", async (importOriginal) => ({ ...await importOriginal<typeof import("./projectManagerApi")>(), pmKeys: { all: ["project-manager"] }, usePMQuery: () => ({ data: { items: [{ id: "notice-one", projectId: "project one", entityId: "work-one", family: "key_collection", action: "updated", title: "Your project update", at: "2026-12-10T00:00:00Z", read: false }], total: 1, unreadTotal: 1 }, isPending: false, isError: false }) }));
it("routes vendor project notices to scoped details even for shared notification families", async () => {
  renderWithQuery(<MemoryRouter><PMNotifications /></MemoryRouter>);
  await userEvent.setup().click(screen.getByRole("button", { name: "Project updates, 1 unread" }));
  expect(await screen.findByRole("link", { name: "Your project update" })).toHaveAttribute("href", "/vendor/projects/project%20one");
});
