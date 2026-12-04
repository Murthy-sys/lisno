import { describe, expect, it } from "vitest";

import { ROLE_CODES, type Role } from "../api/authorization-contract";
import { roleHomePath, safeReturnPath } from "./routePaths";

const expectedRoleHomes: Record<Role, string> = {
  super_admin: "/admin/dashboard",
  admin: "/admin/projects",
  estimator_sales: "/estimator-sales",
  designer: "/designer",
  procurement: "/home",
  program_manager: "/access-denied",
  finance_head: "/home",
  site_manager: "/execution",
  worker_electrician: "/home",
  worker_plumber: "/home",
  worker_carpenter: "/home",
  worker_painter: "/home",
  worker_civil: "/home",
  worker_other: "/home",
  design_manager: "/manager",
  design_head: "/head",
  vendor: "/vendor",
  client: "/client"
};

describe("roleHomePath", () => {
  it.each(ROLE_CODES)("keeps only the exact project chat return boundaries for %s", (role) => {
    expect(safeReturnPath(role, "/project-messages")).toBe("/project-messages");
    expect(safeReturnPath(role, "/projects/project-a/messages?filter=critical")).toBe("/projects/project-a/messages?filter=critical");
    for (const path of ["/project-messages-archive", "/projects/project-a/messages/private", "/projects/%2e%2e/messages", "//evil.example/projects/a/messages", "/projects/a%2fb/messages"]) {
      expect(safeReturnPath(role, path)).toBe(roleHomePath(role));
    }
  });

  it.each(ROLE_CODES)("maps %s to a defined safe staged home", (role) => {
    expect(roleHomePath(role)).toBe(expectedRoleHomes[role]);
  });
});

describe("safeReturnPath", () => {
  it.each(ROLE_CODES)("allows only exact staff execution paths for %s", role => {
    for (const path of ["/execution?flag=missing", "/projects/project-a/execution?assignment=work-a"]) {
      expect(safeReturnPath(role, path)).toBe(["super_admin", "site_manager", "procurement"].includes(role) ? path : roleHomePath(role));
    }
    for (const path of ["/execution/private", "/projects/project-a/execution/private", "/projects/a%2fb/execution", "/execution-extra"]) expect(safeReturnPath(role, path)).toBe(roleHomePath(role));
  });
  it("keeps procurement returns within the permitted role boundary", () => {
    for (const role of ROLE_CODES) {
      expect(safeReturnPath(role, "/admin/procurement")).toBe(["admin", "super_admin"].includes(role) ? "/admin/procurement" : roleHomePath(role));
      expect(safeReturnPath(role, "/admin/procurement/vendors?view=active")).toBe(role === "super_admin" ? "/admin/procurement/vendors?view=active" : roleHomePath(role));
      const adminMaterials = "/admin/procurement/material-configuration?mainLineId=line-one";
      expect(safeReturnPath(role, adminMaterials)).toBe(role === "super_admin" ? adminMaterials : roleHomePath(role));
      for (const path of ["/procurement", "/procurement/material-configuration", "/procurement/vendors#new", "/procurement/requests?status=pending", "/procurement/projects/project-two"]) expect(safeReturnPath(role, path)).toBe(role === "procurement" ? path : roleHomePath(role));
      for (const path of ["/admin/procurement-extra", "/admin/procurement/vendors/private/extra", "/admin/procurement/vendors%2fprivate", "/procurement/vendors/private/extra", "/procurement/requests/private", "/procurement/requests-extra", "/procurement/requests%2fprivate", "/procurement/projects/a/other", "/procurement/projects/a%2fb"]) expect(safeReturnPath(role, path)).toBe(roleHomePath(role));
    }
  });
  it.each([
    ["admin", "/admin/projects/project-1", "/admin/projects/project-1"],
    ["super_admin", "/admin/projects", "/admin/projects"],
    ["super_admin", "/admin/users", "/admin/users"],
    ["super_admin", "/admin/access-requests", "/admin/access-requests"],
    ["super_admin", "/finance/projects/project-1", "/finance/projects/project-1"],
    [
      "super_admin",
      "/admin/configuration/estimation/items/item-1?section=pricing#rates",
      "/admin/configuration/estimation/items/item-1?section=pricing#rates"
    ],
    [
      "super_admin",
      "/admin/projects/project-1?tab=estimate#summary",
      "/admin/projects/project-1?tab=estimate#summary"
    ],
    ["client", "/client", "/client"],
    ["client", "/client/projects/project-1", "/client/projects/project-1"],
    [
      "designer",
      "/designer/projects/project-1?tab=tasks#task-2",
      "/designer/projects/project-1?tab=tasks#task-2"
    ]
  ] as const)("keeps a %s return inside its role routes", (role, candidate, expected) => {
    expect(safeReturnPath(role, candidate)).toBe(expected);
  });

  it.each([
    ["admin", "/admin/users"],
    ["client", "/manager"],
    ["designer", "/manager/designers/designer-1"],
    ["designer", "https://evil.example/designer"],
    ["designer", "//evil.example/designer"],
    ["designer", "\\\\evil.example\\designer"],
    ["client", "/client\\projects\\project-1"],
    ["client", "/client/%2e%2e/manager"],
    ["client", "/client/%2e%2e%2fmanager"],
    ["client", "/client/%252e%252e/manager"],
    ["client", "/client/%ZZ"],
    ["client", "/client?next=%ZZ"],
    ["client", "/client#%ZZ"],
    ["client", "/client?next=%E0%A4"],
    ["client", "?from=/client/projects/project-1"],
    ["client", "#/client/projects/project-1"]
  ] as const)("falls back from an unsafe %s candidate %s", (role, candidate) => {
    expect(safeReturnPath(role, candidate)).toBe(
      role === "client" ? "/client" : role === "admin" ? "/admin/projects" : "/designer"
    );
  });

  it.each([null, undefined, ""])(
    "never throws for an absent client return path: %s",
    (candidate) => {
      expect(() => safeReturnPath("client", candidate)).not.toThrow();
      expect(safeReturnPath("client", candidate)).toBe("/client");
    }
  );

  it.each([
    ["admin", "/admin/client-responses"],
    ["admin", "/admin/client-responses/round-1?from=project#decision"],
    ["super_admin", "/admin/client-responses"],
    ["super_admin", "/admin/client-responses/round%20one"]
  ] as const)(
    "allows an authenticated %s to return to the exact Client response boundary",
    (role, candidate) => {
      expect(safeReturnPath(role, candidate)).toBe(candidate);
    }
  );

  it.each(ROLE_CODES.filter((role) => role !== "admin" && role !== "super_admin"))(
    "rejects the Client response return boundary for %s",
    (role) => {
      expect(safeReturnPath(role, "/admin/client-responses/round-1")).toBe(
        roleHomePath(role)
      );
    }
  );

  it.each([
    ["admin", "/admin/client-responses-archive"],
    ["admin", "/admin/client-responses/%2e%2e/projects/project-1"],
    ["admin", "/admin/client-responses/%252e%252e/projects/project-1"],
    ["super_admin", "/admin/client-responses/%2e%2e/users"],
    ["super_admin", "//evil.example/admin/client-responses"],
    ["super_admin", "/admin/client-responses\\round-1"]
  ] as const)("rejects boundary confusion or traversal for %s: %s", (role, candidate) => {
    expect(safeReturnPath(role, candidate)).toBe(roleHomePath(role));
  });

  it.each([
    "/admin/projects-archive",
    "/admin/projects/%2e%2e/users",
    "/admin/projects/%252e%252e/users",
    "//evil.example/admin/projects",
    "/admin/projects\\project-1"
  ])("rejects a confused or traversing Super Admin project boundary: %s", (candidate) => {
    expect(safeReturnPath("super_admin", candidate)).toBe("/admin/dashboard");
  });

  it.each([
    "/admin/configuration/estimations",
    "/admin/configuration/estimation-archive",
    "/admin/configuration/estimation/%2e%2e/users",
    "/admin/configuration/estimation/%252e%252e/users",
    "//evil.example/admin/configuration/estimation",
    "/admin/configuration/estimation\\items\\item-1"
  ])("rejects a confused or traversing knowledge configuration boundary: %s", (candidate) => {
    expect(safeReturnPath("super_admin", candidate)).toBe("/admin/dashboard");
  });

  it.each(ROLE_CODES.filter((role) => role !== "super_admin"))(
    "rejects the knowledge configuration return boundary for %s",
    (role) => {
      expect(
        safeReturnPath(role, "/admin/configuration/estimation/items/item-1")
      ).toBe(roleHomePath(role));
    }
  );
});
