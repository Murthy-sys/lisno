import type { ClientSession } from "mongoose";
import { describe, expect, it, vi } from "vitest";

import {
  PERMISSION_CODES,
  PROJECT_MODULES,
  REQUESTABLE_MODULES_BY_ROLE,
  ROLE_PERMISSIONS,
  hasPermission,
  roleMayRequestModule
} from "../src/domain/authorization.js";
import {
  AI_ESTIMATOR_KNOWLEDGE_AUDIT_ACTIONS,
  AUDIT_ACTIONS,
  EXISTING_AUDIT_ACTIONS,
  PROCUREMENT_AUDIT_ACTIONS,
  PROMPT_1_AUDIT_ACTIONS
} from "../src/domain/audit-actions.js";
import { ApiError } from "../src/middleware/errors.js";
import { ROLE_CODES, WORKER_ROLES, type Role } from "../src/domain/roles.js";
import { HUMAN_JWT_OPERATION_LIST } from "../src/domain/route-operations.js";
import {
  createAiEstimatorKnowledgeActorGuard,
  createAiEstimatorKnowledgeVendorActorGuard,
  type AiEstimatorKnowledgeActorStore
} from "../src/services/ai-estimator-knowledge-actor.js";
import type { PublicUser } from "../src/services/auth.service.js";
import { EXPECTED_HUMAN_JWT_OPERATIONS } from "./fixtures/prompt-1-route-operations.js";

const STAFF_INVITATION_PERMISSIONS = [
  "identity.user_invitations.read",
  "identity.user_invitations.create",
  "identity.user_invitations.resend",
  "identity.user_invitations.revoke"
] as const;

const ESTIMATE_CLIENT_RESPONSE_PERMISSIONS = [
  "estimation.client_response_tasks.read",
  "estimation.client_response_tasks.decide",
  "estimation.client_response_proof.read",
  "estimation.estimate_email.retry"
] as const;

const ESTIMATE_CLIENT_RESPONSE_ADDITIONS = {
  admin: [
    "estimation.client_response_tasks.read",
    "estimation.client_response_tasks.decide",
    "estimation.client_response_proof.read"
  ],
  super_admin: [
    "estimation.client_response_tasks.read",
    "estimation.client_response_tasks.decide",
    "estimation.client_response_proof.read",
    "estimation.estimate_email.retry"
  ],
  estimator_sales: [
    "estimation.client_response_proof.read",
    "estimation.estimate_email.retry"
  ]
} as const;

const PROJECT_WORKFLOW_PERMISSIONS = [
  "design.plan_assignment.manage",
  "design.plan_task.read",
  "design.plan.signoff",
  "design.plan_response_tasks.read",
  "design.plan_response_tasks.decide",
  "workflow.tasks.read",
  "workflow.tasks.update"
] as const;

const PROJECT_WORKFLOW_ADDITIONS = {
  super_admin: PROJECT_WORKFLOW_PERMISSIONS,
  admin: [
    "design.plan_assignment.manage",
    "design.plan_response_tasks.read",
    "design.plan_response_tasks.decide"
  ],
  designer: ["design.plan_task.read", "design.plan.signoff", "design.plan_response_tasks.read"],
  client: ["design.plan_response_tasks.read"],
  procurement: ["workflow.tasks.read", "workflow.tasks.update"],
  finance_head: ["workflow.tasks.read", "workflow.tasks.update"],
  site_manager: ["workflow.tasks.read", "workflow.tasks.update"],
  worker_electrician: ["workflow.tasks.read", "workflow.tasks.update"],
  worker_plumber: ["workflow.tasks.read", "workflow.tasks.update"],
  worker_carpenter: ["workflow.tasks.read", "workflow.tasks.update"],
  worker_painter: ["workflow.tasks.read", "workflow.tasks.update"],
  worker_civil: ["workflow.tasks.read", "workflow.tasks.update"],
  worker_other: ["workflow.tasks.read", "workflow.tasks.update"]
} as const;

const PROJECT_FINANCE_PERMISSIONS = [
  "finance.bucket.read",
  "finance.entry.read",
  "finance.entry.create"
] as const;

const MATERIAL_ENGINE_ADMIN_PERMISSIONS = [
  "procurement.material_configuration.specifications.manage",
  "procurement.material_configuration.consumption.manage",
  "procurement.material_configuration.vendor_prices.manage"
] as const;

const MATERIAL_WORKBOOK_PERMISSIONS = [
  "procurement.material_configuration.workbook.preview",
  "procurement.material_configuration.workbook.apply",
  "procurement.material_configuration.workbook.export"
] as const;

const PROCUREMENT_PERMISSIONS = [
  "procurement.dashboard.read",
  "procurement.workspace.read",
  "procurement.expense.create",
  "procurement.document.read"
] as const;

const VENDOR_DIRECTORY_PERMISSIONS = [
  "procurement.vendor_directory.read",
  "procurement.vendor_directory.create",
  "procurement.vendor_directory.update",
  "procurement.vendor_directory.lifecycle",
  "procurement.vendor_classification.create",
      "procurement.vendor_basket_proposal.read",
      "procurement.vendor_basket_proposal.create",
      "procurement.vendor_basket_proposal.update",
      "procurement.vendor_basket_proposal.submit",
  "procurement.vendor_allocation_baseline.correct"
] as const;
const VENDOR_KPI_PERMISSIONS = ["procurement.vendor_kpi.read", "procurement.vendor_kpi.rate", "procurement.vendor_kpi.request"] as const;
const VENDOR_INDUCTION_PERMISSIONS = ["procurement.vendor_induction.read", "procurement.vendor_induction.manage",
  "procurement.vendor_induction.request", "procurement.vendor_induction.review"] as const;
const PROCUREMENT_FULFILLMENT_PERMISSIONS = [
  "procurement.purchase_orders.read", "procurement.purchase_orders.manage", "procurement.purchase_orders.approve",
  "procurement.vendor_work.read", "procurement.vendor_work.update", "procurement.vendor_work.media.read", "procurement.vendor_work.media.upload",
  "procurement.client_work.read", "procurement.client_work.decide", "procurement.progress.read", "procurement.site_completion.manage", "procurement.project_completion.decide"
] as const;

const AI_ESTIMATOR_KNOWLEDGE_PERMISSIONS = [
  "ai_estimator_knowledge.configuration.read",
  "ai_estimator_knowledge.configuration.create",
  "ai_estimator_knowledge.configuration.update",
  "ai_estimator_knowledge.configuration.lifecycle",
  "ai_estimator_knowledge.context.read"
] as const;

const COMMON_ROWS = [1, 85] as const;
const ADDITIONAL_ROWS = {
  admin: [2, 5, 86, 87, 91, 92, 93],
  estimator_sales: [2, 5, ...range(41, 45), ...range(49, 53), ...range(61, 76), 81],
  designer: [2, ...range(5, 10), 12, ...range(16, 18), 20, 22, 23, ...range(25, 27), ...range(29, 35), 38, 39, ...range(40, 45), ...range(49, 53), ...range(61, 65), 88, 89, 90],
  design_manager: [2, 5, 9, 11, 13, ...range(16, 23), ...range(26, 29), 38, 39, ...range(61, 65), ...range(77, 79)],
  design_head: [2, 5, 9, 11, ...range(14, 23), ...range(26, 29), 38, 39, ...range(61, 65)],
  client: [2, 3, 5, 24, ...range(26, 27), 29, ...range(36, 39), ...range(45, 48), ...range(54, 60), ...range(82, 84)],
  procurement: [2, 5, 17, 18, 88, 89, 90],
  program_manager: [2, 5],
  finance_head: [17, 18, 88, 89, 90],
  site_manager: [17, 18, 88, 89, 90],
  worker_electrician: [17, 18],
  worker_plumber: [17, 18],
  worker_carpenter: [17, 18],
  worker_painter: [17, 18],
  worker_civil: [17, 18],
  worker_other: [17, 18],
  vendor: []
} as const satisfies Record<Exclude<Role, "super_admin">, readonly number[]>;

function range(start: number, end: number): number[] {
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

function permissionsForRows(rows: readonly number[]): string[] {
  const selectedRows = new Set(rows);
  return [...new Set(
    EXPECTED_HUMAN_JWT_OPERATIONS
      .filter((_operation, index) => selectedRows.has(index + 1))
      .map(({ permission }) => permission)
  )];
}

describe("authorization policy", () => {
  it.each(["procurement", "site_manager"] as const)("grants %s only generic project observer permissions", role => {
    for (const permission of ["projects.list", "projects.read", "projects.design_workflow.read"] as const) {
      expect(hasPermission(role, permission)).toBe(true);
    }
    for (const permission of ["projects.floor.create", "projects.stage.create", "projects.task.create",
      "projects.design_workflow.act", "projects.design_workflow.payments.read", "design.version.upload"] as const) {
      expect(hasPermission(role, permission)).toBe(false);
    }
  });

  it("limits personal inspector operations to assigned PM/Designer permissions", () => {
    for (const role of ROLE_CODES.filter(role => role !== "super_admin")) {
      expect(hasPermission(role, "inspection.tasks.read"), role).toBe(role === "site_manager" || role === "designer");
      expect(hasPermission(role, "inspection.tasks.record"), role).toBe(role === "site_manager" || role === "designer");
    }
    expect(hasPermission("designer", "execution.verify")).toBe(false);
    expect(hasPermission("designer", "pm.quality.manage")).toBe(false);
    expect(hasPermission("designer", "procurement.lifecycle.inspect")).toBe(false);
    for (const operation of HUMAN_JWT_OPERATION_LIST.filter(row => row.key.includes("/inspector/"))) {
      expect(operation.superAdminBehavior).toBe("deny_personal");
      expect(["inspection.tasks.read", "inspection.tasks.record"]).toContain(operation.permission);
    }
  });
  it("contains exactly the six project module codes", () => {
    expect(PROJECT_MODULES).toEqual([
      "projects", "design", "estimation", "procurement", "finance", "execution"
    ]);
  });

  it("allows only the four approved requestable pairs", () => {
    expect(Object.entries(REQUESTABLE_MODULES_BY_ROLE).filter(([, modules]) => modules.length > 0)).toEqual([
      ["designer", ["design"]],
      ["procurement", ["procurement"]],
      ["finance_head", ["finance"]],
      ["site_manager", ["execution"]]
    ]);
    expect(roleMayRequestModule("designer", "design")).toBe(true);
    expect(roleMayRequestModule("designer", "finance")).toBe(false);
    expect(roleMayRequestModule("root", "design")).toBe(false);
  });

  it("defaults unknown roles and permissions to deny", () => {
    expect(hasPermission("root", "projects.read")).toBe(false);
    expect(hasPermission("designer", "projects.destroy")).toBe(false);
  });

  it("reserves estimate design-plan upload creation for Designers while preserving Estimator review access", () => {
    expect(hasPermission("designer", "projects.create")).toBe(false);
    expect(hasPermission("designer", "estimation.review_queue.read")).toBe(false);
    expect(hasPermission("designer", "estimation.designer_assignment.decision")).toBe(false);
    expect(hasPermission("estimator_sales", "estimation.design_upload.create")).toBe(false);
    expect(hasPermission("designer", "estimation.design_upload.create")).toBe(true);
    expect(ROLE_PERMISSIONS.estimator_sales).toEqual(expect.arrayContaining([
      "estimation.design_upload.read",
      "estimation.design_upload.retry",
      "estimation.source_page_image.read",
      "estimation.drawing.create",
      "estimation.design_revision_image.read",
      "estimation.drawing.update",
      "estimation.drawing.estimate_item.assign",
      "estimation.drawing.delete",
      "estimation.drawing.replace",
      "estimation.drawing.submit"
    ]));
  });

  it.each([
    ["worker_electrician", "finance.expense.read"],
    ["worker_plumber", "procurement.purchase_order.read"],
    ["worker_carpenter", "execution.task.self.update"],
    ["designer", "finance.expense.read"],
    ["procurement", "design.version.approve"],
    ["finance_head", "execution.task.update"],
    ["site_manager", "design.version.approve"],
    ["estimator_sales", "design.version.approve"]
  ] as const)("denies %s the unregistered or foreign action %s", (role, action) => {
    expect(hasPermission(role, action)).toBe(false);
  });

  it("grants material verification operations only to eligible project staff roles", () => {
    for (const role of ROLE_CODES) {
      const allowed = ["designer", "procurement", "site_manager", "super_admin"].includes(role);
      expect(hasPermission(role, "procurement.material_verification.read"), role).toBe(allowed);
      expect(hasPermission(role, "procurement.material_verification.record"), role).toBe(allowed);
    }
  });

  it("permits status reads for every role subject to project participant scope", () => {
    for (const role of ROLE_CODES) expect(hasPermission(role, "projects.status.read")).toBe(role !== "program_manager");
  });

  it("matches the exact role-to-operation allowlist", () => {
    for (const role of ROLE_CODES) {
      if (role === "super_admin") continue;
      if (role === "program_manager") { expect(ROLE_PERMISSIONS[role]).toEqual([]); continue; }
      const historicalPermissions = ROLE_PERMISSIONS[role].filter(
        (permission) => !permission.startsWith("procurement.material_verification.") &&
          !permission.startsWith("projects.initiation_defaults.") && !permission.startsWith("projects.client_invitation.") && !permission.startsWith("estimation.requirements.") && !permission.startsWith("estimation.tiers.") && !permission.startsWith("estimation.dimensions.") && !["identity.project_invitation.accept", "estimation.review.withdraw", "estimation.preparation.release"].includes(permission) &&
          !(role === "designer" && ["estimation.lead.read", "estimation.estimate.read", "estimation.estimate.save", "estimation.estimate.submit", "estimation.estimate.send_client"].includes(permission)) &&
          !permission.startsWith("material_signoff.") && !permission.startsWith("projects.signoff_") && permission !== "notifications.read" && !permission.startsWith("pmc.") && !permission.startsWith("vendor.payments.") && permission !== "ask_lisno.request" && !permission.startsWith("chat.") && !permission.startsWith("execution.") && !permission.startsWith("procurement.vendor_access.") &&
          permission !== "projects.design_requirements.act" &&
          permission !== "projects.status.read" &&
          !permission.startsWith("estimation.custom_costing.") && !permission.startsWith("design.custom_costing.") &&
          !permission.startsWith("design.assignment_requests.") &&
          permission !== "design.key_collection_reminders.read" &&
          !permission.startsWith("procurement.items.") && !permission.startsWith("procurement.vendors.") && !permission.startsWith("procurement.vendor_suggestions.") &&
          !VENDOR_DIRECTORY_PERMISSIONS.includes(permission as never) &&
          !VENDOR_KPI_PERMISSIONS.includes(permission as never) &&
          !VENDOR_INDUCTION_PERMISSIONS.includes(permission as never) &&
          !permission.startsWith("procurement.lifecycle.") && !permission.startsWith("procurement.payments.") && permission !== "finance.procurement_payments.manage" &&
          !permission.startsWith("pm.") && !permission.startsWith("inspection.tasks.") &&
          !permission.startsWith("estimation.quotation.") && !permission.startsWith("projects.design_team.") &&
          !PROCUREMENT_FULFILLMENT_PERMISSIONS.includes(permission as never) &&
          !["projects.procurement_identity.manage", "finance.vendor_invoice.manage", "procurement.vendor_city.manage",
            "procurement.work_order_approval.read", "procurement.work_order_approval.decide"].includes(permission) &&
          permission !== "projects.design_workflow.read" &&
          permission !== "estimation.design_upload.delete" &&
          permission !== "estimation.catalogue.read" &&
          permission !== "projects.design_workflow.act" &&
          permission !== "projects.design_workflow.payments.read" &&
          permission !== "identity.self.profile_photo.manage" &&
          !permission.startsWith("estimation.lead_floor_plan.") &&
          !permission.startsWith("sales.") &&
          !(role === "estimator_sales" && permission === "projects.initiate") &&
          !ESTIMATE_CLIENT_RESPONSE_PERMISSIONS.includes(permission as never) &&
          !PROJECT_WORKFLOW_PERMISSIONS.includes(permission as never) &&
          !PROCUREMENT_PERMISSIONS.includes(permission as never) &&
          !permission.startsWith("procurement.material_configuration.") &&
          !PROJECT_FINANCE_PERMISSIONS.includes(permission as never)
      );
      if (role === "admin") {
        expect(historicalPermissions).toEqual([
          "identity.self.read",
          "projects.list",
          "projects.read",
          "projects.initiate",
          "organization.estimators.read",
          "identity.authorization.read",
          "access_request.review.read",
          "access_request.review.decide",
          "project_access_grant.revoke"
        ]);
        continue;
      }
      expect(historicalPermissions, role).toEqual(
        [...(role === "estimator_sales" ? ["estimation.item_reviews.manage"] : []), ...permissionsForRows([...COMMON_ROWS, ...ADDITIONAL_ROWS[role]]), ...(role === "site_manager" ? ["projects.list", "projects.read"] : [])]
      );
    }
    expect(PERMISSION_CODES).toHaveLength(301);
    expect(new Set(PERMISSION_CODES).size).toBe(301);
    expect(ROLE_PERMISSIONS.super_admin).toEqual(PERMISSION_CODES);
  });

  it("keeps vendor payment checks personal to vendors", () => {
    for (const role of ROLE_CODES) {
      for (const permission of ["vendor.payments.read", "vendor.payments.request", "vendor.payments.acknowledge"] as const) {
        expect(hasPermission(role, permission)).toBe(role === "vendor" || role === "super_admin");
      }
    }
    const operations = HUMAN_JWT_OPERATION_LIST.filter(operation => operation.key.includes("/vendor/payment-checks"));
    expect(operations).toHaveLength(3);
    for (const operation of operations) {
      expect(operation.operationClass).toBe("personal");
      expect(operation.superAdminBehavior).toBe("deny_personal");
    }
    expect(AUDIT_ACTIONS).toContain("vendor_payment.acknowledged");
  });

  it("restricts custom costing requests and personal decisions to their participating roles", () => {
    for (const role of ROLE_CODES) {
      for (const permission of ["estimation.custom_costing.read", "estimation.custom_costing.manage"] as const) {
        expect(hasPermission(role, permission), `${role}: ${permission}`).toBe(
          role === "estimator_sales" || role === "designer" || role === "super_admin"
        );
      }
      for (const permission of ["design.custom_costing.read", "design.custom_costing.decide"] as const) {
        // Personal-operation middleware still denies Super Admin impersonation.
        expect(hasPermission(role, permission), `${role}: ${permission}`).toBe(role === "designer" || role === "super_admin");
      }
    }
  });

  it("restricts estimate collaboration and project invitations to their participating roles", () => {
    const grants = {
      "estimation.quotation.read": ["designer", "estimator_sales", "super_admin"],
      "estimation.quotation.edit": ["designer", "estimator_sales", "super_admin"],
      "estimation.quotation.unlock": ["designer", "estimator_sales", "super_admin"],
      "projects.design_team.read": ["designer", "super_admin"],
      "projects.design_team.manage": ["designer", "super_admin"],
      "estimation.dimensions.update": ["designer", "estimator_sales", "super_admin"],
      "estimation.tiers.read": ["designer", "estimator_sales", "super_admin"],
      "estimation.tiers.select": ["designer", "estimator_sales", "super_admin"],
      "projects.client_invitation.read": ["admin", "estimator_sales", "super_admin"],
      "projects.client_invitation.manage": ["admin", "estimator_sales", "super_admin"],
      "identity.project_invitation.accept": ["client", "super_admin"],
      "estimation.requirements.read": ["designer", "estimator_sales", "super_admin"],
      "estimation.requirements.create": ["super_admin"],
      "estimation.requirements.update": ["super_admin"],
      "estimation.requirements.resolve": ["designer", "estimator_sales", "super_admin"],
      "estimation.review.withdraw": ["designer", "estimator_sales", "super_admin"],
      "estimation.preparation.release": ["designer", "estimator_sales", "super_admin"]
    } as const;
    for (const [permission, roles] of Object.entries(grants)) for (const role of ROLE_CODES) {
      expect(hasPermission(role, permission), `${role}: ${permission}`).toBe((roles as readonly string[]).includes(role));
    }
    for (const permission of ["estimation.lead.read", "estimation.estimate.read", "estimation.estimate.save", "estimation.estimate.submit", "estimation.estimate.send_client", "estimation.catalogue.read"] as const) {
      expect(hasPermission("designer", permission), permission).toBe(true);
      expect(hasPermission("client", permission), permission).toBe(false);
    }
  });

  it("grants private Ask Lisno to Clients and denies other non-admin roles", () => {
    for (const role of ROLE_CODES.filter(role => role !== "super_admin")) {
      expect(hasPermission(role, "ask_lisno.request"), role).toBe(role === "client");
    }
    // The Super Admin permission catalogue is complete; its personal route is denied separately.
  });

  it("limits vendor login invitation management to Procurement and Super Admin", () => {
    for (const role of ROLE_CODES) {
      const allowed = role === "procurement" || role === "super_admin";
      expect(hasPermission(role, "procurement.vendor_access.read"), role).toBe(allowed);
      expect(hasPermission(role, "procurement.vendor_access.manage"), role).toBe(allowed);
    }
    expect(ROLE_PERMISSIONS.procurement.some(permission => String(permission).startsWith("identity.user_invitation"))).toBe(false);
  });

  it("grants self-scoped profile photo management to every role that can read itself", () => {
    expect(PERMISSION_CODES).toContain("identity.self.profile_photo.manage");
    for (const role of ROLE_CODES) {
      expect(hasPermission(role, "identity.self.profile_photo.manage"), role).toBe(
        hasPermission(role, "identity.self.read")
      );
      expect(hasPermission(role, "identity.self.profile_photo.manage"), role).toBe(role !== "program_manager");
    }
  });

  it("gives every role scoped chat operations and restricts participant management", () => {
    for (const role of ROLE_CODES) {
      for (const permission of ["chat.read", "chat.send", "chat.issue", "chat.read_state"] as const) {
        expect(hasPermission(role, permission), `${role} ${permission}`).toBe(role !== "vendor" && role !== "program_manager");
      }
      expect(hasPermission(role, "chat.participants.manage"), role).toBe(["admin", "super_admin"].includes(role));
    }
  });

  it("keeps work-order authority scoped to the new approver role and assigned staff roles", () => {
    for (const role of ROLE_CODES) {
      expect(hasPermission(role, "projects.procurement_identity.manage"), role).toBe(["admin", "super_admin"].includes(role));
      expect(hasPermission(role, "procurement.vendor_city.manage"), role).toBe(["procurement", "super_admin"].includes(role));
      expect(hasPermission(role, "finance.vendor_invoice.manage"), role).toBe(["finance_head", "super_admin"].includes(role));
      for (const permission of ["procurement.work_order_approval.read", "procurement.work_order_approval.decide"] as const)
        expect(hasPermission(role, permission), `${role} ${permission}`).toBe(
          ["site_manager", "designer", "procurement", "finance_head", "super_admin"].includes(role));
    }
    expect(hasPermission("program_manager", "projects.list")).toBe(false);
    expect(hasPermission("program_manager", "projects.read")).toBe(false);
  });

  it("restricts reusable Quality Control option creation to Super Admin", () => {
    const permission = "ai_estimator_knowledge.quality_control_options.create" as const;
    expect(PERMISSION_CODES).toContain(permission);
    for (const role of ROLE_CODES) {
      expect(hasPermission(role, permission), role).toBe(role === "super_admin");
    }
  });

  it("restricts default reads to current initiators and default writes to Super Admin", () => {
    for (const role of ROLE_CODES) {
      expect(hasPermission(role, "projects.initiation_defaults.read"), role).toBe(["admin", "super_admin", "estimator_sales"].includes(role));
      expect(hasPermission(role, "projects.initiation_defaults.manage"), role).toBe(role === "super_admin");
    }
  });

  it("allows project initiation only for Sales, Sales Manager, and Super Admin without giving Sales client decisions", () => {
    for (const role of ROLE_CODES) {
      expect(hasPermission(role, "projects.initiate"), role).toBe(
        ["estimator_sales", "admin", "super_admin"].includes(role)
      );
    }
    expect(hasPermission("estimator_sales", "estimation.client_response_tasks.decide")).toBe(false);
    expect(hasPermission("estimator_sales", "design.plan_response_tasks.decide")).toBe(false);
  });

  it("adds the six project-workflow permissions to exactly the participating roles", () => {
    expect(
      PERMISSION_CODES.filter((permission) =>
        PROJECT_WORKFLOW_PERMISSIONS.includes(permission as never)
      )
    ).toEqual(PROJECT_WORKFLOW_PERMISSIONS);

    for (const role of ROLE_CODES) {
      const expected = role in PROJECT_WORKFLOW_ADDITIONS
        ? PROJECT_WORKFLOW_ADDITIONS[
            role as keyof typeof PROJECT_WORKFLOW_ADDITIONS
          ]
        : [];
      expect(
        ROLE_PERMISSIONS[role].filter((permission) =>
          PROJECT_WORKFLOW_PERMISSIONS.includes(permission as never)
        ),
        role
      ).toEqual(expected);
      for (const permission of PROJECT_WORKFLOW_PERMISSIONS) {
        expect(hasPermission(role, permission), `${role} ${permission}`).toBe(
          expected.includes(permission as never)
        );
      }
    }
  });

  it("adds the four estimate-client-response permissions to exactly the approved roles", () => {
    expect(
      PERMISSION_CODES.filter((permission) =>
        ESTIMATE_CLIENT_RESPONSE_PERMISSIONS.includes(permission as never)
      )
    ).toEqual(ESTIMATE_CLIENT_RESPONSE_PERMISSIONS);

    for (const role of ROLE_CODES) {
      const expected = role in ESTIMATE_CLIENT_RESPONSE_ADDITIONS
        ? ESTIMATE_CLIENT_RESPONSE_ADDITIONS[
            role as keyof typeof ESTIMATE_CLIENT_RESPONSE_ADDITIONS
          ]
        : [];
      expect(
        ROLE_PERMISSIONS[role].filter((permission) =>
          ESTIMATE_CLIENT_RESPONSE_PERMISSIONS.includes(permission as never)
        ),
        role
      ).toEqual(expected);
      for (const permission of ESTIMATE_CLIENT_RESPONSE_PERMISSIONS) {
        expect(hasPermission(role, permission), `${role} ${permission}`).toBe(
          expected.includes(permission as never)
        );
      }
    }
  });

  it("places the four staff-invitation permissions exactly after user mutation and grants them only to Super Admin", () => {
    const usersUpdateIndex = PERMISSION_CODES.indexOf("identity.users.update");
    expect(PERMISSION_CODES[usersUpdateIndex + 1]).toBe("identity.users.delete");
    expect(PERMISSION_CODES.slice(usersUpdateIndex + 2, usersUpdateIndex + 6)).toEqual(
      STAFF_INVITATION_PERMISSIONS
    );
    expect(PERMISSION_CODES[usersUpdateIndex + 6]).toBe("access_request.create");
    expect(ROLE_PERMISSIONS.super_admin).toEqual(PERMISSION_CODES);
    for (const role of ROLE_CODES.filter((candidate) => candidate !== "super_admin")) {
      for (const permission of STAFF_INVITATION_PERMISSIONS) {
        expect(hasPermission(role, permission), `${role} ${permission}`).toBe(false);
        expect(ROLE_PERMISSIONS[role], `${role} ${permission}`).not.toContain(permission);
      }
      expect(hasPermission(role, "identity.users.delete"), role).toBe(false);
    }
  });

  it("gives all worker trades identical identity and workflow-task permissions", () => {
    for (const role of WORKER_ROLES) {
      expect(ROLE_PERMISSIONS[role]).toEqual([
        "projects.status.read", "notifications.read", "chat.read", "chat.assistant.read", "chat.send", "chat.issue", "chat.read_state",
        "identity.self.read",
        "identity.self.profile_photo.manage",
        // Workers share the Designer KPI over their own record.
        "organization.user_tasks.read",
        "organization.user_kpi.read",
        "identity.authorization.read",
        "workflow.tasks.read",
        "workflow.tasks.update"
      ]);
    }
  });

  it("grants purchase-order, vendor, Client, progress and completion actions to their exact roles", () => {
    const expectedByRole: Partial<Record<Role, readonly string[]>> = {
      procurement: ["procurement.purchase_orders.read", "procurement.purchase_orders.manage", "procurement.progress.read", "procurement.vendor_work.media.read"],
      site_manager: ["procurement.progress.read", "procurement.site_completion.manage", "procurement.vendor_work.media.read"],
      vendor: ["procurement.vendor_work.read", "procurement.vendor_work.update", "procurement.vendor_work.media.read", "procurement.vendor_work.media.upload"],
      client: ["procurement.client_work.read", "procurement.client_work.decide", "procurement.vendor_work.media.read"]
    };
    expect(PERMISSION_CODES.filter((code) => PROCUREMENT_FULFILLMENT_PERMISSIONS.includes(code as never))).toEqual(PROCUREMENT_FULFILLMENT_PERMISSIONS);
    for (const role of ROLE_CODES) {
      const expected = role === "super_admin" ? PROCUREMENT_FULFILLMENT_PERMISSIONS : expectedByRole[role] ?? [];
      expect(ROLE_PERMISSIONS[role].filter((code) => PROCUREMENT_FULFILLMENT_PERMISSIONS.includes(code as never)), role).toEqual(expected);
    }
  });

  it("routes the worker-assignment override only for Super Admin", () => {
    expect(PERMISSION_CODES).toContain("execution.worker_assignment.override");
    expect(ROLE_PERMISSIONS.super_admin).toContain("execution.worker_assignment.override");
    for (const role of ROLE_CODES.filter((candidate) => candidate !== "super_admin")) {
      expect(ROLE_PERMISSIONS[role]).not.toContain("execution.worker_assignment.override");
    }
    expect(
      HUMAN_JWT_OPERATION_LIST
        .filter(({ permission }) => permission === "execution.worker_assignment.override")
        .map(({ key }) => key)
    ).toEqual([
      "GET /admin/workers",
      "GET /admin/projects/:projectId/workflow-tasks",
      "GET /admin/projects/:projectId/section-assignments",
      "POST /execution/worker-assignments/override",
      "POST /execution/section-worker-assignments/override"
    ]);
  });

  it("grants project finance only to Finance Manager and Super Admin", () => {
    for (const role of ROLE_CODES) {
      const expected = role === "finance_head" || role === "super_admin"
        ? PROJECT_FINANCE_PERMISSIONS
        : [];
      expect(
        ROLE_PERMISSIONS[role].filter((permission) =>
          PROJECT_FINANCE_PERMISSIONS.includes(permission as never)
        ),
        role
      ).toEqual(expected);
    }
  });

  it("grants procurement workspace, expense, and document operations only to Procurement and Super Admin", () => {
    const firstFinanceIndex = PERMISSION_CODES.indexOf("finance.bucket.read");
    expect(PERMISSION_CODES.slice(firstFinanceIndex - PROCUREMENT_PERMISSIONS.length, firstFinanceIndex)).toEqual(
      PROCUREMENT_PERMISSIONS
    );
    for (const role of ROLE_CODES) {
      const expected = role === "procurement" || role === "super_admin"
        ? PROCUREMENT_PERMISSIONS
        : [];
      expect(
        ROLE_PERMISSIONS[role].filter((permission) =>
          PROCUREMENT_PERMISSIONS.includes(permission as never)
        ),
        role
      ).toEqual(expected);
    }
  });

  it("protects Super Admin operations while granting the workbook to Procurement", () => {
    for (const role of ROLE_CODES) {
      expect(hasPermission(role, "procurement.material_configuration.specifications.read"), role)
        .toBe(role === "super_admin" || role === "procurement");
      for (const permission of MATERIAL_ENGINE_ADMIN_PERMISSIONS) {
        expect(hasPermission(role, permission), `${role}: ${permission}`).toBe(role === "super_admin");
      }
      for (const permission of MATERIAL_WORKBOOK_PERMISSIONS) {
        expect(hasPermission(role, permission), `${role}: ${permission}`).toBe(role === "super_admin" || role === "procurement");
      }
    }
  });

  it("adds item and saved vendor permissions only to Procurement and the operation-specific Super Admin vocabulary", () => {
    for (const role of ROLE_CODES) {
      for (const permission of ["procurement.items.read", "procurement.items.manage", "procurement.vendors.read", "procurement.vendors.create"] as const) {
        expect(hasPermission(role, permission), `${role} ${permission}`).toBe((permission === "procurement.vendors.read" ? ["admin", "procurement", "super_admin"] : ["procurement", "super_admin"]).includes(role));
      }
    }
  });

  it("grants all six scoped vendor-directory capabilities only to Procurement and Super Admin", () => {
    expect(PERMISSION_CODES.slice(0, -3).slice(-(VENDOR_DIRECTORY_PERMISSIONS.length + VENDOR_KPI_PERMISSIONS.length + VENDOR_INDUCTION_PERMISSIONS.length),
      -(VENDOR_KPI_PERMISSIONS.length + VENDOR_INDUCTION_PERMISSIONS.length))).toEqual(VENDOR_DIRECTORY_PERMISSIONS);
    for (const role of ROLE_CODES) {
      for (const permission of VENDOR_DIRECTORY_PERMISSIONS) {
        expect(hasPermission(role, permission), `${role} ${permission}`).toBe(role === "procurement" || role === "super_admin");
      }
    }
    for (const permission of AI_ESTIMATOR_KNOWLEDGE_PERMISSIONS) {
      expect(hasPermission("procurement", permission)).toBe(false);
    }
  });
  it("grants only Procurement and Super Admins the three vendor KPI operations", () => {
    expect(PERMISSION_CODES.slice(0, -3).slice(-(VENDOR_KPI_PERMISSIONS.length + VENDOR_INDUCTION_PERMISSIONS.length), -VENDOR_INDUCTION_PERMISSIONS.length)).toEqual(VENDOR_KPI_PERMISSIONS);
    for (const role of ROLE_CODES) for (const permission of VENDOR_KPI_PERMISSIONS)
      expect(hasPermission(role, permission), `${role} ${permission}`).toBe(role === "procurement" || role === "super_admin");
    expect(HUMAN_JWT_OPERATION_LIST.filter(operation => operation.key.includes("/vendor-kpis/")).map(operation => [operation.key, operation.permission])).toEqual([
      ["GET /procurement/vendor-kpis/:vendorId", "procurement.vendor_kpi.read"],
      ["PUT /procurement/vendor-kpis/:vendorId/procurement", "procurement.vendor_kpi.rate"],
      ["POST /procurement/vendor-kpis/:vendorId/requests", "procurement.vendor_kpi.request"]
    ]);
  });
  it("grants vendor induction authoring and review only to Procurement and Super Admin", () => {
    expect(PERMISSION_CODES.slice(0, -3).slice(-VENDOR_INDUCTION_PERMISSIONS.length)).toEqual(VENDOR_INDUCTION_PERMISSIONS);
    for (const role of ROLE_CODES) for (const permission of VENDOR_INDUCTION_PERMISSIONS)
      expect(hasPermission(role, permission), `${role} ${permission}`).toBe(role === "procurement" || role === "super_admin");
    expect(HUMAN_JWT_OPERATION_LIST.filter(operation => operation.key.includes("/vendor-inductions/"))).toHaveLength(8);
    expect(HUMAN_JWT_OPERATION_LIST.find(operation => operation.key.endsWith("/submissions/:submissionId/banking"))?.permission).toBe("procurement.vendor_induction.review");
    expect(HUMAN_JWT_OPERATION_LIST.find(operation => operation.key === "GET /procurement/vendor-inductions/:vendorId/attachments/:attachmentId")?.permission).toBe("procurement.vendor_induction.read");
  });
  it("limits project vendor suggestions to assigned manager writes and three-role reads", () => {
    for (const role of ROLE_CODES) {
      expect(hasPermission(role, "procurement.vendor_suggestions.read")).toBe(["admin", "super_admin", "procurement"].includes(role));
      expect(hasPermission(role, "procurement.vendor_suggestions.manage")).toBe(["admin", "super_admin"].includes(role));
    }
  });

  it("grants all five AI Estimator Knowledge permissions only to Super Admin", () => {
    expect(PERMISSION_CODES.filter((permission) =>
      AI_ESTIMATOR_KNOWLEDGE_PERMISSIONS.includes(permission as never)
    )).toEqual(AI_ESTIMATOR_KNOWLEDGE_PERMISSIONS);
    for (const role of ROLE_CODES) {
      const expected = role === "super_admin"
        ? AI_ESTIMATOR_KNOWLEDGE_PERMISSIONS
        : [];
      expect(
        ROLE_PERMISSIONS[role].filter((permission) =>
          AI_ESTIMATOR_KNOWLEDGE_PERMISSIONS.includes(permission as never)
        ),
        role
      ).toEqual(expected);
    }
  });

  it("grants the dashboard read only to Super Admin", () => {
    expect(PERMISSION_CODES).toContain("admin.dashboard.read");
    for (const role of ROLE_CODES) {
      expect(hasPermission(role, "admin.dashboard.read")).toBe(role === "super_admin");
    }
  });

  it("registers all ten Prompt 1 audit actions", () => {
    expect(PROMPT_1_AUDIT_ACTIONS).toEqual([
      "user.role_changed", "user.activated", "user.deactivated", "user.deleted",
      "access_request.created", "access_request.cancelled", "access_request.approved",
      "access_request.rejected", "project_access.granted", "project_access.revoked"
    ]);
  });

  it("registers estimate assignment as a typed existing-domain audit action", () => {
    expect(EXISTING_AUDIT_ACTIONS).toContain("estimate_designer_assigned");
    expect(AUDIT_ACTIONS).toContain("estimate_designer_assigned");
    expect(PROMPT_1_AUDIT_ACTIONS).toHaveLength(10);
  });

  it("registers the sanitized procurement and vendor audit actions", () => {
    expect(PROCUREMENT_AUDIT_ACTIONS).toEqual([
      "vendor_kpi.procurement_saved", "vendor_kpi.requested", "vendor_kpi.delivery_sent", "vendor_kpi.delivery_failed", "vendor_kpi.self_submitted",
      "vendor_induction.draft_saved", "vendor_induction.published", "vendor_induction.requested", "vendor_induction.delivery_sent",
      "vendor_induction.delivery_failed", "vendor_induction.submitted", "vendor_induction.approved",
      "vendor_induction.rejected", "vendor_induction.banking_viewed", "vendor_induction.attachment_viewed", "vendor_induction.attachment_uploaded",
      "vendor_induction.changes_requested", "vendor_induction.reopened",
      "procurement_vendor_allocation_baseline_recorded",
      "procurement_vendor_photo_updated", "procurement_vendor_photo_removed",
      "procurement_expense_recorded", "project_procurement_item_created", "project_procurement_item_removed",
      "project_vendor_suggestion_created", "project_vendor_suggestion_updated",
      "project_procurement_item_updated",
      "project_purchase_order_created", "project_purchase_order_updated", "project_purchase_order_submitted",
      "project_purchase_order_decided", "project_purchase_order_amended", "project_purchase_order_cancelled",
      "project_purchase_order_mode_decision_saved",
      "project_purchase_order_request_submitted", "project_purchase_order_request_decided",
      "project_program_manager_assigned", "project_city_confirmed", "procurement_vendor_city_confirmed",
      "procurement_basket_enquiry_created", "procurement_basket_base_rate_saved",
      "procurement_basket_enquiry_updated", "procurement_basket_boq_sent", "procurement_basket_boq_dispatch_requested",
      "procurement_basket_invitation_batch_requested",
      "procurement_basket_invitation_sent", "procurement_basket_invitation_failed", "procurement_basket_invitation_resend_requested",
      "procurement_basket_invitation_whatsapp_share_intent", "procurement_basket_bid_submitted",
      "procurement_basket_counteroffer_requested", "procurement_basket_award_created", "procurement_basket_award_updated",
      "procurement_basket_award_withdrawn",
      "procurement_basket_award_submitted", "procurement_basket_award_decided", "procurement_basket_work_order_issued",
      "procurement_basket_invoice_assessed", "procurement_basket_work_order_share_intent",
      "vendor_work_progress_updated", "vendor_work_media_uploaded", "vendor_work_submitted",
      "client_vendor_work_decided", "project_scope_exception_recorded",
      "project_completion_authority_changed", "project_completion_recorded",
      "site_completion_progress_updated", "site_completion_submitted", "client_site_completion_decided"
    ]);
    expect(AUDIT_ACTIONS).toContain("procurement_expense_recorded");
  });

  it("registers only bounded AI Estimator Knowledge audit action names", () => {
    expect(AI_ESTIMATOR_KNOWLEDGE_AUDIT_ACTIONS).toEqual([
      "ai_estimator_knowledge_material_configuration_updated",
      "ai_estimator_knowledge_material_option_created",
      "vendor_basket_request_created",
      "vendor_basket_proposal_created",
      "vendor_basket_proposal_saved",
      "vendor_basket_proposal_submitted",
      "vendor_basket_proposal_decided",
      "vendor_basket_proposal_revised",
      "vendor_basket_request_fulfilled",
      "vendor_basket_request_rejected",
      "ai_estimator_knowledge_basket_created",
      "ai_estimator_knowledge_sub_basket_created",
      "ai_estimator_knowledge_sub_basket_updated",
      "ai_estimator_knowledge_sub_basket_margins_updated",
      "ai_estimator_knowledge_sub_basket_margin_exception_approved",
      "ai_estimator_knowledge_sub_basket_permanently_deleted",
      "ai_estimator_knowledge_basket_updated",
      "ai_estimator_knowledge_basket_archived",
      "ai_estimator_knowledge_basket_permanently_deleted",
      "ai_estimator_knowledge_main_line_created",
      "ai_estimator_knowledge_main_line_updated",
      "ai_estimator_knowledge_main_line_archived",
      "ai_estimator_knowledge_main_line_permanently_deleted",
      "ai_estimator_knowledge_main_line_deactivated",
      "ai_estimator_knowledge_main_line_duplicated",
      "ai_estimator_knowledge_master_created",
      "ai_estimator_knowledge_master_updated",
      "procurement_vendor_classification_corrected",
      "ai_estimator_knowledge_master_archived",
      "ai_estimator_knowledge_section_updated",
      "ai_estimator_knowledge_price_version_created",
      "ai_estimator_knowledge_tax_version_created",
      "ai_estimator_knowledge_tax_version_rolled_over",
      "ai_estimator_knowledge_revision_created",
      "ai_estimator_knowledge_revision_activated",
      "ai_estimator_knowledge_lifecycle_blocked",
      "ai_estimator_knowledge_quality_control_option_created"
    ]);
    expect(AUDIT_ACTIONS.slice(-AI_ESTIMATOR_KNOWLEDGE_AUDIT_ACTIONS.length)).toEqual(
      AI_ESTIMATOR_KNOWLEDGE_AUDIT_ACTIONS
    );
  });
});

describe("vendor-scoped actor guard", () => {
  const session = {} as ClientSession;
  const procurement: PublicUser = { id: "procurement-1", name: "Procurement", email: "procurement@example.test", role: "procurement" };
  const stored = { id: procurement.id, role: "procurement" as const, active: true };

  it("checks the stored active Procurement role and coordinates mutations in the supplied session", async () => {
    const calls: string[] = [];
    const store: AiEstimatorKnowledgeActorStore = {
      coordinateAuthorizationMutation: vi.fn(async received => { expect(received).toBe(session); calls.push("coordinate"); }),
      findActor: vi.fn(async (_id, received) => { expect(received).toBe(session); calls.push("actor"); return stored; }),
    };
    const guard = createAiEstimatorKnowledgeVendorActorGuard(store);
    await expect(guard.requireReadActor(procurement, session)).resolves.toEqual({ id: procurement.id, role: "procurement" });
    expect(calls).toEqual(["actor"]);
    calls.length = 0;
    await expect(guard.requireMutationActor(procurement, session)).resolves.toEqual({ id: procurement.id, role: "procurement" });
    expect(calls).toEqual(["coordinate", "actor"]);
  });

  it.each([
    ["inactive", { ...stored, active: false }, 401],
    ["stale role", { ...stored, role: "admin" as const }, 401],
    ["missing", null, 401]
  ])("denies %s Procurement actors", async (_label, value, status) => {
    const guard = createAiEstimatorKnowledgeVendorActorGuard({
      coordinateAuthorizationMutation: vi.fn(async () => undefined),
      findActor: vi.fn(async () => value),
    });
    await expect(guard.requireMutationActor(procurement, session)).rejects.toMatchObject({ status });
  });

  it("accepts each active Super Admin and rejects an ordinary admin", async () => {
    const guard = createAiEstimatorKnowledgeVendorActorGuard({
      coordinateAuthorizationMutation: vi.fn(async () => undefined),
      findActor: vi.fn(async id => ({ id, role: id === "admin" ? "admin" : "super_admin", active: true }))
    });
    await expect(guard.requireReadActor({ ...procurement, id: "admin", role: "admin" })).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
    for (const id of ["super-a", "super-b", "super-c"]) {
      await expect(guard.requireReadActor({ ...procurement, id, role: "super_admin" })).resolves.toEqual({id, role: "super_admin"});
    }
  });
});

describe("AI Estimator Knowledge mutation actor guard", () => {
  const session = {} as ClientSession;
  const actor: PublicUser = {
    id: "user-super-admin",
    name: "Super Admin",
    email: "super-admin@example.test",
    role: "super_admin"
  };

  function store(
    overrides: Partial<AiEstimatorKnowledgeActorStore> = {}
  ): AiEstimatorKnowledgeActorStore {
    return {
      coordinateAuthorizationMutation: vi.fn(async () => undefined),
      findActor: vi.fn(async () => ({
        id: actor.id,
        role: actor.role,
        active: true
      })),
      ...overrides
    };
  }

  it("revalidates read actors in the supplied session without coordination writes", async () => {
    const coordinate = vi.fn(async () => undefined);
    const findActor = vi.fn(async (
      _actorId: string,
      receivedSession?: ClientSession
    ) => {
      expect(receivedSession).toBe(session);
      return { id: actor.id, role: "super_admin" as const, active: true };
    });
    const guard = createAiEstimatorKnowledgeActorGuard(store({
      coordinateAuthorizationMutation: coordinate,
      findActor
    }));

    await expect(guard.requireReadActor(actor, session)).resolves.toEqual({
      id: actor.id,
      role: "super_admin"
    });
    expect(coordinate).not.toHaveBeenCalled();
    expect(findActor).toHaveBeenCalledWith(actor.id, session);
  });

  it.each([
    ["inactive", { id: actor.id, role: "super_admin" as const, active: false }, 401, "INVALID_TOKEN"],
    ["stale role", { id: actor.id, role: "admin" as const, active: true }, 401, "INVALID_TOKEN"],
    ["wrong identity", { id: "different-admin", role: "super_admin" as const, active: true }, 401, "INVALID_TOKEN"]
  ])(
    "fails closed on reads for %s",
    async (_label, storedActor, status, code) => {
      const coordinate = vi.fn(async () => undefined);
      const guard = createAiEstimatorKnowledgeActorGuard(store({
        coordinateAuthorizationMutation: coordinate,
        findActor: vi.fn(async () => storedActor)
      }));

      await expect(guard.requireReadActor(actor)).rejects.toMatchObject({
        status,
        code
      });
      expect(coordinate).not.toHaveBeenCalled();
    }
  );

  it("coordinates, reloads, and verifies the active Super Admin in order", async () => {
    const calls: string[] = [];
    const actorStore = store({
      coordinateAuthorizationMutation: vi.fn(async (receivedSession) => {
        expect(receivedSession).toBe(session);
        calls.push("coordinate");
      }),
      findActor: vi.fn(async (actorId, receivedSession) => {
        expect(actorId).toBe(actor.id);
        expect(receivedSession).toBe(session);
        calls.push("actor");
        return { id: actor.id, role: "super_admin", active: true };
      })
    });

    await expect(
      createAiEstimatorKnowledgeActorGuard(actorStore)
        .requireMutationActor(actor, session)
    ).resolves.toEqual({ id: actor.id, role: "super_admin" });
    expect(calls).toEqual(["coordinate", "actor"]);
  });

  it.each([
    ["missing", null],
    ["inactive", { id: actor.id, role: "super_admin" as const, active: false }],
    ["stale role", { id: actor.id, role: "admin" as const, active: true }]
  ])("fails closed for a %s stored actor", async (_label, storedActor) => {
    const guard = createAiEstimatorKnowledgeActorGuard(store({
      findActor: vi.fn(async () => storedActor)
    }));

    await expect(guard.requireMutationActor(actor, session)).rejects.toMatchObject({
      status: 401,
      code: "INVALID_TOKEN"
    } satisfies Partial<ApiError>);
  });

  it("denies a role-matching non-Super-Admin actor", async () => {
    const adminActor = { ...actor, role: "admin" as const };
    const guard = createAiEstimatorKnowledgeActorGuard(store({
      findActor: vi.fn(async () => ({
        id: adminActor.id,
        role: adminActor.role,
        active: true
      }))
    }));

    await expect(
      guard.requireMutationActor(adminActor, session)
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
  });

});


it("limits Design requirement actions to the task actors, separately from workflow observers", () => {
  for (const role of ROLE_CODES) {
    expect(hasPermission(role, "projects.design_requirements.act"), role)
      .toBe(["super_admin", "designer", "procurement", "client"].includes(role));
  }
});

it("grants assignment inbox capabilities only to Designers and the operation-scoped Super Admin baseline", () => {
  for (const role of ROLE_CODES) {
    for (const permission of ["design.assignment_requests.read", "design.assignment_requests.decide", "design.key_collection_reminders.read"] as const) {
      expect(hasPermission(role, permission), `${role}: ${permission}`).toBe(["designer", "super_admin"].includes(role));
    }
  }
});
