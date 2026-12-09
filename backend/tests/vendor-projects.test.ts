import { describe, expect, it } from "vitest";
import { executionDetailQuerySchema, vendorProjectsQuerySchema, vendorProjectWorkQuerySchema } from "../src/domain/vendor-execution.js";
import { HUMAN_JWT_OPERATION_LIST } from "../src/domain/route-operations.js";
import { EXECUTION_RESPONSES, EXECUTION_QUERIES, EXECUTION_SCHEMAS } from "../src/openapi/vendor-execution.js";

describe("vendor project read contracts", () => {
 it("bounds literal project queries and rejects vendor scope overrides", () => {
  expect(vendorProjectsQuerySchema.parse({})).toEqual({ activity: "all", limit: 20, offset: 0 });
  expect(vendorProjectsQuerySchema.parse({ q: "  [Oak]  " }).q).toBe("[Oak]");
  for (const value of [{ vendorId: "other" }, { q: "x".repeat(201) }, { limit: 101 }, { offset: -1 }]) expect(vendorProjectsQuerySchema.safeParse(value).success).toBe(false);
  expect(vendorProjectWorkQuerySchema.safeParse({ vendorId: "other" }).success).toBe(false);
  expect(vendorProjectWorkQuerySchema.parse({ sort: "due_asc", q: "Room" })).toMatchObject({ sort: "due_asc", q: "Room" });
 });
 it("validates optional project context without changing omitted context", () => {
  expect(executionDetailQuerySchema.parse({})).toEqual({});
  expect(executionDetailQuerySchema.parse({ projectId: "project-a" })).toEqual({ projectId: "project-a" });
  expect(executionDetailQuerySchema.safeParse({ projectId: "" }).success).toBe(false);
  expect(executionDetailQuerySchema.safeParse({ vendorId: "other" }).success).toBe(false);
 });
 it("registers vendor-only read operations without a new permission grant", () => {
  for (const key of ["GET /vendor/projects", "GET /vendor/projects/:projectId"]) {
   expect(HUMAN_JWT_OPERATION_LIST.find(row => row.key === key)).toMatchObject({ permission: "execution.tracker.read", operationClass: "read", superAdminBehavior: "deny_personal" });
  }
 });
 it("documents only vendor project projections and contextual detail", () => {
  expect(EXECUTION_RESPONSES["GET /vendor/projects"]).toBe("VendorProjectsPage");
  expect(Object.keys(EXECUTION_SCHEMAS.VendorProjectDetail.properties).sort()).toEqual(["items", "limit", "offset", "project", "total"]);
  expect(EXECUTION_QUERIES["GET /vendor/projects/:projectId"]?.some(query => query.name === "vendorId")).toBe(false);
  expect(EXECUTION_QUERIES["GET /execution/work/:assignmentId"]?.[0]?.name).toBe("projectId");
 });
});
