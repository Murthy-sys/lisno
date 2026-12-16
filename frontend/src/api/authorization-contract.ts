export const ROLE_CODES = [
  "super_admin",
  "admin",
  "estimator_sales",
  "designer",
  "procurement",
  "program_manager",
  "finance_head",
  "site_manager",
  "worker_electrician",
  "worker_plumber",
  "worker_carpenter",
  "worker_painter",
  "worker_civil",
  "worker_other",
  "design_manager",
  "design_head",
  "client",
  "vendor"
] as const;

export type Role = (typeof ROLE_CODES)[number];

/** Historical roles remain readable; active identities use this narrower set. */
export const ACTIVE_ROLE_CODES = ROLE_CODES.filter(role => role !== "program_manager");
export type ActiveRole = Exclude<Role, "program_manager">;
export function isActiveFrontendRole(value: unknown): value is ActiveRole {
  return typeof value === "string" && ACTIVE_ROLE_CODES.some(role => role === value);
}

export const ROLE_LABELS = {
  super_admin: "Super Admin",
  admin: "Sales Manager",
  estimator_sales: "Sales",
  designer: "Designer",
  procurement: "Procurement",
  program_manager: "Program Manager",
  finance_head: "Finance Manager",
  site_manager: "Project Manager",
  worker_electrician: "Electrician",
  worker_plumber: "Plumber",
  worker_carpenter: "Carpenter",
  worker_painter: "Painter",
  worker_civil: "Civil Worker",
  worker_other: "Other Worker",
  design_manager: "Design Manager",
  design_head: "Design Head",
  client: "Client",
  vendor: "Vendor"
} as const satisfies Readonly<Record<Role, string>>;

export const WORKER_ROLES = [
  "worker_electrician",
  "worker_plumber",
  "worker_carpenter",
  "worker_painter",
  "worker_civil",
  "worker_other"
] as const satisfies readonly Role[];

export type WorkerRole = (typeof WORKER_ROLES)[number];

export const OPERATIONAL_ROLES = [
  "estimator_sales",
  "designer",
  "procurement",
  "finance_head",
  "site_manager",
  ...WORKER_ROLES
] as const satisfies readonly Role[];

export type OperationalRole = (typeof OPERATIONAL_ROLES)[number];

export const PROJECT_MODULES = [
  "projects",
  "design",
  "estimation",
  "procurement",
  "finance",
  "execution"
] as const;

export type ProjectModule = (typeof PROJECT_MODULES)[number];

export const REQUESTABLE_PROJECT_MODULES = [
  "design",
  "procurement",
  "finance",
  "execution"
] as const;

export type RequestableProjectModule =
  (typeof REQUESTABLE_PROJECT_MODULES)[number];

export const REQUESTABLE_MODULES_BY_ROLE = {
  super_admin: [],
  admin: [],
  estimator_sales: [],
  designer: ["design"],
  procurement: ["procurement"],
  program_manager: [],
  finance_head: ["finance"],
  site_manager: ["execution"],
  worker_electrician: [],
  worker_plumber: [],
  worker_carpenter: [],
  worker_painter: [],
  worker_civil: [],
  worker_other: [],
  design_manager: [],
  design_head: [],
  vendor: [],
  client: []
} as const satisfies Record<Role, readonly RequestableProjectModule[]>;

export const PERMISSION_CODES = [
  "notifications.read",
  "pmc.awards.read",
  "pmc.awards.approve",
  "pmc.payments.approve",
  "pmc.payments.read",
  "pmc.payments.request",
  "pmc.payments.submit",
  "pmc.payments.acknowledge",
  "estimation.custom_costing.read",
  "estimation.custom_costing.manage",
  "design.custom_costing.read",
  "design.custom_costing.decide",
  "procurement.lifecycle.read",
  "procurement.lifecycle.manage",
  "procurement.lifecycle.review",
  "procurement.lifecycle.inspect",
  "procurement.lifecycle.handover",
  "procurement.lifecycle.readiness",
  "procurement.payments.read",
  "procurement.payments.propose",
  "procurement.payments.record",
  "finance.procurement_payments.manage",
  "procurement.lifecycle.oversight",
  "procurement.lifecycle.admin_manage",
  "procurement.lifecycle.evidence.read",
  "procurement.lifecycle.evidence.manage",
  "procurement.lifecycle.notifications.read",
  "inspection.tasks.read",
  "inspection.tasks.record",
  "projects.initiation_defaults.read",
  "projects.initiation_defaults.manage",
  "pm.estimates.read", "pm.vendor_suggestions.read", "pm.vendor_suggestions.manage",
  "pm.vendor_notices.respond",
  "pm.workspace.read", "pm.requests.create", "pm.requests.act", "pm.requests.receive", "pm.selections.act", "pm.supply.sign", "pm.vendors.manage", "pm.certifications.act", "pm.client.manage", "pm.snags.manage", "pm.quality.manage", "pm.performance.read", "pm.leaderboard.read", "pm.bonus.read", "pm.evidence.manage", "pm.evidence.read", "pm.notifications.read",
  "projects.client_invitation.read",
  "projects.client_invitation.manage",
  "identity.project_invitation.accept",
  "estimation.quotation.read",
  "estimation.quotation.edit",
  "estimation.quotation.unlock",
  "projects.design_team.read",
  "projects.design_team.manage",
  "estimation.tiers.read",
  "estimation.tiers.select", "estimation.dimensions.update",
  "estimation.requirements.read",
  "estimation.requirements.create",
  "estimation.requirements.update",
  "estimation.requirements.resolve",
  "estimation.review.withdraw",
  "estimation.preparation.release",

  "ask_lisno.request",
  "chat.assistant.read",
  "chat.assistant.request",
  "procurement.vendor_access.read",
  "procurement.vendor_access.manage",
  "execution.tracker.read",
  "execution.work.update",
  "execution.staff.manage",
  "execution.verify",
  "execution.policy.manage",
  "execution.notifications.read",
  "execution.access.retry",
  "identity.self.read",
  "identity.self.profile_photo.manage",
  "projects.list",
  "projects.client_summary.read",
  "projects.create",
  "projects.read",
  "projects.status.read",
  "projects.design_workflow.read",
  "projects.signoff_agreement.read",
  "projects.signoff_agreement.manage",
  "projects.signoff_agreement.accept",
  "projects.signoff_payments.read",
  "projects.signoff_payments.submit",
  "projects.signoff_payments.review",
  "projects.design_workflow.act",
  "projects.design_requirements.act",
  "projects.design_workflow.payments.read",
  "projects.initiate",
  "projects.procurement_identity.manage",
  "projects.floor.create",
  "projects.stage.create",
  "projects.task.create",
  "design.task_events.read",
  "design.task.self.update",
  "design.task_deadline.update",
  "organization.managers.read",
  "organization.estimators.read",
  "organization.team.read",
  "organization.tree.read",
  "organization.manager_designers.read",
  "organization.designer_summary.read",
  "organization.user_tasks.read",
  "organization.user_kpi.read",
  "organization.evaluation.create",
  "organization.evaluation.read",
  "audit.project_activity.read",
  "audit.designer.read",
  "audit.read",
  "design.client_latest_approved.read",
  "design.version.upload",
  "design.version.read",
  "design.version_extraction.read",
  "design.version.approve",
  "design.version.download",
  "design.section_draft.read",
  "design.section.create",
  "design.section.update",
  "design.section.delete",
  "design.section_extraction.retry",
  "design.section.submit",
  "design.client_sections.read",
  "design.client_section_decision",
  "design.source_page_image.read",
  "design.section_revision_image.read",
  "design.plan_assignment.manage",
  "workflow_timelines.read",
  "workflow_timelines.update",
  "design.key_collection_reminders.read",
  "design.assignment_requests.read",
  "design.assignment_requests.decide",
  "design.plan_task.read",
  "design.plan.signoff",
  "design.plan_response_tasks.read",
  "design.plan_response_tasks.decide",
  "estimation.design_upload.create",
  "estimation.design_upload.read",
  "estimation.design_upload.retry",
  "estimation.design_upload.delete",
  "estimation.source_page_image.read",
  "estimation.drawing.create",
  "estimation.design_revision_image.read",
  "estimation.client_drawings.read",
  "estimation.client_annotation_draft.save",
  "estimation.client_drawing_decision",
  "estimation.drawing.update",
  "estimation.drawing.estimate_item.assign",
  "estimation.drawing.delete",
  "estimation.drawing.replace",
  "estimation.drawing.submit",
  "estimation.client_plan_review.read",
  "estimation.client_plan_annotation_draft.save",
  "estimation.client_plan_target_preview",
  "estimation.client_plan_change_request.create",
  "estimation.client_plan_change_request.update",
  "estimation.plan_change_request.read",
  "estimation.plan_change_request.targets.update",
  "estimation.plan_change_request.resolve_page",
  "estimation.plan_page_image.read",
  "estimation.lead.list",
  "estimation.lead.create",
  "estimation.lead.read",
  "estimation.lead.update",
  "estimation.lead_activity.read",
  "estimation.lead_activity.create",
  "estimation.lead_floor_plan.read",
  "estimation.lead_floor_plan.manage",
  "sales.benchmarks.read",
  "sales.historical_deals.manage",
  "estimation.estimate.read",
  "estimation.catalogue.read",
  "estimation.estimate.list",
  "estimation.estimate.save",
  "estimation.estimate.submit",
  "estimation.estimate_pdf.download",
  "estimation.review_queue.read",
  "estimation.assignable_designers.read",
  "estimation.designer_assignment.create",
  "estimation.designer_assignment.decision",
  "estimation.estimate.send_client",
  "estimation.client_estimate.list",
  "estimation.client_estimate_pdf.download",
  "estimation.client_estimate.decision",
  "estimation.client_response_tasks.read",
  "estimation.client_response_tasks.decide",
  "estimation.client_response_proof.read",
  "estimation.estimate_email.retry",
  "identity.authorization.read",
  "identity.users.read",
  "identity.users.update",
  "identity.users.delete",
  "identity.user_invitations.read",
  "identity.user_invitations.create",
  "identity.user_invitations.resend",
  "identity.user_invitations.revoke",
  "access_request.create",
  "access_request.self.read",
  "access_request.self.cancel",
  "access_request.review.read",
  "access_request.review.decide",
  "project_access_grant.revoke",
  "execution.worker_assignment.override",
  "procurement.material_configuration.read",
  "procurement.material_verification.read",
  "procurement.material_verification.record",
  "procurement.material_configuration.manage",
  "procurement.material_configuration.specifications.read",
  "procurement.material_configuration.specifications.manage",
  "procurement.material_configuration.consumption.manage",
  "procurement.material_configuration.vendor_prices.manage",
  "procurement.material_configuration.workbook.export",
  "procurement.material_configuration.workbook.preview",
  "procurement.material_configuration.workbook.apply",
  "procurement.dashboard.read",
  "procurement.workspace.read",
  "procurement.expense.create",
  "procurement.document.read",
  "finance.bucket.read",
  "finance.entry.read",
  "finance.entry.create",
  "finance.vendor_invoice.manage",
  "workflow.tasks.read",
  "workflow.tasks.update",
  "ai_estimator_knowledge.configuration.read",
  "ai_estimator_knowledge.configuration.create",
  "ai_estimator_knowledge.configuration.update",
  "ai_estimator_knowledge.configuration.lifecycle",
  "ai_estimator_knowledge.context.read",
  "admin.dashboard.read",
  "chat.read",
  "chat.send",
  "chat.issue",
  "chat.read_state",
  "chat.participants.manage",
  "chat.action_types.manage",
  "chat.project_name.manage",
  "material_signoff.read",
  "material_signoff.manage",
  "material_signoff.queue",
  "material_signoff.templates.manage",
  "procurement.items.read",
  "procurement.items.manage",
  "procurement.purchase_orders.read",
  "procurement.purchase_orders.manage",
  "procurement.purchase_orders.approve",
  "procurement.work_order_approval.read",
  "procurement.work_order_approval.decide",
  "procurement.vendor_city.manage",
  "procurement.vendor_work.read",
  "procurement.vendor_work.update",
  "procurement.vendor_work.media.read",
  "procurement.vendor_work.media.upload",
  "procurement.client_work.read",
  "procurement.client_work.decide",
  "procurement.progress.read",
  "procurement.site_completion.manage",
  "procurement.project_completion.decide",
  "procurement.vendors.read",
  "procurement.vendors.create",
  "procurement.vendor_suggestions.read",
  "procurement.vendor_suggestions.manage",
  "ai_estimator_knowledge.quality_control_options.create",
  "procurement.vendor_directory.read",
  "procurement.vendor_directory.create",
  "procurement.vendor_directory.update",
  "procurement.vendor_directory.lifecycle",
  "procurement.vendor_classification.create",
  "procurement.vendor_basket_proposal.read",
  "procurement.vendor_basket_proposal.create",
  "procurement.vendor_basket_proposal.update",
  "procurement.vendor_basket_proposal.submit",
  "procurement.vendor_allocation_baseline.correct",
  "procurement.vendor_kpi.read",
  "procurement.vendor_kpi.rate",
  "procurement.vendor_kpi.request",
  "procurement.vendor_induction.read",
  "procurement.vendor_induction.manage",
  "procurement.vendor_induction.request",
  "procurement.vendor_induction.review",
  "vendor.payments.read",
  "vendor.payments.request",
  "vendor.payments.acknowledge"
] as const;

export type PermissionCode = (typeof PERMISSION_CODES)[number];

export const AUTHORIZATION_POLICY_VERSION =
  "2026-12-11.vendor-payment-requests.v1" as const;

export interface AuthorizationSnapshot {
  readonly role: Role;
  readonly policyVersion: string;
  readonly permissions: readonly PermissionCode[];
}

export function isFrontendRole(value: unknown): value is Role {
  return (
    typeof value === "string" &&
    (ROLE_CODES as readonly string[]).includes(value)
  );
}

export function isFrontendPermissionCode(
  value: unknown
): value is PermissionCode {
  return (
    typeof value === "string" &&
    (PERMISSION_CODES as readonly string[]).includes(value)
  );
}

export function roleMayRequestModule(
  role: Role,
  module: RequestableProjectModule
): boolean {
  return (
    REQUESTABLE_MODULES_BY_ROLE[role] as readonly RequestableProjectModule[]
  ).includes(module);
}
