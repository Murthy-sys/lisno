import { describe, expect, it } from "vitest";
import { openApiDocument } from "../src/openapi.js";
import { HUMAN_JWT_OPERATION_LIST } from "../src/domain/route-operations.js";
import { procurementNotificationLink } from "../src/domain/procurement-lifecycle-notifications.js";

describe("Inspection follow-up API contract", () => {
  it("links each recipient to the exact Main Line inspection destination", () => {
    const scope = { scopeId: "scope-two", basketId: "basket-painting", taskId: "task-two", scheduleId: "schedule-two" };
    const procurement = new URL(procurementNotificationLink("procurement", "project-a", "progress", scope.scopeId, scope), "https://local.invalid");
    expect(procurement.searchParams.get("basket")).toBe(scope.basketId);
    expect(procurement.searchParams.get("scope")).toBe(scope.scopeId);
    const admin = new URL(procurementNotificationLink("super_admin", "project-a", "progress", scope.scopeId, scope), "https://local.invalid");
    expect(admin.searchParams.get("inspectionScope")).toBe(scope.scopeId);
    for (const role of ["site_manager", "designer"]) {
      const inspector = new URL(procurementNotificationLink(role, "project-a", "progress", scope.scopeId, scope), "https://local.invalid");
      expect(inspector.pathname).toBe("/projects/project-a/inspections");
      expect(inspector.searchParams.get("inspectionTask")).toBe(scope.taskId);
    }
  });
  it("documents the narrow inspector and Procurement commands with matching operation permissions", () => {
    const paths = openApiDocument.paths as Record<string, any>;
    for (const suffix of ["", "/inspections"]) {
      const operation = paths[`/inspector/projects/{projectId}/procurement-lifecycle${suffix}`]?.get;
      expect(operation).toBeDefined();
      expect(operation.parameters).toContainEqual(expect.objectContaining({ in: "query", name: "scopeId", required: true }));
    }
    expect(paths["/inspector/inspection-tasks"]?.get).toBeDefined();
    for (const action of ["remind", "escalate", "reassign"]) {
      const route = `/procurement/projects/:projectId/lifecycle/inspection-schedule/${action}`;
      expect(HUMAN_JWT_OPERATION_LIST.find(row => row.key === `POST ${route}`)?.permission).toBe("procurement.lifecycle.inspect");
      expect(paths[route.replace(":projectId", "{projectId}")]?.post.requestBody.content["application/json"].schema)
        .toEqual({ $ref: "#/components/schemas/ProcurementInspectionFollowupCommand" });
    }
  });
});
