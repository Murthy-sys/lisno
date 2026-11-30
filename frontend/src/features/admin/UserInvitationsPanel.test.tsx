import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import type { UserInvitationItem, UserInvitationPage } from "../../api/types";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { UserInvitationsPanel } from "./UserInvitationsPanel";

const allPermissions = [
  "identity.user_invitations.read",
  "identity.user_invitations.create",
  "identity.user_invitations.resend",
  "identity.user_invitations.revoke"
] as const;

const baseInvitation: UserInvitationItem = {
  id: "invitation-pending",
  name: "Asha Rao",
  email: "asha@example.com",
  role: "designer",
  mobile: "+91 98765 43210",
  status: "pending",
  currentLinkAvailable: true,
  availableActions: ["resend", "revoke"],
  invitedBy: {
    id: "user-super-admin",
    name: "Sana Super Admin",
    email: "sana@lisno.example",
    role: "super_admin"
  },
  issuedAt: "2026-08-23T10:00:00.000Z",
  expiresAt: "2026-08-24T10:00:00.000Z",
  deliveryStatus: "sent",
  deliveryAttemptedAt: "2026-08-23T10:00:01.000Z",
  sentAt: "2026-08-23T10:00:01.000Z",
  version: 2,
  createdAt: "2026-08-23T10:00:00.000Z",
  updatedAt: "2026-08-23T10:00:01.000Z"
};

function invitation(
  id: string,
  overrides: Partial<UserInvitationItem> = {}
): UserInvitationItem {
  return { ...baseInvitation, id, ...overrides };
}

function invitationPage(items: UserInvitationItem[]): UserInvitationPage {
  return {
    items,
    pagination: { limit: 20, offset: 0, total: items.length, hasMore: false },
    invitableRoles: ["site_manager", "finance_head", "designer"]
  };
}

describe("UserInvitationsPanel", () => {
  it.each([[1, 0, false], [2, 1, true], [2, 0, false]] as const)(
    "uses the workspace seat count for invitations (%i active, %i reserved)",
    async (active, reserved, full) => {
      server.use(http.get("/api/v1/admin/user-invitations", () => HttpResponse.json({ data: {
        ...invitationPage([]), invitableRoles: ["designer", "super_admin"], superAdminSeats: { active, reserved, limit: 3 }
      } })));
      renderWithQuery(<UserInvitationsPanel actorRole="super_admin" permissions={allPermissions} />);
      expect(await screen.findByText(new RegExp(`Super Admin seats: ${active} active, ${reserved} reserved`))).toBeVisible();
      await userEvent.click(screen.getByRole("button", {name: "Invite user"}));
      const option = within(screen.getByRole("dialog")).getByRole("option", {name: /Super Admin/i});
      if (full) expect(option).toBeDisabled();
      else expect(option).toBeEnabled();
    }
  );

  it("requires Super Admin plus read permission and issues exactly one initial GET", async () => {
    let requestCount = 0;
    server.use(
      http.get("/api/v1/admin/user-invitations", ({ request }) => {
        requestCount += 1;
        const url = new URL(request.url);
        expect(`${url.pathname}${url.search}`).toBe(
          "/api/v1/admin/user-invitations?limit=20&offset=0"
        );
        return HttpResponse.json({ data: invitationPage([baseInvitation]) });
      })
    );

    const { unmount } = renderWithQuery(
      <UserInvitationsPanel
        actorRole="admin"
        permissions={allPermissions}
      />
    );
    expect(screen.queryByText("User invitations")).not.toBeInTheDocument();
    expect(requestCount).toBe(0);
    unmount();

    renderWithQuery(
      <UserInvitationsPanel
        actorRole="super_admin"
        permissions={["identity.user_invitations.read"]}
      />
    );
    expect(
      await screen.findByRole("heading", { name: "User invitations" })
    ).toBeVisible();
    expect(requestCount).toBe(1);
    expect(screen.queryByRole("button", { name: "Invite user" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Resend Asha Rao" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Revoke Asha Rao" })).not.toBeInTheDocument();
  });

  it("defaults to all actionable invitations without a status query", async () => {
    const actionableItems = [
      baseInvitation,
      invitation("invitation-delivery-failed", {
        name: "Delivery Failed Invite",
        email: "delivery-failed@example.com",
        status: "delivery_failed",
        deliveryStatus: "failed",
        sentAt: null
      }),
      invitation("invitation-expired", {
        name: "Expired Invite",
        email: "expired@example.com",
        status: "expired",
        currentLinkAvailable: false,
        expiresAt: "2026-08-23T09:00:00.000Z"
      })
    ];
    const paths: string[] = [];
    server.use(
      http.get("/api/v1/admin/user-invitations", ({ request }) => {
        const url = new URL(request.url);
        const status = url.searchParams.get("status");
        paths.push(`${url.pathname}${url.search}`);
        return HttpResponse.json({
          data: invitationPage(
            status
              ? actionableItems.filter((item) => item.status === status)
              : actionableItems
          )
        });
      })
    );

    renderWithQuery(
      <UserInvitationsPanel
        actorRole="super_admin"
        permissions={allPermissions}
      />
    );

    expect(
      await screen.findByRole("heading", { name: "User invitations" })
    ).toBeVisible();
    expect(
      within(
        screen.getByRole("tablist", { name: "Filter invitations by status" })
      ).getByRole("tab", { name: "All actionable" })
    ).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByRole("row", { name: /Asha Rao/ })).toBeVisible();
    expect(
      await screen.findByRole("row", { name: /Delivery Failed Invite/ })
    ).toBeVisible();
    expect(
      await screen.findByRole("row", { name: /Expired Invite/ })
    ).toBeVisible();
    expect(paths).toEqual([
      "/api/v1/admin/user-invitations?limit=20&offset=0"
    ]);
  });

  it("uses server role order, exact status filters, safe delivery text, and both action gates", async () => {
    const items = [
      baseInvitation,
      invitation("invitation-invalidated", {
        name: "Invalidated Invite",
        email: "invalidated@example.com",
        currentLinkAvailable: false,
        deliveryStatus: "queued",
        deliveryAttemptedAt: null,
        sentAt: null
      }),
      invitation("invitation-claimed", {
        name: "Claimed Invite",
        email: "claimed@example.com",
        currentLinkAvailable: false,
        availableActions: ["revoke"],
        deliveryStatus: "failed",
        sentAt: null
      }),
      invitation("invitation-failed", {
        name: "Failed Invite",
        status: "delivery_failed",
        availableActions: []
      }),
      invitation("invitation-expired", {
        name: "Expired Invite",
        status: "expired",
        availableActions: []
      }),
      invitation("invitation-revoked", {
        name: "Revoked Invite",
        status: "revoked",
        availableActions: []
      }),
      invitation("invitation-superseded", {
        name: "Superseded Invite",
        status: "superseded",
        availableActions: []
      }),
      invitation("invitation-accepted", {
        name: "Accepted Invite",
        status: "accepted",
        availableActions: []
      })
    ];
    const paths: string[] = [];
    server.use(
      http.get("/api/v1/admin/user-invitations", ({ request }) => {
        const url = new URL(request.url);
        paths.push(`${url.pathname}${url.search}`);
        const status = url.searchParams.get("status");
        return HttpResponse.json({
          data: invitationPage(
            status
              ? items.filter((item) => item.status === status)
              : items.filter((item) =>
                  ["pending", "delivery_failed", "expired"].includes(item.status)
                )
          )
        });
      })
    );

    const user = userEvent.setup();
    const { container } = renderWithQuery(
      <UserInvitationsPanel
        actorRole="super_admin"
        permissions={allPermissions}
      />
    );
    await screen.findByRole("heading", { name: "User invitations" });
    await screen.findByRole("button", { name: "Resend Asha Rao" });

    expect(
      within(screen.getByRole("combobox", { name: "Filter invitations by role" }))
        .getAllByRole("option")
        .map((option) => option.textContent)
    ).toEqual(["All roles", "Project Manager", "Finance Manager", "Designer"]);
    expect(
      within(screen.getByRole("tablist", { name: "Filter invitations by status" }))
        .getAllByRole("tab")
        .map((tab) => tab.textContent)
    ).toEqual([
      "All actionable",
      "Pending",
      "Delivery Failed",
      "Expired",
      "Revoked",
      "Superseded",
      "Accepted"
    ]);

    expect(screen.getAllByText("Pending")).toHaveLength(4);
    for (const [name, status] of [
      ["Failed Invite", "Delivery Failed"],
      ["Expired Invite", "Expired"]
    ]) {
      expect(
        within(screen.getByRole("row", { name: new RegExp(name!) })).getByText(status!)
      ).toBeVisible();
    }
    expect(
      within(screen.getByRole("row", { name: /Asha Rao/ })).getByText("Email sent")
    ).toBeVisible();
    expect(
      within(screen.getByRole("row", { name: /Invalidated Invite/ })).getByText("Email queued")
    ).toBeVisible();
    expect(
      within(screen.getByRole("row", { name: /Claimed Invite/ })).getByText("Email delivery failed")
    ).toBeVisible();
    expect(container).not.toHaveTextContent(/token|provider|https?:\/\//i);

    const eligibleRow = screen.getByRole("row", { name: /Asha Rao/ });
    expect(within(eligibleRow).getByRole("button", { name: "Resend Asha Rao" })).toBeVisible();
    expect(within(eligibleRow).getByRole("button", { name: "Revoke Asha Rao" })).toBeVisible();
    const invalidatedRow = screen.getByRole("row", { name: /Invalidated Invite/ });
    expect(invalidatedRow).toHaveTextContent("Current link unavailable—resend");
    const claimedRow = screen.getByRole("row", { name: /Claimed Invite/ });
    expect(claimedRow).toHaveTextContent("This invitation can no longer be resent—revoke it");
    expect(within(claimedRow).queryByRole("button", { name: /Resend/ })).not.toBeInTheDocument();
    expect(within(claimedRow).getByRole("button", { name: "Revoke Claimed Invite" })).toBeVisible();
    for (const name of ["Failed Invite", "Expired Invite"]) {
      expect(within(screen.getByRole("row", { name: new RegExp(name) })).queryByRole("button")).not.toBeInTheDocument();
    }

    for (const [status, name, tab] of [
      ["revoked", "Revoked Invite", "Revoked"],
      ["superseded", "Superseded Invite", "Superseded"],
      ["accepted", "Accepted Invite", "Accepted"]
    ] as const) {
      await user.click(screen.getByRole("tab", { name: tab }));
      await waitFor(() =>
        expect(paths).toContain(
          `/api/v1/admin/user-invitations?status=${status}&limit=20&offset=0`
        )
      );
      expect(await screen.findByRole("row", { name: new RegExp(name) })).toBeVisible();
    }
  });

  /*
   * AC8. The first tab is "All actionable", not "All": an unfiltered request
   * returns only the actionable statuses the server considers open, so "All"
   * would overstate what the tab shows.
   */
  const STATUS_TABS = [
    ["All actionable", undefined],
    ["Pending", "pending"],
    ["Delivery Failed", "delivery_failed"],
    ["Expired", "expired"],
    ["Revoked", "revoked"],
    ["Superseded", "superseded"],
    ["Accepted", "accepted"]
  ] as const;

  function installStatusTabServer(paths: string[]) {
    const items = STATUS_TABS.flatMap(([label, status]) =>
      status === undefined
        ? []
        : [
            invitation(`invitation-${status}`, {
              name: `${label} Invite`,
              email: `${status}@example.com`,
              status,
              availableActions: status === "pending" ? ["resend", "revoke"] : []
            })
          ]
    );
    server.use(
      http.get("/api/v1/admin/user-invitations", ({ request }) => {
        const url = new URL(request.url);
        paths.push(`${url.pathname}${url.search}`);
        const status = url.searchParams.get("status");
        return HttpResponse.json({
          data: invitationPage(
            status
              ? items.filter((item) => item.status === status)
              : items.filter((item) =>
                  ["pending", "delivery_failed", "expired"].includes(item.status)
                )
          )
        });
      })
    );
  }

  function expectRoamingTabState(selectedLabel: string) {
    for (const [label] of STATUS_TABS) {
      const tab = screen.getByRole("tab", { name: label });
      const selected = label === selectedLabel;
      expect(tab).toHaveAttribute("aria-selected", String(selected));
      expect(tab).toHaveAttribute("tabindex", selected ? "0" : "-1");
    }
  }

  it("keeps every presentation status reachable as a tab and filters on exactly that status", async () => {
    const paths: string[] = [];
    installStatusTabServer(paths);
    const user = userEvent.setup();
    renderWithQuery(
      <UserInvitationsPanel actorRole="super_admin" permissions={allPermissions} />
    );
    await screen.findByRole("heading", { name: "User invitations" });

    const tablist = screen.getByRole("tablist", {
      name: "Filter invitations by status"
    });
    expect(
      within(tablist)
        .getAllByRole("tab")
        .map((tab) => tab.textContent)
    ).toEqual(STATUS_TABS.map(([label]) => label));
    expectRoamingTabState("All actionable");
    await waitFor(() =>
      expect(paths).toEqual(["/api/v1/admin/user-invitations?limit=20&offset=0"])
    );

    for (const [label, status] of STATUS_TABS.slice(1)) {
      await user.click(screen.getByRole("tab", { name: label }));
      await waitFor(() =>
        expect(paths).toContain(
          `/api/v1/admin/user-invitations?status=${status}&limit=20&offset=0`
        )
      );
      expectRoamingTabState(label);
      expect(
        await screen.findByRole("row", { name: new RegExp(`${label} Invite`) })
      ).toBeVisible();
    }

    // Returning to the first tab drops the status parameter entirely.
    await user.click(screen.getByRole("tab", { name: "All actionable" }));
    await waitFor(() =>
      expect(paths.at(-1)).toBe("/api/v1/admin/user-invitations?limit=20&offset=0")
    );
    expectRoamingTabState("All actionable");
    expect(
      await screen.findByRole("row", { name: /Pending Invite/ })
    ).toBeVisible();
    expect(
      screen.queryByRole("row", { name: /Accepted Invite/ })
    ).not.toBeInTheDocument();
  });

  it("moves status tab selection and focus with the arrow, Home and End keys", async () => {
    const paths: string[] = [];
    installStatusTabServer(paths);
    const user = userEvent.setup();
    renderWithQuery(
      <UserInvitationsPanel actorRole="super_admin" permissions={allPermissions} />
    );
    await screen.findByRole("heading", { name: "User invitations" });

    const tabFor = (label: string) => screen.getByRole("tab", { name: label });
    tabFor("All actionable").focus();

    await user.keyboard("{ArrowRight}");
    expect(tabFor("Pending")).toHaveFocus();
    expectRoamingTabState("Pending");
    await waitFor(() =>
      expect(paths).toContain(
        "/api/v1/admin/user-invitations?status=pending&limit=20&offset=0"
      )
    );

    await user.keyboard("{ArrowLeft}");
    expect(tabFor("All actionable")).toHaveFocus();
    expectRoamingTabState("All actionable");

    // Left from the first tab wraps to the last.
    await user.keyboard("{ArrowLeft}");
    expect(tabFor("Accepted")).toHaveFocus();
    expectRoamingTabState("Accepted");

    // Right from the last tab wraps back to the first.
    await user.keyboard("{ArrowRight}");
    expect(tabFor("All actionable")).toHaveFocus();
    expectRoamingTabState("All actionable");

    await user.keyboard("{End}");
    expect(tabFor("Accepted")).toHaveFocus();
    expectRoamingTabState("Accepted");

    await user.keyboard("{Home}");
    expect(tabFor("All actionable")).toHaveFocus();
    expectRoamingTabState("All actionable");
  });

  it("applies each exact permission as a second gate over server actions", async () => {
    server.use(
      http.get("/api/v1/admin/user-invitations", () =>
        HttpResponse.json({ data: invitationPage([baseInvitation]) })
      )
    );
    const first = renderWithQuery(
      <UserInvitationsPanel
        actorRole="super_admin"
        permissions={[
          "identity.user_invitations.read",
          "identity.user_invitations.create",
          "identity.user_invitations.revoke"
        ]}
      />
    );
    expect(await screen.findByRole("button", { name: "Invite user" })).toBeVisible();
    expect(await screen.findByRole("button", { name: "Revoke Asha Rao" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Resend Asha Rao" })).not.toBeInTheDocument();
    first.unmount();

    renderWithQuery(
      <UserInvitationsPanel
        actorRole="super_admin"
        permissions={[
          "identity.user_invitations.read",
          "identity.user_invitations.resend"
        ]}
      />
    );
    expect(await screen.findByRole("button", { name: "Resend Asha Rao" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Invite user" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Revoke Asha Rao" })).not.toBeInTheDocument();
  });

  it("removes Revoke only after the mutation succeeds and the server refetch completes", async () => {
    let listCount = 0;
    server.use(
      http.get("/api/v1/admin/user-invitations", () => {
        listCount += 1;
        const item = listCount === 1
          ? baseInvitation
          : invitation("invitation-pending", {
              status: "revoked",
              availableActions: [],
              currentLinkAvailable: false,
              version: 3
            });
        return HttpResponse.json({ data: invitationPage([item]) });
      }),
      http.post("/api/v1/admin/user-invitations/invitation-pending/revoke", async ({ request }) => {
        expect(await request.json()).toEqual({ version: 2 });
        return HttpResponse.json({
          data: invitation("invitation-pending", {
            status: "revoked",
            availableActions: [],
            currentLinkAvailable: false,
            version: 3
          })
        });
      })
    );

    const user = userEvent.setup();
    renderWithQuery(
      <UserInvitationsPanel actorRole="super_admin" permissions={allPermissions} />
    );
    await user.click(await screen.findByRole("button", { name: "Revoke Asha Rao" }));
    await user.click(screen.getByRole("button", { name: "Confirm revoke" }));
    await waitFor(() => expect(listCount).toBe(2));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Revoke Asha Rao" })).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("row", { name: /Asha Rao/ })).getByText("Revoked")
    ).toBeVisible();
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "User invitations" })
      ).toHaveFocus()
    );
  });
});
