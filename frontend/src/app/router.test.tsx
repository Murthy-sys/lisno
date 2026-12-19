import { defaultWorkflowTimelines } from "../../../shared/projects/workflowTimelines";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FolderKanban, Settings2 } from "lucide-react";
import { StrictMode } from "react";
import { BrowserRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  OPERATIONAL_ROLES,
  ROLE_CODES,
  type PermissionCode,
  type Role
} from "../api/authorization-contract";
import { tokenStorage } from "../api/client";
import { capturePasswordResetTokenBeforeRouterMount } from "../auth/passwordResetTokenVault";
import { authorizationFor } from "../test/authFixtures";
import { renderApp } from "../test/render";
import { superAdminDashboardOverviewFixture } from "../features/admin/dashboard/dashboardFixtures";
import { zeroImpactTierPricingFixture } from "../features/leads/configuredEstimate.test-fixture";
import { AppProviders } from "./providers";
import { ROUTE_REGISTRY } from "./routeRegistry";
import { AppRoutes, createAppBrowserRouter, roleHomeContentFor } from "./router";

const ROUTER_TEST_RESET_TOKEN = "abcdefghijklmnopqrstuvwxyzABCDEFGH123456789";

describe("application data router", () => {
  it("creates an isolated router instance for each application mount", () => {
    const first = createAppBrowserRouter();
    const second = createAppBrowserRouter();
    expect(first).not.toBe(second);
    first.dispose();
    second.dispose();
  });
});

interface ObservedRouterLocation {
  pathname: string;
  search: string;
  hash: string;
}

function RouterLocationRecorder({
  observations
}: {
  observations: ObservedRouterLocation[];
}) {
  const location = useLocation();
  observations.push({
    pathname: location.pathname,
    search: location.search,
    hash: location.hash
  });
  return null;
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
  capturePasswordResetTokenBeforeRouterMount();
});

const designer = {
  id: "user-designer-ananya",
  name: "Ananya Rao",
  email: "ananya@lisno.example",
  role: "designer" as const
};

const estimatorSales = {
  id: "user-estimator-sales",
  name: "Priya Sharma",
  email: "sales@lisno.example",
  role: "estimator_sales" as const
};

const estimatorCatalogue = {
  items: [{ id: "basket-joinery", name: "Joinery", displayOrder: 1, subBaskets: [{
    id: "sub-wardrobes", basketId: "basket-joinery", name: "Wardrobes", displayOrder: 1,
    mainLines: [{ id: "line-carcass", mainLineId: "line-carcass", basketId: "basket-joinery", subBasketId: "sub-wardrobes",
      name: "Wardrobe carcass", displayOrder: 1, showByDefault: true, revisionId: "revision-1", itemVersion: 1, revisionVersion: 1,
      tierPricing: zeroImpactTierPricingFixture({ sub_vendor: 8005, pmc: null, in_house: null }),
      uom: { id: "uom-sqft", code: "SQFT", name: "sq ft", decimalScale: 2 } }]
  }] }],
  pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0
};

const neutralHomeRoles = [
  "procurement",
  "finance_head",
  "worker_electrician",
  "worker_plumber",
  "worker_carpenter",
  "worker_painter",
  "worker_civil",
  "worker_other"
] as const satisfies readonly Role[];

const nonAdminClientResponsePresentationCases = ROLE_CODES
  .filter((role) => role !== "admin" && role !== "super_admin" && role !== "program_manager")
  .flatMap((role) => [
    [role, "/admin/client-responses"],
    [role, "/admin/client-responses/round-1"]
  ] as const);

const historicalProtectedPaths = [
  "/designer",
  "/designer/projects/:projectId",
  "/manager",
  "/manager/designers/:designerId",
  "/manager/projects/:projectId",
  "/head",
  "/head/designers/:designerId",
  "/head/projects/:projectId",
  "/estimator-sales",
  "/estimator-sales/leads/:leadId",
  "/estimator-sales/leads/:leadId/estimate",
  "/client",
  "/client/projects/:projectId",
  "/admin/dashboard",
  "/admin/projects",
  "/admin/projects/:projectId",
  "/admin/users",
  "/admin/access-requests",
  "/access-requests/mine",
  "/home",
  "/access-denied"
] as const;

const clientResponsePaths = [
  "/admin/client-responses",
  "/admin/client-responses/:roundId"
] as const;

const procurementPaths = ["/procurement/projects/:projectId"] as const;

const financePaths = [
  "/finance",
  "/finance/projects/:projectId"
] as const;

const knowledgeConfigurationPaths = [
  "/admin/configuration/estimation",
  "/admin/configuration/estimation/items/:itemId",
  "/admin/configuration/estimation/reusable-values",
  "/admin/configuration/estimation/workflow-timelines"
] as const;

const itemReviewPath = "/admin/estimate-item-reviews";
const itemReviewInbox = "/api/v1/estimate-item-reviews/inbox";
const additionalProtectedPaths: readonly string[] = [
  "/inspections", "/projects/:projectId/inspections",
  "/execution", "/projects/:projectId/estimations", "/projects/:projectId/execution",
  "/project-messages", "/project-manager/leaderboard", "/project-manager/bonus", "/projects/:projectId/messages",
  "/designer/design-plans", "/designer/cost-approval-history", "/designer/custom-costing", "/designer/custom-costing/:estimateId",
  "/estimator-sales/performance", "/projects/:projectId/quotation",
  "/vendor", "/vendor/projects", "/vendor/projects/:projectId",
  knowledgeConfigurationPaths[0],
  "/admin/procurement", "/admin/procurement/material-configuration", "/admin/procurement/vendors",
  "/admin/procurement/vendors/:vendorId", "/admin/purchase-orders", "/admin/procurement/projects/:projectId/lifecycle",
  "/admin/project-completion", "/procurement", "/work-order-approvals", "/procurement/material-configuration",
  "/procurement/vendors", "/procurement/vendors/:vendorId", "/procurement/requests",
  ...knowledgeConfigurationPaths.slice(1),
  ...clientResponsePaths,
  "/admin/design-approvals", itemReviewPath, "/admin/sales-performance", "/admin/case-studies", "/admin/sales-benchmarks",
  ...procurementPaths,
  ...financePaths
];

const estimateResponsePermissions = [
  "estimation.client_response_tasks.read",
  "estimation.client_response_tasks.decide",
  "estimation.client_response_proof.read",
  "estimation.estimate_email.retry"
] as const satisfies readonly PermissionCode[];

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

function apiRequestPath(input: RequestInfo | URL): string {
  if (input instanceof Request) {
    const url = new URL(input.url);
    return `${url.pathname}${url.search}`;
  }

  if (input instanceof URL) {
    return `${input.pathname}${input.search}`;
  }

  try {
    const url = new URL(input);
    return `${url.pathname}${url.search}`;
  } catch {
    return input;
  }
}

describe("apiRequestPath", () => {
  it("keeps a malformed relative API path distinct from a root-relative path", () => {
    expect(apiRequestPath("api/v1/auth/me?source=restore")).toBe(
      "api/v1/auth/me?source=restore"
    );
    expect(apiRequestPath("/api/v1/auth/me?source=restore")).toBe(
      "/api/v1/auth/me?source=restore"
    );
  });

  it("reads a real Request URL and retains its query", () => {
    const request = new Request(
      "https://api.lisno.example/api/v1/auth/me?source=restore&attempt=2"
    );

    expect(apiRequestPath(request)).toBe(
      "/api/v1/auth/me?source=restore&attempt=2"
    );
  });

  it("strips the origin from an absolute URL string without changing its query", () => {
    expect(
      apiRequestPath(
        "https://api.lisno.example/api/v1/projects?tag=room%20plan&tag=approved"
      )
    ).toBe("/api/v1/projects?tag=room%20plan&tag=approved");
  });

  it("reads a URL object without changing its encoded query", () => {
    const url = new URL(
      "https://api.lisno.example/api/v1/leads?stage=estimate%2Fin_progress&stage=won"
    );

    expect(apiRequestPath(url)).toBe(
      "/api/v1/leads?stage=estimate%2Fin_progress&stage=won"
    );
  });
});

function installDesignerApi(
  inspectAuth?: (input: RequestInfo | URL, init?: RequestInit) => void
) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = apiRequestPath(input);
    if (url === "/api/v1/auth/me") {
      inspectAuth?.(input, init);
      return Response.json({ data: designer });
    }
    if (url === "/api/v1/auth/authorization") {
      return Response.json({ data: authorizationFor(designer.role) });
    }
    if (url === "/api/v1/designer/design-plan-tasks") {
      return Response.json({ data: [] });
    }
    if (url.startsWith("/api/v1/projects?")) {
      return Response.json({
        data: {
          items: [],
          pagination: { limit: 100, offset: 0, total: 0, hasMore: false }
        }
      });
    }
    if (url.startsWith(`/api/v1/kpis/users/${designer.id}/tasks?`)) {
      return Response.json({
        data: {
          items: [],
          pagination: { limit: 20, offset: 0, total: 0, hasMore: false }
        }
      });
    }
    if (url.startsWith(`/api/v1/kpis/users/${designer.id}?`)) {
      return Response.json({
        data: {
          userId: designer.id,
          periodStartAt: "2000-01-01T00:00:00.000Z",
          periodEndAt: "2100-01-01T00:00:00.000Z",
          score: 0,
          components: [],
          aggregates: {
            taskCounts: { total: 0, completed: 0, active: 0 },
            riskCounts: { gray: 0, green: 0, yellow: 0, red: 0 },
            effort: {
              planned: 0,
              completed: 0,
              remaining: 0,
              workloadPercentage: 0
            },
            projects: [],
            recentActivity: []
          },
          tasks: {
            items: [],
            pagination: { limit: 100, offset: 0, total: 0, hasMore: false }
          }
        }
      });
    }
    throw new Error(`Unhandled request: ${url}`);
  });
}

function installAuthorizationSession(
  role: Role,
  permissions: readonly PermissionCode[]
) {
  tokenStorage.set(`${role}-route-token`);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const path = apiRequestPath(input);
    if (path === "/api/v1/auth/me") {
      return Response.json({
        data: {
          id: `${role}-route-user`,
          name: "Route User",
          email: `${role}@lisno.example`,
          role
        }
      });
    }
    if (path === "/api/v1/auth/authorization") {
      return Response.json({ data: authorizationFor(role, permissions) });
    }
    if (path === `${itemReviewInbox}?limit=20&offset=0`) return Response.json({ data: { items: [], total: 0 } });
    if (path.startsWith("/api/v1/designer/custom-costing-history?") || path.startsWith("/api/v1/designer/custom-costing-requests?")) {
      return Response.json({ data: { items: [], pagination: { limit: 20, offset: 0, total: 0, hasMore: false } } });
    }
    if (path === "/api/v1/admin/workflow-timelines") return Response.json({ data: defaultWorkflowTimelines() });
    if (path.startsWith("/api/v1/project-manager/projects")) return Response.json({data:{items:[],total:0,counts:{active:0,atRisk:0,critical:0,setup:0,onTrack:0,incomplete:0},alerts:[],alertTotal:0,calculatedAt:"2026-10-27T08:00:00Z"}});
    if (path.startsWith("/api/v1/projects/project-one/pm/overview")) return Response.json({data:{project:{id:"project-one",name:"Oak residence",clientName:"Client",location:"City",status:"active",health:"incomplete",plannedEndAt:null,approvedNetPaise:null,issues:[],activeAlerts:0,progress:{basis:"approved_execution_scope_v1",actual:null,planned:null,availability:"no_data",sourceRevision:null,issues:[],requiredLines:0,coveredLines:0,zeroValueLines:0,reportedComplete:0,siteVerified:0,clientAccepted:0}},capabilities:[],calculatedAt:"2026-10-27T08:00:00Z"}});
    if (path.startsWith("/api/v1/projects/project-one/pm/site")) return Response.json({data:{tab:"site",availability:"no_data",calculatedAt:"2026-10-27T08:00:00Z",items:[],total:0,issues:[],sources:[],people:[],actions:[]}});
    if (path.startsWith("/api/v1/execution/projects")) return Response.json({ data: { items: [], total: 0, limit: 25, offset: 0 } });
    if (path.startsWith("/api/v1/projects/project-one/execution")) return Response.json({ data: { project: { id: "project-one", name: "Oak residence", status: "active", completionAuthority: "vendor_client" }, projectCounts: { total: 0, open: 0, reported: 0, verified: 0, clientAccepted: 0, missing: 0, blocked: 0, overdue: 0, awaitingVerification: 0, setupRequired: 0 }, items: [], total: 0, limit: 25, offset: 0, counts: { total: 0, open: 0, reported: 0, verified: 0, clientAccepted: 0, missing: 0, blocked: 0, overdue: 0, awaitingVerification: 0, setupRequired: 0 }, policy: null, canManagePolicy: false } });
    if (path.startsWith("/api/v1/procurement/suggestion-projects?")) return Response.json({ data: { items: [], total: 0, limit: 20, offset: 0 } });
    if (/^\/api\/v1\/(admin\/ai-estimator-knowledge|procurement\/material-configuration)\/baskets(?:\?|$)/.test(path)) return Response.json({ data: { items: [], pagination: { total: 0, limit: 30, offset: 0, hasMore: false } } });
    if (path.startsWith("/api/v1/admin/ai-estimator-knowledge/vendors?")) return Response.json({ data: { items: [], pagination: { total: 0, limit: 20, offset: 0, hasMore: false } } });
    if (path.startsWith("/api/v1/procurement/vendor-basket-requests/mine?")) return Response.json({ data: { items: [], pagination: { total: 0, limit: 10, offset: 0, hasMore: false } } });
    if (path === "/api/v1/procurement/dashboard") return Response.json({ data: { serverNow: "2026-12-04T06:00:00Z", timezone: "Asia/Kolkata", projects: [], weeks: [], pipeline: [], needsReviewProjectIds: [] } });
    if (path === "/api/v1/procurement/projects") return Response.json({ data: [] });
    if (path === "/api/v1/admin/dashboard/overview?periodDays=30") {
      return Response.json({ data: superAdminDashboardOverviewFixture });
    }
    if (path === "/api/v1/admin/users?limit=20&offset=0") {
      return Response.json({
        data: {
          items: [],
          pagination: { limit: 20, offset: 0, total: 0, hasMore: false },
          filterRoles: ROLE_CODES,
          manageableRoles: OPERATIONAL_ROLES,
          // Directory-scoped and filter-independent; an empty directory is the
          // only state in which every tile legitimately reads zero.
          summary: { total: 0, active: 0, inactive: 0, roleCount: 0 }
        }
      });
    }
    if (path === "/api/v1/admin/projects?limit=20&offset=0") {
      return Response.json({
        data: {
          items: [],
          pagination: { limit: 20, offset: 0, total: 0, hasMore: false }
        }
      });
    }
    if (path === "/api/v1/admin/projects/project-1") {
      return Response.json({
        data: {
          id: "project-1",
          name: "Admin residence",
          status: "planning",
          location: "Pune",
          client: { name: "Asha Shah", email: "asha@example.com", mobile: "9000000000" },
          propertyType: "3BHK",
          budgetMin: 800000,
          budgetMax: 1200000,
          estimator: null,
          lead: null,
          estimate: null,
          createdAt: "2026-08-23T10:00:00.000Z"
        }
      });
    }
    if (
      path ===
      "/api/v1/admin/estimate-client-response-tasks?status=pending&limit=20&offset=0"
    ) {
      return Response.json({
        data: {
          items: [],
          pagination: { limit: 20, offset: 0, total: 0, hasMore: false }
        }
      });
    }
    if (path === "/api/v1/admin/estimate-client-response-tasks/round-1") {
      return Response.json({
        data: {
          id: "round-1",
          version: 3,
          sendGeneration: 2,
          project: { id: "project-1", name: "Admin residence" },
          client: { name: "Asha Shah", email: "asha@example.com" },
          estimate: { id: "estimate-1", version: 4, total: 1416 },
          assignedAdmin: { id: "admin-1", name: "Route User" },
          deliveryStatus: "sent",
          deliveryAttemptCount: 1,
          deliveryAttemptedAt: "2026-08-23T10:00:01.000Z",
          deliveredAt: "2026-08-23T10:00:02.000Z",
          status: "pending",
          decision: null,
          proofAvailable: false,
          createdAt: "2026-08-23T10:00:00.000Z",
          estimateSnapshot: {
            clientName: "Asha Shah",
            projectName: "Admin residence",
            location: "Pune",
            propertyType: "3BHK",
            lineItems: [],
            subtotal: 1200,
            gst: 216,
            total: 1416
          },
          pdf: {
            filename: "estimate-v4.pdf",
            mimeType: "application/pdf",
            byteSize: 2048,
            sha256: "a".repeat(64)
          },
          decisionSource: null,
          decisionNote: null,
          decidedAt: null
        }
      });
    }
    if (path === "/api/v1/access-requests/mine?limit=20&offset=0") {
      return Response.json({
        data: {
          items: [],
          pagination: { limit: 20, offset: 0, total: 0, hasMore: false }
        }
      });
    }
    if (path === "/api/v1/access-requests/review?limit=20&offset=0") {
      return Response.json({
        data: {
          items: [],
          pagination: { limit: 20, offset: 0, total: 0, hasMore: false }
        }
      });
    }
    if (path.startsWith("/api/v1/admin/ai-estimator-knowledge/items?")) {
      return Response.json({
        data: {
          items: [],
          pagination: { limit: 20, offset: 0, total: 0, hasMore: false }
        }
      });
    }
    if (path.startsWith("/api/v1/admin/ai-estimator-knowledge/baskets?")) {
      return Response.json({
        data: {
          items: [],
          pagination: { limit: 100, offset: 0, total: 0, hasMore: false }
        }
      });
    }
    if (path === "/api/v1/admin/ai-estimator-knowledge/main-lines/item-1") {
      const completeness = {
        percentage: 25,
        sections: [],
        blockers: [],
        warnings: []
      };
      const revision = {
        id: "revision-1",
        mainLineId: "item-1",
        revisionNumber: 1,
        status: "draft",
        sourceRevisionId: null,
        contentDigest: null,
        completeness,
        activatedAt: null,
        activatedById: null,
        supersededAt: null,
        supersededById: null,
        version: 1,
        createdById: "super_admin-route-user",
        updatedById: "super_admin-route-user",
        createdAt: "2026-08-28T08:00:00.000Z",
        updatedAt: "2026-08-28T08:00:00.000Z"
      };
      return Response.json({ data: {
        id: "item-1",
        mainLineId: "item-1",
        mainLineName: "Wall panel",
        basketId: "basket-1",
        basketName: "Carpentry",
        description: "Interior wall panel knowledge",
        status: "draft",
        activeRevisionId: null,
        draftRevisionId: "revision-1",
        revisionNumber: 1,
        uomId: null,
        priorityId: null,
        modeIds: [],
        surfaceIds: [],
        vendorIds: [],
        completeness,
        allowedActions: ["update_section", "review_and_activate", "duplicate", "archive"],
        activeRevision: null,
        draftRevision: revision,
        blockers: [],
        warnings: [],
        version: 1,
        createdById: "super_admin-route-user",
        updatedById: "super_admin-route-user",
        createdAt: "2026-08-28T08:00:00.000Z",
        updatedAt: "2026-08-28T08:00:00.000Z"
      } });
    }
    if (path === "/api/v1/admin/ai-estimator-knowledge/main-lines/item-1/history?limit=100&offset=0") {
      return Response.json({ data: { items: [], pagination: { limit: 100, offset: 0, total: 0, hasMore: false } } });
    }
    if (path === "/api/v1/admin/ai-estimator-knowledge/main-lines/item-1/revisions/revision-1/sections/overview") {
      return Response.json({ data: {
        id: "section-overview-1",
        mainLineId: "item-1",
        revisionId: "revision-1",
        sectionKey: "overview",
        applicability: "not_configured",
        payload: {},
        version: 1,
        createdById: "super_admin-route-user",
        updatedById: "super_admin-route-user",
        createdAt: "2026-08-28T08:00:00.000Z",
        updatedAt: "2026-08-28T08:00:00.000Z"
      } });
    }
    if (/\/api\/v1\/admin\/ai-estimator-knowledge\/(?:uoms|vendors|taxes|priorities|surfaces|modes)\?/u.test(path)) {
      return Response.json({ data: { items: [], pagination: { limit: 100, offset: 0, total: 0, hasMore: false } } });
    }
    throw new Error(`Unhandled request: ${path}`);
  });
}

describe("role landing staging contract", () => {
  it.each(ROLE_CODES)("defines safe landing content for %s", (role) => {
    expect(roleHomeContentFor(role)).toEqual({
      heading: expect.any(String),
      eyebrow: expect.any(String),
      description: expect.any(String),
      status: expect.any(String)
    });
    expect(Object.values(roleHomeContentFor(role)).every(Boolean)).toBe(true);
  });

  it.each(neutralHomeRoles)("opens the neutral /home route for %s", async (role) => {
    const currentUser = {
      id: `user-${role}`,
      name: "Staged User",
      email: `${role}@lisno.example`,
      role
    };
    tokenStorage.set(`${role}-token`);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const path = apiRequestPath(input);
      if (path === "/api/v1/auth/me") {
        return Response.json({ data: currentUser });
      }
      if (path === "/api/v1/auth/authorization") {
        return Response.json({ data: authorizationFor(role) });
      }
      throw new Error(`Unhandled request: ${path}`);
    });

    const { router } = renderApp(["/home"]);

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: roleHomeContentFor(role).heading
      })
    ).toBeVisible();
    expect(router.state.location.pathname).toBe("/home");
  });

  it("shows the shared KPI panel on a worker landing", async () => {
    const currentUser = {
      id: "user-procurement",
      name: "Staged User",
      email: "procurement@lisno.example",
      role: "procurement" as const
    };
    tokenStorage.set("procurement-token");
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const path = apiRequestPath(input);
      if (path === "/api/v1/auth/me") return Response.json({ data: currentUser });
      if (path === "/api/v1/auth/authorization") {
        return Response.json({ data: authorizationFor("procurement") });
      }
      if (path === "/api/v1/procurement/dashboard") return Response.json({ data: { serverNow: "2026-12-04T06:00:00Z", timezone: "Asia/Kolkata", projects: [], weeks: [], pipeline: [], needsReviewProjectIds: [] } });
      if (path === "/api/v1/procurement/projects") return Response.json({ data: [] });
      if (path.startsWith("/api/v1/kpis/users/user-procurement")) {
        return Response.json({
          data: {
            userId: currentUser.id,
            periodStartAt: "2026-08-01T00:00:00.000Z",
            periodEndAt: "2026-08-31T23:59:59.999Z",
            score: 72,
            // Design-only components report null for operational work; the
            // engine redistributes their weight across the rest.
            components: [
              { key: "onTime", label: "On-time completion", score: 80, configuredWeight: 35, effectiveWeight: 58.3, eligibleCount: 2, explanation: "Completed and overdue tasks." },
              { key: "quality", label: "Design quality and approval efficiency", score: null, configuredWeight: 25, effectiveWeight: 0, eligibleCount: 0, explanation: "Approved design versions." },
              { key: "revisionEfficiency", label: "Revision efficiency", score: null, configuredWeight: 15, effectiveWeight: 0, eligibleCount: 0, explanation: "Review-stage revisions." },
              { key: "updateDiscipline", label: "Status-update discipline", score: 60, configuredWeight: 15, effectiveWeight: 25, eligibleCount: 2, explanation: "Timely updates." },
              { key: "workloadCompletion", label: "Workload completion", score: 55, configuredWeight: 10, effectiveWeight: 16.7, eligibleCount: 2, explanation: "Completed planned effort." }
            ],
            aggregates: {
              taskCounts: { total: 2, completed: 1, active: 1 },
              riskCounts: { gray: 0, green: 1, yellow: 1, red: 0 },
              effort: { planned: 8, completed: 4, remaining: 4, workloadPercentage: 50 },
              projects: [],
              recentActivity: []
            },
            tasks: { items: [], pagination: { limit: 20, offset: 0, total: 0, hasMore: false } }
          }
        });
      }
      if (path.startsWith("/api/v1/workflow/tasks")) {
        return Response.json({ data: [] });
      }
      throw new Error(`Unhandled request: ${path}`);
    });

    renderApp(["/home"]);

    expect(await screen.findByLabelText("Personal KPI score")).toHaveTextContent("72");
    await user.click(screen.getByRole("button", { name: "Show breakdown" }));
    expect(screen.getByText("On-time completion")).toBeVisible();
    // Design-shaped components stay visible but unscored for a worker.
    const quality = screen.getByText("Design quality and approval efficiency")
      .closest("article")!;
    expect(within(quality).getByText("Not available")).toBeVisible();
  });
});

describe("public invitation route", () => {
  it("mounts directly while staying outside the protected registry", async () => {
    expect(ROUTE_REGISTRY).toHaveLength(historicalProtectedPaths.length + additionalProtectedPaths.length);
    expect(ROUTE_REGISTRY.map(({ path }) => path)).not.toContain(
      "/accept-invitation"
    );

    const { router } = renderApp(["/accept-invitation"]);

    expect(
      await screen.findByText(
        "This invitation is unavailable. Ask an administrator to send a new invitation."
      )
    ).toBeVisible();
    expect(router.state.location.pathname).toBe("/accept-invitation");
  });
});

describe("public password recovery routes", () => {
  it("mounts forgot-password directly outside the protected registry", () => {
    expect(ROUTE_REGISTRY.map(({ path }) => path)).not.toContain("/forgot-password");

    const { router } = renderApp(["/forgot-password"]);

    expect(
      screen.getByRole("heading", { name: "Reset your password", level: 1 })
    ).toBeVisible();
    expect(router.state.location.pathname).toBe("/forgot-password");
  });

  it("mounts reset-password directly outside the protected registry", async () => {
    expect(ROUTE_REGISTRY.map(({ path }) => path)).not.toContain("/reset-password");

    const { router } = renderApp(["/reset-password"]);

    expect(
      await screen.findByText(
        "Reset link unavailable. This link is invalid, expired, or has already been used."
      )
    ).toBeVisible();
    expect(router.state.location.pathname).toBe("/reset-password");
  });

  it("never exposes the bootstrap fragment to BrowserRouter under StrictMode", async () => {
    const observations: ObservedRouterLocation[] = [];
    let inspectCalls = 0;
    window.history.replaceState(
      { marker: "router-bootstrap" },
      "",
      `/reset-password#token=${ROUTER_TEST_RESET_TOKEN}`
    );
    capturePasswordResetTokenBeforeRouterMount();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const path = new URL(String(input), window.location.origin).pathname;
      if (path === "/api/v1/auth/password-reset/inspect") {
        inspectCalls += 1;
        return Response.json({ data: { available: true } });
      }
      throw new Error(`Unhandled request: ${path}`);
    });

    render(
      <StrictMode>
        <AppProviders>
          <BrowserRouter>
            <RouterLocationRecorder observations={observations} />
            <AppRoutes />
          </BrowserRouter>
        </AppProviders>
      </StrictMode>
    );

    expect(
      await screen.findByRole("heading", { name: "Choose a new password" })
    ).toBeVisible();
    expect(inspectCalls).toBe(1);
    expect(observations.length).toBeGreaterThanOrEqual(2);
    for (const observation of observations) {
      expect(observation).toEqual({
        pathname: "/reset-password",
        search: "",
        hash: ""
      });
      expect(JSON.stringify(observation)).not.toContain(ROUTER_TEST_RESET_TOKEN);
    }
    expect(window.location.href).not.toContain(ROUTER_TEST_RESET_TOKEN);
  });
});

describe("project quotation route", () => {
  it.each(["client", "designer"] as const)("opens the saved estimation for an authorized %s", async role => {
    tokenStorage.set(`${role}-quotation-token`);
    vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
      const path = apiRequestPath(input);
      if (path === "/api/v1/auth/me") return Response.json({ data: { id: `${role}-one`, name: "Quotation viewer", email: "quotation@example.test", role } });
      if (path === "/api/v1/auth/authorization") return Response.json({ data: authorizationFor(role, [role === "client" ? "estimation.client_estimate.list" : "estimation.quotation.read"]) });
      if (path === "/api/v1/projects/project-one/quotation") return Response.json({ data: {
        projectId: "project-one", estimateId: "estimate-one", estimateVersion: 3, workflowVersion: 3,
        pricedRevision: 1, phase: "pre", status: "sent_to_client", reviewState: "ready_for_approval",
        editingAllowed: false, editingBlockReason: "read_only", totalPaise: 628000, isIncomplete: false,
        rooms: [], lines: []
      } });
      if (path === "/api/v1/projects/project-one/quotation/revision") return Response.json({ data: { estimateId: "estimate-one", estimateVersion: 3, pricedRevision: 1, phase: "pre", status: "sent_to_client" } });
      if (path === "/api/v1/client/estimates") return Response.json({ data: [] });
      throw new Error(`Unhandled request: ${path}`);
    });
    const { router } = renderApp(["/projects/project-one/quotation"]);
    if (role === "client") {
      await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([input]) => apiRequestPath(input) === "/api/v1/client/estimates")).toBe(true));
      expect(vi.mocked(fetch).mock.calls.some(([input]) => apiRequestPath(input).includes("/project-one/quotation"))).toBe(false);
      expect(screen.queryByText("₹6,280.00")).not.toBeInTheDocument();
    } else {
      expect(await screen.findByText("₹6,280.00")).toBeVisible();
    }
    expect(router.state.location.pathname).toBe("/projects/project-one/quotation");
    expect(screen.getByRole("link", { name: role === "client" ? "Back to project" : "Back to design plans" }))
      .toHaveAttribute("href", role === "client" ? "/client/projects/project-one" : "/designer/design-plans");
  });

  it.each(["client", "designer"] as const)("requires quotation read permission for %s", async role => {
    installAuthorizationSession(role, []);
    renderApp(["/projects/project-one/quotation"]);
    expect(await screen.findByRole("heading", { name: /access denied/i })).toBeVisible();
    expect(vi.mocked(fetch).mock.calls.some(([input]) => apiRequestPath(input).includes("/quotation"))).toBe(false);
  });

  it.each(["estimator_sales", "vendor", "super_admin"] as const)("keeps the client-safe presentation unavailable to %s with misplaced permission", async role => {
    installAuthorizationSession(role, ["estimation.quotation.read"]);
    renderApp(["/projects/project-one/quotation"]);
    expect(await screen.findByRole("heading", { name: /access denied/i })).toBeVisible();
    expect(vi.mocked(fetch).mock.calls.some(([input]) => apiRequestPath(input).includes("/quotation"))).toBe(false);
  });
});

describe("registered permission routes", () => {
  it.each(["super_admin", "site_manager", "procurement"] as const)("opens execution oversight and project work for an authorized %s", async role => {
    installAuthorizationSession(role, ["execution.tracker.read"]);
    renderApp(["/projects/project-one/execution"]);
    expect(await screen.findByRole("heading", { name: role === "site_manager" ? "Oak residence" : "Main Line workflow" })).toBeVisible();
  });
  it("redirects the legacy Project Manager Home link to the dashboard", async () => {
    installAuthorizationSession("site_manager", ["execution.tracker.read", "workflow.tasks.read"]);
    const { router } = renderApp(["/home"]);
    expect(await screen.findByRole("heading", { name: "Project Dashboard" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/execution");
    expect(screen.queryByText("Ready for staged access")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Project execution" })).not.toBeInTheDocument();
  });
  it("lands the Project Manager on the compact dashboard", async () => {
    installAuthorizationSession("site_manager", ["execution.tracker.read"]);
    const { router } = renderApp(["/"]);
    expect(await screen.findByRole("heading", { name: "Project Dashboard" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/execution");
  });
  it.each(["vendor", "client", "admin"] as const)("does not expose staff execution to %s even with a misplaced permission", async role => {
    installAuthorizationSession(role, ["execution.tracker.read"]);
    renderApp(["/execution"]);
    expect(await screen.findByRole("heading", { name: /access denied/i })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Project execution" })).not.toBeInTheDocument();
  });
  it.each([
    ["admin", "/admin/procurement", "Project vendor suggestions"],
    ["super_admin", "/admin/procurement", "Procurement dashboard"],
    ["super_admin", "/admin/procurement/vendors", "Vendor directory"],
    ["super_admin", "/admin/procurement/material-configuration", "Material Configuration"],
    ["procurement", "/procurement/material-configuration", "Material Configuration"],
    ["procurement", "/home", "Procurement dashboard"],
    ["procurement", "/procurement", "Projects"],
    ["procurement", "/procurement/vendors", "Vendor directory"],
    ["procurement", "/procurement/requests", "All my requests"]
  ] as const)("renders %s procurement independently of the chat layout", async (role, path, title) => {
    installAuthorizationSession(role, authorizationFor(role).permissions);
    renderApp([path]);
    expect(await screen.findByRole("heading", { name: title })).toBeVisible();
    expect(document.querySelector(".project-chat-layout")).not.toBeInTheDocument();
    expect(vi.mocked(globalThis.fetch).mock.calls.some(([input]) => apiRequestPath(input).startsWith("/api/v1/project-messages"))).toBe(false);
  });
  it.each(["admin", "procurement", "designer"] as const)("denies the Super Admin Material Configuration route to %s", async role => {
    installAuthorizationSession(role, ["ai_estimator_knowledge.configuration.read", "procurement.material_configuration.read"]);
    renderApp(["/admin/procurement/material-configuration?mainLineId=line-one"]);
    expect(await screen.findByRole("heading", { name: /access denied/i })).toBeVisible();
    expect(vi.mocked(globalThis.fetch).mock.calls.some(([input]) => apiRequestPath(input).includes("material-configuration/"))).toBe(false);
  });

  it("opens the registered Cost approval history page for a permitted Designer", async () => {
    installAuthorizationSession("designer", ["design.custom_costing.read"]);
    renderApp(["/designer/cost-approval-history"]);
    expect(await screen.findByRole("heading", { name: "Cost approval history", level: 1 })).toBeVisible();
    expect(screen.getByRole("link", { name: "Cost approval history" })).toHaveAttribute("aria-current", "page");
    await waitFor(() => expect(vi.mocked(globalThis.fetch).mock.calls.some(([input]) => apiRequestPath(input).startsWith("/api/v1/designer/custom-costing-history?"))).toBe(true));
  });

  it.each([
    ["designer", []],
    ["estimator_sales", ["design.custom_costing.read"]],
    ["super_admin", ["design.custom_costing.read"]]
  ] as const)("denies Cost approval history to %s without personal access", async (role, permissions) => {
    installAuthorizationSession(role, permissions);
    renderApp(["/designer/cost-approval-history"]);
    expect(await screen.findByRole("heading", { name: /access denied/i })).toBeVisible();
    expect(vi.mocked(globalThis.fetch).mock.calls.some(([input]) => apiRequestPath(input).startsWith("/api/v1/designer/custom-costing-history"))).toBe(false);
  });

  it("opens the estimate review inbox for a Super Admin with decision permission", async () => {
    installAuthorizationSession("super_admin", ["estimation.item_reviews.decide"]);
    renderApp([itemReviewPath]);
    expect(await screen.findByRole("heading", { level: 1, name: "Estimate item reviews (0)" })).toBeVisible();
    expect(screen.getByText("No open reviews on this page.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Estimate item reviews" })).toHaveAttribute("aria-current", "page");
    const requests = vi.mocked(globalThis.fetch).mock.calls.filter(([input]) => apiRequestPath(input).startsWith(itemReviewInbox));
    expect(requests).toHaveLength(1);
    expect(apiRequestPath(requests[0]![0])).toBe(`${itemReviewInbox}?limit=20&offset=0`);
  });

  it.each([
    ["super_admin", []],
    ["estimator_sales", ["estimation.item_reviews.manage"]],
    ["admin", ["estimation.item_reviews.decide"]],
    ["client", ["estimation.item_reviews.decide"]]
  ] as const)("denies the estimate review inbox to %s without the required role and permission", async (role, permissions) => {
    installAuthorizationSession(role, permissions);
    renderApp([itemReviewPath]);
    expect(await screen.findByRole("heading", { name: /access denied/i })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Estimate item reviews" })).not.toBeInTheDocument();
    expect(vi.mocked(globalThis.fetch).mock.calls.some(([input]) => apiRequestPath(input).startsWith(itemReviewInbox))).toBe(false);
  });

  it("adds workflow, finance, and isolated knowledge configuration routes while preserving both Client route contracts", () => {
    const paths = ROUTE_REGISTRY.map(({ path }) => path);
    const additions = paths.filter(
      (path) => !(historicalProtectedPaths as readonly string[]).includes(path)
    );

    expect(paths).toHaveLength(historicalProtectedPaths.length + additionalProtectedPaths.length);
    expect(new Set(paths).size).toBe(paths.length);
    expect(additions).toEqual(additionalProtectedPaths);
    expect(paths.filter(path => !additionalProtectedPaths.includes(path))).toEqual(historicalProtectedPaths);
    expect(ROUTE_REGISTRY.find(route => route.path === itemReviewPath)).toMatchObject({
      permission: "estimation.item_reviews.decide", presentationRoles: ["super_admin"],
      navigation: { roles: ["super_admin"], item: { label: "Estimate item reviews", to: itemReviewPath, end: true } }
    });
    expect(ROUTE_REGISTRY.filter(({ path }) => path.startsWith("/client")))
      .toEqual([
        {
          path: "/client",
          permission: "projects.client_summary.read",
          presentationRoles: ["client"],
          navigation: {
            roles: ["client"],
            item: {
              label: "My projects",
              to: "/client",
              end: true,
              icon: FolderKanban
            }
          }
        },
        {
          path: "/client/projects/:projectId",
          permission: "projects.read",
          presentationRoles: ["client"],
          navigation: null
        }
      ]);

    const clientAuthorization = authorizationFor("client");
    for (const permission of estimateResponsePermissions) {
      expect(clientAuthorization.permissions).not.toContain(permission);
    }
    expect(
      ROUTE_REGISTRY.filter(
        ({ permission, presentationRoles }) =>
          (presentationRoles as readonly string[]).includes("client") &&
          permission !== null &&
          (estimateResponsePermissions as readonly string[]).includes(permission)
      )
    ).toEqual([]);
  });

  it("registers only the list route in Admin navigation and keeps detail non-navigation", () => {
    expect(
      ROUTE_REGISTRY.filter(({ path }) => path.startsWith("/admin/client-responses"))
    ).toMatchObject([
      {
        path: "/admin/client-responses",
        permission: "estimation.client_response_tasks.read",
        presentationRoles: ["admin", "super_admin"],
        navigation: {
          roles: ["admin", "super_admin"],
          item: {
            label: "Client responses",
            to: "/admin/client-responses",
            end: true
          }
        }
      },
      {
        path: "/admin/client-responses/:roundId",
        permission: "estimation.client_response_tasks.read",
        presentationRoles: ["admin", "super_admin"],
        navigation: null
      }
    ]);
  });

  it("registers one nested Super Admin Configuration navigation item and keeps child routes out of navigation", () => {
    expect(
      ROUTE_REGISTRY.filter(({ path }) =>
        path.startsWith("/admin/configuration/estimation")
      )
    ).toEqual([
      {
        path: "/admin/configuration/estimation",
        permission: "ai_estimator_knowledge.configuration.read",
        presentationRoles: ["super_admin"],
        navigation: {
          roles: ["super_admin"],
          item: {
            label: "Configuration",
            to: "/admin/configuration/estimation",
            end: false,
            icon: Settings2
          }
        }
      },
      {
        path: "/admin/configuration/estimation/items/:itemId",
        permission: "ai_estimator_knowledge.configuration.read",
        presentationRoles: ["super_admin"],
        navigation: null
      },
      {
        path: "/admin/configuration/estimation/reusable-values",
        permission: "ai_estimator_knowledge.configuration.read",
        presentationRoles: ["super_admin"],
        navigation: null
      },
      {
        path: "/admin/configuration/estimation/workflow-timelines",
        permission: "workflow_timelines.read",
        presentationRoles: ["super_admin"],
        navigation: null
      }
    ]);
  });

  it("presents Admin project list and detail routes to Admin and Super Admin", () => {
    expect(
      ROUTE_REGISTRY.filter(({ path }) => path.startsWith("/admin/projects"))
    ).toEqual([
      {
        path: "/admin/projects",
        permission: "projects.list",
        presentationRoles: ["admin", "super_admin"],
        navigation: {
          roles: ["admin", "super_admin"],
          item: {
            label: "My Projects",
            to: "/admin/projects",
            end: true,
            icon: FolderKanban
          },
          labels: { super_admin: "All Projects" }
        }
      },
      {
        path: "/admin/projects/:projectId",
        permission: "projects.read",
        presentationRoles: ["admin", "super_admin"],
        navigation: null
      }
    ]);
  });

  it.each([
    [
      "super_admin",
      "/admin/dashboard",
      ["identity.self.read", "admin.dashboard.read"],
      "Dashboard",
      "Approved net value"
    ],
    [
      "admin",
      "/admin/projects",
      ["identity.self.read", "projects.list"],
      "My Projects",
      "No projects initiated yet."
    ],
    [
      "admin",
      "/admin/projects/project-1",
      ["identity.self.read", "projects.read"],
      "Admin residence",
      "No estimate yet"
    ],
    [
      "super_admin",
      "/admin/projects",
      ["identity.self.read", "projects.list"],
      "All Projects",
      "No projects available."
    ],
    [
      "super_admin",
      "/admin/projects/project-1",
      ["identity.self.read", "projects.read"],
      "Admin residence",
      "No estimate yet"
    ],
    [
      "super_admin",
      "/admin/users",
      ["identity.self.read", "identity.users.read"],
      "User administration",
      "No users match these filters."
    ],
    [
      "super_admin",
      "/admin/access-requests",
      ["identity.self.read", "access_request.review.read"],
      "Access requests",
      "There are no access requests to review."
    ],
    [
      "designer",
      "/access-requests/mine",
      ["identity.self.read", "access_request.self.read"],
      "My access requests",
      "You have no access requests."
    ],
    [
      "admin",
      "/admin/client-responses",
      ["identity.self.read", "estimation.client_response_tasks.read"],
      "Client responses",
      "There are no pending Client responses assigned to you."
    ]
  ] as const)(
    "mounts the registered %s page at %s with its successful empty state",
    async (role, path, permissions, title, emptyState) => {
      installAuthorizationSession(role, permissions);
      const { router } = renderApp([path]);

      expect(await screen.findByRole("heading", { name: title })).toBeVisible();
      expect((await screen.findAllByText(emptyState))[0]).toBeVisible();
      expect(screen.queryByRole("heading", { name: "Page not found" })).not.toBeInTheDocument();
      expect(router.state.location.pathname).toBe(path);
    }
  );

  it("routes the Super Admin root to Dashboard while denied Admin makes no dashboard request", async () => {
    installAuthorizationSession("super_admin", ["identity.self.read", "admin.dashboard.read"]);
    const first = renderApp(["/"]);
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Organization headline metrics" })).toHaveTextContent("Approved net value");
    expect(first.router.state.location.pathname).toBe("/admin/dashboard");
    first.unmount();

    vi.restoreAllMocks();
    installAuthorizationSession("admin", ["identity.self.read", "admin.dashboard.read"]);
    renderApp(["/admin/dashboard"]);
    expect(await screen.findByRole("heading", { name: "Access denied" })).toBeVisible();
    expect(vi.mocked(globalThis.fetch).mock.calls.some(([input]) =>
      apiRequestPath(input).startsWith("/api/v1/admin/dashboard")
    )).toBe(false);
  });

  it("mounts the Client response detail for Super Admin with the registered read permission", async () => {
    installAuthorizationSession("super_admin", [
      "identity.self.read",
      "estimation.client_response_tasks.read"
    ]);
    const { router } = renderApp(["/admin/client-responses/round-1"]);

    expect(
      await screen.findByRole("heading", { name: "Asha Shah response" })
    ).toBeVisible();
    expect(screen.getByText("estimate-v4.pdf")).toBeVisible();
    expect(router.state.location.pathname).toBe("/admin/client-responses/round-1");
  });

  it.each([
    ["/admin/configuration/estimation", "AI Estimator Knowledge Base"],
    ["/admin/configuration/estimation/items/item-1", "Wall panel"],
    [
      "/admin/configuration/estimation/reusable-values",
      "Reusable estimation values"
    ]
  ] as const)(
    "mounts the isolated Super Admin knowledge page at %s",
    async (path, title) => {
      installAuthorizationSession("super_admin", [
        "identity.self.read",
        "ai_estimator_knowledge.configuration.read"
      ]);
      const { router } = renderApp([path]);

      expect(await screen.findByRole("heading", { name: title })).toBeVisible();
      expect(
        screen.getByText(
          "Configuration updates apply to current selections. Published estimates and approvals keep their recorded values."
        )
      ).toBeVisible();
      expect(router.state.location.pathname).toBe(path);
    }
  );

  it("mounts timeline configuration with its dedicated read permission", async () => {
    installAuthorizationSession("super_admin", ["identity.self.read", "workflow_timelines.read", "workflow_timelines.update"]);
    const { router } = renderApp(["/admin/configuration/estimation/workflow-timelines"]);
    expect(await screen.findByRole("heading", { name: "Design & execution timelines" })).toBeVisible();
    expect(await screen.findByRole("button", { name: "Save timelines" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/admin/configuration/estimation/workflow-timelines");
  });

  it("denies the timeline page to Admin even with a supplied permission", async () => {
    installAuthorizationSession("admin", ["identity.self.read", "workflow_timelines.read"]);
    renderApp(["/admin/configuration/estimation/workflow-timelines"]);
    expect(await screen.findByRole("heading", { name: "Access denied" })).toBeVisible();
    expect(vi.mocked(globalThis.fetch).mock.calls.some(([input]) => apiRequestPath(input) === "/api/v1/admin/workflow-timelines")).toBe(false);
  });

  it("denies the knowledge workspace to Admin even when the permission code is supplied", async () => {
    installAuthorizationSession("admin", [
      "identity.self.read",
      "ai_estimator_knowledge.configuration.read"
    ]);
    const { router } = renderApp(["/admin/configuration/estimation"]);

    expect(await screen.findByRole("heading", { name: "Access denied" })).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "AI Estimator Knowledge Base" })
    ).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe(
      "/admin/configuration/estimation"
    );
  });

  it.each(nonAdminClientResponsePresentationCases)(
    "denies the %s presentation role at %s even when a read code is supplied",
    async (role, path) => {
      installAuthorizationSession(role, [
        "identity.self.read",
        "estimation.client_response_tasks.read"
      ]);
      const { router } = renderApp([path]);

      expect(await screen.findByRole("heading", { name: "Access denied" })).toBeVisible();
      expect(screen.queryByRole("heading", { name: "Client responses" })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: /response$/i })).not.toBeInTheDocument();
      expect(router.state.location.pathname).toBe(path);
      expect(
        vi.mocked(globalThis.fetch).mock.calls.some(([input]) =>
          apiRequestPath(input).startsWith(
            "/api/v1/admin/estimate-client-response-tasks"
          )
        )
      ).toBe(false);
    }
  );

  it("denies direct Admin user-directory access without calling the users API", async () => {
    installAuthorizationSession("admin", [
      "identity.self.read",
      "identity.users.read"
    ]);
    const { router } = renderApp(["/admin/users"]);

    expect(await screen.findByRole("heading", { name: "Access denied" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/admin/users");
    expect(
      vi.mocked(globalThis.fetch).mock.calls.some(([input]) =>
        apiRequestPath(input).startsWith("/api/v1/admin/users")
      )
    ).toBe(false);
  });

  it.each([
    ["super_admin", "/designer", "projects.list"],
    ["admin", "/manager", "organization.team.read"]
  ] as const)(
    "denies %s entry to the personal presentation route %s despite read permission",
    async (role, path, permission) => {
      installAuthorizationSession(role, ["identity.self.read", permission]);
      const { router } = renderApp([path]);

      expect(
        await screen.findByRole("heading", { name: "Access denied" })
      ).toBeVisible();
      expect(screen.queryByRole("link", { name: "Request access" })).not.toBeInTheDocument();
      expect(router.state.location.pathname).toBe(path);
    }
  );

  it("renders a generic denial in place when a registered permission is missing", async () => {
    installAuthorizationSession("designer", ["identity.self.read"]);
    const { router } = renderApp(["/designer"]);

    expect(
      await screen.findByRole("heading", { name: "Access denied" })
    ).toBeVisible();
    expect(screen.queryByRole("link", { name: "Request access" })).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/designer");
  });

  it("denies the procurement project page to a role outside its presentation", async () => {
    installAuthorizationSession("finance_head", [
      "identity.self.read",
      "finance.bucket.read"
    ]);
    const { router } = renderApp(["/procurement/projects/project-1"]);

    expect(
      await screen.findByRole("heading", { name: "Access denied" })
    ).toBeVisible();
    expect(router.state.location.pathname).toBe("/procurement/projects/project-1");
  });

  it.each(["super_admin", "admin", "finance_head"] as const)("denies personal Procurement requests to %s even with directory read permission", async role => {
    installAuthorizationSession(role, ["identity.self.read", "procurement.vendor_directory.read"]);
    renderApp(["/procurement/requests"]);
    expect(await screen.findByRole("heading", { name: "Access denied" })).toBeVisible();
    expect(vi.mocked(globalThis.fetch).mock.calls.some(([input]) => apiRequestPath(input).startsWith("/api/v1/procurement/vendor-basket-requests/mine"))).toBe(false);
  });

  it("does not fetch personal basket requests when Procurement loses directory read permission", async () => {
    installAuthorizationSession("procurement", ["identity.self.read"]);
    renderApp(["/procurement/requests"]);
    expect(await screen.findByRole("heading", { name: "Access denied" })).toBeVisible();
    expect(vi.mocked(globalThis.fetch).mock.calls.some(([input]) => apiRequestPath(input).startsWith("/api/v1/procurement/vendor-basket-requests/mine"))).toBe(false);
  });

  it("keeps an unknown route as Not Found without request context", async () => {
    installAuthorizationSession("designer", ["identity.self.read"]);
    const { router } = renderApp(["/not-a-registered-page"]);

    expect(
      await screen.findByRole("heading", { name: "Page not found" })
    ).toBeVisible();
    expect(screen.queryByRole("link", { name: "Request access" })).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/not-a-registered-page");
  });
});

describe("protected role routing", () => {
  it("focuses invitation-only signup guidance after PUSH navigation from login", async () => {
    const user = userEvent.setup();
    renderApp(["/login"]);

    await user.click(
      await screen.findByRole("link", { name: "Join with an invitation" })
    );

    const heading = await screen.findByRole("heading", {
      level: 1,
      name: "Join through your project invitation"
    });
    expect(heading).toHaveFocus();
    expect(heading).toHaveAttribute("tabindex", "-1");
  });

  it("returns invitation-only signup visitors to sign-in without creating an account", async () => {
    const request = vi.spyOn(globalThis, "fetch");
    const { container, router } = renderApp(["/signup"]);

    expect(screen.getByRole("heading", {
      level: 1,
      name: "Join through your project invitation"
    })).toBeVisible();
    expect(screen.getByText(/Open that invitation to create your account/)).toBeVisible();
    expect(container.querySelector("form")).not.toBeInTheDocument();
    expect(container.querySelector("input")).not.toBeInTheDocument();
    expect(tokenStorage.get()).toBeNull();

    await userEvent.click(screen.getByRole("link", { name: "Sign in" }));

    const heading = await screen.findByRole("heading", {
      level: 1,
      name: "From first sketch to final handoff."
    });
    expect(router.state.location.pathname).toBe("/login");
    expect(heading).toBeVisible();
    expect(screen.getByLabelText("Email address")).toHaveFocus();
    expect(request.mock.calls.filter(
      ([input]) => apiRequestPath(input) === "/api/v1/auth/client-signup"
    )).toHaveLength(0);
    expect(tokenStorage.get()).toBeNull();
  });

  it.each([
    ["an unmarked POP entry", "/signup"],
    [
      "a stale marked POP entry",
      { pathname: "/signup", state: { signupRouteFocus: true } }
    ]
  ] as const)("keeps a restore-driven authenticated signup redirect unmarked from %s", async (_case, entry) => {
    const client = {
      id: "client-priya",
      name: "Priya Shah",
      email: "priya@example.com",
      role: "client" as const
    };
    tokenStorage.set("restored-client-token");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = apiRequestPath(input);
      if (url === "/api/v1/auth/me") return Response.json({ data: client });
      if (url === "/api/v1/auth/authorization") {
        return Response.json({ data: authorizationFor(client.role) });
      }
      if (url === "/api/v1/client/latest-approved-versions") {
        return Response.json({ data: [] });
      }
      if (url.startsWith("/api/v1/client/project-summaries")) {
        return Response.json({
          data: {
            items: [],
            pagination: { limit: 100, offset: 0, total: 0, hasMore: false }
          }
        });
      }
      if (url === "/api/v1/client/estimates") {
        return Response.json({ data: [] });
      }
      throw new Error(`Unhandled request: ${url}`);
    });
    const { router } = renderApp([entry]);

    const heading = await screen.findByRole("heading", {
      name: "Your design plans"
    });
    expect(router.state.location.state).toBeNull();
    expect(heading).not.toHaveFocus();
  });

  it("lets a safe captured login return win through marked replace navigation", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = apiRequestPath(input);
      if (url === "/api/v1/auth/login") {
        return Response.json({
          data: { token: "designer-token", user: designer }
        });
      }
      if (url === "/api/v1/auth/authorization") {
        return Response.json({ data: authorizationFor(designer.role) });
      }
      if (url === "/api/v1/projects/project-return") {
        return Response.json({
          data: {
            id: "project-return",
            name: "Captured return project",
            clientId: "client-1",
            initiatingDesignerId: designer.id,
            assignedDesignerIds: [designer.id],
            managerId: "manager-1",
            status: "active",
            location: "Bengaluru",
            plannedStartAt: "2026-06-01T00:00:00.000Z",
            plannedEndAt: "2026-09-30T00:00:00.000Z",
            actualStartAt: null,
            actualEndAt: null,
            createdAt: "2026-05-01T00:00:00.000Z",
            updatedAt: "2026-07-01T00:00:00.000Z",
            floors: []
          }
        });
      }
      if (url.startsWith("/api/v1/projects/project-return/design-versions?")) {
        return Response.json({
          data: {
            items: [],
            pagination: { limit: 100, offset: 0, total: 0, hasMore: false }
          }
        });
      }
      throw new Error(`Unhandled request: ${url}`);
    });
    const { router } = renderApp(["/designer/projects/project-return"]);
    await screen.findByRole("heading", { name: "Welcome to Lisno" });

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "ananya@lisno.example" }
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "router-test-password" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    const heading = await screen.findByRole("heading", {
      name: "Captured return project"
    });
    expect(router.state.location.pathname).toBe(
      "/designer/projects/project-return"
    );
    expect(heading).toHaveFocus();
  });

  it("opens the estimator sales workspace for an estimator sales session", async () => {
    tokenStorage.set("sales-token");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = apiRequestPath(input);
      if (url === "/api/v1/auth/me") return Response.json({ data: estimatorSales });
      if (url === "/api/v1/auth/authorization") return Response.json({ data: authorizationFor(estimatorSales.role) });
      if (url.startsWith("/api/v1/leads?")) return Response.json({ data: { items: [], pagination: { limit: 20, offset: 0, total: 0, hasMore: false } } });
      throw new Error(`Unhandled request: ${url}`);
    });

    const { router } = renderApp(["/estimator-sales"]);
    expect(await screen.findByRole("heading", { name: "Lead workspace" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/estimator-sales");
  });

  it("opens estimate configuration from a lead-scoped estimator route", async () => {
    tokenStorage.set("sales-token");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = apiRequestPath(input);
      if (url === "/api/v1/auth/me") return Response.json({ data: estimatorSales });
      if (url === "/api/v1/auth/authorization") return Response.json({ data: authorizationFor(estimatorSales.role) });
      if (url === "/api/v1/leads/lead-1") return Response.json({ data: { id: "lead-1", ownerId: "user-estimator-sales", clientName: "Test User", clientEmail: "test@example.com", clientMobile: "8500098088", projectName: "Test project", location: "Bangalore", propertyType: "2BHK", budgetMin: 1000000, budgetMax: 1500000, source: "Walk-in", stage: "estimate_in_progress", nextAction: "estimate", nextActionAt: "2026-07-29T10:00:00.000Z", builder: null, areaSqft: null, targetHandoverAt: null, notes: null, latestActivityAt: null, createdAt: "2026-07-29T10:00:00.000Z", updatedAt: "2026-07-29T10:00:00.000Z" } });
      if (url === "/api/v1/leads/lead-1/estimate") return Response.json({ data: null });
      if (url.startsWith("/api/v1/estimation/catalogue?")) return Response.json({ data: estimatorCatalogue });
      throw new Error(`Unhandled request: ${url}`);
    });

    const { router } = renderApp(["/estimator-sales/leads/lead-1/estimate"]);

    expect(await screen.findByRole("heading", { name: /configure estimate/i })).toBeVisible();
    expect(router.state.location.pathname).toBe("/estimator-sales/leads/lead-1/estimate");
  });

  it("continues from configured rooms to estimate item selection", async () => {
    tokenStorage.set("sales-token");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = apiRequestPath(input);
      if (url === "/api/v1/auth/me") return Response.json({ data: estimatorSales });
      if (url === "/api/v1/auth/authorization") return Response.json({ data: authorizationFor(estimatorSales.role) });
      if (url === "/api/v1/leads/lead-1") return Response.json({ data: { id: "lead-1", ownerId: "user-estimator-sales", clientName: "Test User", clientEmail: "test@example.com", clientMobile: "8500098088", projectName: "Test project", location: "Bangalore", propertyType: "2BHK", budgetMin: 1000000, budgetMax: 1500000, source: "Walk-in", stage: "estimate_in_progress", nextAction: "estimate", nextActionAt: "2026-07-29T10:00:00.000Z", builder: null, areaSqft: null, targetHandoverAt: null, notes: null, latestActivityAt: null, createdAt: "2026-07-29T10:00:00.000Z", updatedAt: "2026-07-29T10:00:00.000Z" } });
      if (url === "/api/v1/leads/lead-1/estimate") return Response.json({ data: null });
      if (url.startsWith("/api/v1/estimation/catalogue?")) return Response.json({ data: estimatorCatalogue });
      throw new Error(`Unhandled request: ${url}`);
    });
    const user = userEvent.setup();
    renderApp(["/estimator-sales/leads/lead-1/estimate"]);
    await user.click(await screen.findByRole("button", { name: "Select rooms" }));
    await user.click(screen.getByRole("checkbox", { name: "Bedroom 1" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(await screen.findByRole("button", { name: "Add Joinery" }));
    await user.click(screen.getByRole("button", { name: /continue to item selection/i }));
    expect(await screen.findByRole("region", { name: /Estimate items/i })).toBeVisible();
    expect(screen.getByText("Wardrobe carcass")).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /Wardrobe carcass/ })).toBeEnabled();
  });

  it("restores saved rooms and selected estimate items when an estimator reopens an estimate", async () => {
    tokenStorage.set("sales-token");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = apiRequestPath(input);
      if (url === "/api/v1/auth/me") return Response.json({ data: estimatorSales });
      if (url === "/api/v1/auth/authorization") return Response.json({ data: authorizationFor(estimatorSales.role) });
      if (url === "/api/v1/leads/lead-1") return Response.json({ data: { id: "lead-1", ownerId: "user-estimator-sales", clientName: "Test User", clientEmail: "test@example.com", clientMobile: "8500098088", projectName: "Test project", location: "Bangalore", propertyType: "2BHK", budgetMin: 1000000, budgetMax: 1500000, source: "Walk-in", stage: "estimate_in_progress", nextAction: "estimate", nextActionAt: "2026-07-29T10:00:00.000Z", builder: null, areaSqft: null, targetHandoverAt: null, notes: null, latestActivityAt: null, createdAt: "2026-07-29T10:00:00.000Z", updatedAt: "2026-07-29T10:00:00.000Z" } });
      if (url === "/api/v1/leads/lead-1/estimate") return Response.json({ data: {
        id: "estimate-1", status: "draft", approvalRequired: false, propertyType: "2BHK",
        rooms: [{ id: "master-1", typeId: "master", label: "Master Bedroom", icon: "🛏️", sqft: 200, length: 10, width: 20 }],
        scopes: ["FC"],
        lineItems: [{ catalogueId: "FC01", roomName: "Master Bedroom", specification: "plain_gyp", unit: "sqft", rate: 95, quantity: 200, included: true }],
        subtotal: 19000, gst: 3420, total: 22420
      } });
      throw new Error(`Unhandled request: ${url}`);
    });

    renderApp(["/estimator-sales/leads/lead-1/estimate"]);

    expect(await screen.findByRole("region", { name: "Earlier catalogue items" })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /FC01/i })).toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Summary" }));
    expect(screen.getByRole("heading", { name: "Estimate summary" })).toBeVisible();
    expect(within(screen.getByText("Total payable (incl. GST)")).getByText("₹22,420")).toBeVisible();
  });

  it("restores a persisted token through /auth/me before showing the role home", async () => {
    tokenStorage.set("restored-token");
    installDesignerApi((input, init) => {
      expect(apiRequestPath(input)).toBe("/api/v1/auth/me");
      expect(new Headers(init?.headers).get("authorization")).toBe(
        "Bearer restored-token"
      );
      expect(init?.signal).toBeInstanceOf(AbortSignal);
    });

    const { router } = renderApp(["/designer"]);

    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1, name: "Opening your workspace" })
    ).toBeVisible();
    expect(
      within(document.querySelector("main#main-content")!).getByRole("status", {
        name: "Content status"
      })
    ).toHaveTextContent("Restoring your session");
    expect(
      await screen.findByRole("heading", { name: "Design workspace" })
    ).toBeVisible();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(router.state.location.pathname).toBe("/designer");
  });

  it.each([
    ["/login", "Welcome back"],
    ["/signup", "Create your client account"],
    ["/", "Opening your workspace"],
    ["/missing-route", "Opening your workspace"]
  ])("retains the %s page heading while restoring a session", (path, heading) => {
    tokenStorage.set("pending-token");
    vi.spyOn(globalThis, "fetch").mockImplementation(
      () => new Promise<Response>(() => undefined)
    );

    renderApp([path]);

    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    expect(
      within(document.querySelector("main#main-content")!).getByRole("status", {
        name: "Content status"
      })
    ).toHaveTextContent("Restoring your session");
  });

  it("keeps a valid token and stable page shell when protected restoration can be retried", async () => {
    tokenStorage.set("still-valid-token");
    const restoreRequest = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json(
        { error: { code: "SERVER_ERROR", message: "Please try again." } },
        { status: 500 }
      )
    );

    renderApp(["/designer"]);

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Opening your workspace"
      })
    ).toBeVisible();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We couldn't restore your session."
    );
    expect(tokenStorage.get()).toBe("still-valid-token");

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(
        restoreRequest.mock.calls.filter(
          ([input]) => apiRequestPath(input) === "/api/v1/auth/me"
        )
      ).toHaveLength(2)
    );
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(tokenStorage.get()).toBe("still-valid-token");
  });

  it.each([
    ["/login", "From first sketch to final handoff."],
    ["/signup", "Join through your project invitation"],
    ["/", "From first sketch to final handoff."],
    ["/missing-route", "From first sketch to final handoff."]
  ])("settles %s with one main and one page heading", async (path, heading) => {
    renderApp([path]);

    expect(
      await screen.findByRole("heading", { level: 1, name: heading })
    ).toBeVisible();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("clears an expired restored session and redirects to login", async () => {
    tokenStorage.set("expired-token");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json(
        {
          error: {
            code: "TOKEN_EXPIRED",
            message: "Authentication token has expired."
          }
        },
        { status: 401 }
      )
    );

    const { router } = renderApp(["/designer"]);

    expect(
      await screen.findByRole("heading", { name: "Welcome to Lisno" })
    ).toBeVisible();
    expect(router.state.location.pathname).toBe("/login");
    expect(tokenStorage.get()).toBeNull();
    expect(screen.queryByText("Your session expired. Sign in again.")).not.toBeInTheDocument();
  });

  it("replaces protected content with persistent login guidance after a mid-session 401", async () => {
    tokenStorage.set("valid-token");
    installDesignerApi();
    const { router } = renderApp(["/designer"]);
    await screen.findByRole("heading", { name: "Design workspace" });

    tokenStorage.clear();
    window.dispatchEvent(
      new CustomEvent("lisno:unauthorized", {
        detail: { token: "valid-token" }
      })
    );

    expect(await screen.findByRole("heading", { name: "Welcome to Lisno" })).toBeVisible();
    expect(screen.getByText("Your session expired. Sign in again.")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Design workspace" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(router.state.location.pathname).toBe("/login");
  });

  it("denies a valid designer another role's presentation without destroying the session", async () => {
    tokenStorage.set("valid-token");
    installDesignerApi();

    const { router } = renderApp(["/manager"]);

    expect(await screen.findByRole("heading", { name: "Access denied" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/manager");
    expect(tokenStorage.get()).toBe("valid-token");
    expect(screen.queryByRole("heading", { name: "Team delivery pulse" })).not.toBeInTheDocument();
  });

  it("redirects an authenticated root entry to the role home", async () => {
    tokenStorage.set("valid-token");
    installDesignerApi();

    const { router } = renderApp(["/"]);

    expect(await screen.findByRole("heading", { name: "Design workspace" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/designer");
  });

  it("keeps an authenticated wildcard entry as Not Found", async () => {
    tokenStorage.set("valid-token");
    installDesignerApi();

    const { router } = renderApp(["/missing-route"]);

    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Request access" })).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/missing-route");
  });

  it("unmounts the protected shell while one full-page signing-out state owns progress", async () => {
    tokenStorage.set("valid-token");
    installDesignerApi();
    const cleanupGate = deferred();
    const { queryClient, router } = renderApp(["/designer"]);
    await screen.findByRole("heading", { name: "Design workspace" });
    vi.spyOn(queryClient, "cancelQueries").mockImplementation(async () => {
      await cleanupGate.promise;
    });

    await userEvent.click(screen.getByRole("button", { name: designer.name }));
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Primary navigation" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getAllByRole("status", { name: "Content status" })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Signing out" })).toBeVisible();
    expect(screen.getByRole("status", { name: "Content status" })).toHaveTextContent(
      "Signing out…"
    );
    expect(router.state.location.pathname).toBe("/designer");

    cleanupGate.resolve();
    expect(await screen.findByRole("heading", { name: "Welcome to Lisno" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/login");
  });

  it("logs out, clears the token, and returns to login", async () => {
    tokenStorage.set("valid-token");
    installDesignerApi();
    const { router } = renderApp(["/designer"]);
    await screen.findByRole("heading", { name: "Design workspace" });

    await userEvent.click(screen.getByRole("button", { name: designer.name }));
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(await screen.findByRole("heading", { name: "Welcome to Lisno" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/login");
    expect(tokenStorage.get()).toBeNull();
  });

  it("opens an accessible mobile drawer, wraps focus in both directions, and closes on Escape", async () => {
    tokenStorage.set("valid-token");
    installDesignerApi();
    renderApp(["/designer"]);
    await screen.findByRole("heading", { name: "Design workspace" });

    const trigger = screen.getByRole("button", { name: "Open navigation" });
    expect(trigger).toHaveAttribute("aria-controls", "mobile-navigation");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(trigger);

    const drawer = screen.getByRole("dialog", { name: "Navigation" });
    expect(drawer).toBeVisible();
    expect(drawer).toHaveAttribute("id", "mobile-navigation");
    expect(drawer).toHaveAttribute("aria-modal", "true");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    await waitFor(() =>
      expect(within(drawer).getByRole("link", { name: "Workspace" })).toHaveFocus()
    );

    const closeButton = within(drawer).getByRole("button", {
      name: "Close navigation"
    });
    const lastNavigationLink = within(drawer).getAllByRole("link").at(-1)!;
    closeButton.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(lastNavigationLink).toHaveFocus();

    lastNavigationLink.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(closeButton).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Navigation" })).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });
});
