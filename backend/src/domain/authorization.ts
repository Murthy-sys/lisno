import {
  ROLE_CODES,
  isRole,
  type Role
} from "./roles.js";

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
  program_manager: [],
  vendor: [],
  client: []
} as const satisfies Record<Role, readonly RequestableProjectModule[]>;

export const PERMISSION_CODES = [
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
  "procurement.material_configuration.manage",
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
  "procurement.vendor_induction.review"
] as const;

export type PermissionCode = (typeof PERMISSION_CODES)[number];

export const ROLE_PERMISSIONS = {
  super_admin: PERMISSION_CODES,
  admin: ["projects.initiation_defaults.read", "projects.client_invitation.read", "projects.client_invitation.manage", "procurement.vendors.read", "procurement.vendor_suggestions.read", "procurement.vendor_suggestions.manage", "projects.status.read", "chat.read", "chat.assistant.read", "chat.send", "chat.issue", "chat.read_state", "chat.participants.manage", "chat.project_name.manage", "identity.self.read", "identity.self.profile_photo.manage", "projects.design_workflow.act", "projects.list", "projects.read", "projects.design_workflow.read", "projects.initiate", "projects.procurement_identity.manage", "organization.estimators.read", "design.plan_assignment.manage", "design.plan_response_tasks.read", "design.plan_response_tasks.decide", "estimation.client_response_tasks.read", "estimation.client_response_tasks.decide", "estimation.client_response_proof.read", "identity.authorization.read", "access_request.review.read", "access_request.review.decide", "project_access_grant.revoke"],
  estimator_sales: ["estimation.custom_costing.read", "estimation.custom_costing.manage", "projects.initiation_defaults.read", "estimation.quotation.read", "estimation.quotation.edit", "estimation.quotation.unlock", "estimation.tiers.read", "estimation.tiers.select", "estimation.dimensions.update", "projects.client_invitation.read", "projects.client_invitation.manage", "estimation.requirements.read", "estimation.requirements.resolve", "estimation.review.withdraw", "estimation.preparation.release", "projects.status.read", "chat.read", "chat.assistant.read", "chat.send", "chat.issue", "chat.read_state", "identity.self.read", "identity.self.profile_photo.manage", "projects.design_workflow.act", "projects.list", "projects.read", "projects.design_workflow.read", "projects.initiate", "estimation.design_upload.read", "estimation.design_upload.retry", "estimation.source_page_image.read", "estimation.drawing.create", "estimation.design_revision_image.read", "estimation.drawing.update", "estimation.drawing.estimate_item.assign", "estimation.drawing.delete", "estimation.drawing.replace", "estimation.drawing.submit", "estimation.plan_change_request.read", "estimation.plan_change_request.targets.update", "estimation.plan_change_request.resolve_page", "estimation.plan_page_image.read", "estimation.lead.list", "estimation.lead.create", "estimation.lead.read", "estimation.lead.update", "estimation.lead_activity.read", "estimation.lead_activity.create", "estimation.estimate.read", "estimation.catalogue.read", "estimation.estimate.list", "estimation.estimate.save", "estimation.estimate.submit", "estimation.estimate_pdf.download", "estimation.estimate.send_client", "estimation.client_response_proof.read", "estimation.estimate_email.retry", "identity.authorization.read"],
  designer: ["projects.signoff_agreement.read", "projects.signoff_payments.read", "estimation.custom_costing.read", "estimation.custom_costing.manage", "design.custom_costing.read", "design.custom_costing.decide", "design.key_collection_reminders.read", "design.assignment_requests.read", "design.assignment_requests.decide", "estimation.quotation.read", "estimation.quotation.edit", "estimation.quotation.unlock", "projects.design_team.read", "projects.design_team.manage", "pm.workspace.read", "pm.supply.sign", "pm.certifications.act", "pm.evidence.manage", "pm.evidence.read", "pm.notifications.read", "estimation.tiers.read", "estimation.tiers.select", "estimation.dimensions.update", "projects.design_requirements.act", "estimation.requirements.read", "estimation.requirements.resolve", "estimation.review.withdraw", "estimation.preparation.release", "estimation.lead.read", "estimation.estimate.read", "estimation.estimate.save", "estimation.estimate.submit", "estimation.estimate.send_client", "estimation.catalogue.read", "projects.status.read", "chat.read", "chat.assistant.read", "chat.send", "chat.issue", "chat.read_state", "identity.self.read", "identity.self.profile_photo.manage", "projects.design_workflow.act", "projects.list", "projects.read", "projects.design_workflow.read", "projects.floor.create", "projects.stage.create", "projects.task.create", "design.task_events.read", "design.task.self.update", "organization.managers.read", "organization.designer_summary.read", "organization.user_tasks.read", "organization.user_kpi.read", "organization.evaluation.read", "audit.designer.read", "audit.read", "design.version.upload", "design.version.read", "design.version_extraction.read", "design.version.download", "design.section_draft.read", "design.section.create", "design.section.update", "design.section.delete", "design.section_extraction.retry", "design.section.submit", "design.source_page_image.read", "design.section_revision_image.read", "design.plan_task.read", "design.plan.signoff", "design.plan_response_tasks.read", "estimation.design_upload.create", "estimation.design_upload.read", "estimation.design_upload.retry", "estimation.design_upload.delete", "estimation.source_page_image.read", "estimation.drawing.create", "estimation.design_revision_image.read", "estimation.drawing.update", "estimation.drawing.estimate_item.assign", "estimation.drawing.delete", "estimation.drawing.replace", "estimation.drawing.submit", "estimation.plan_change_request.read", "estimation.plan_change_request.targets.update", "estimation.plan_change_request.resolve_page", "estimation.plan_page_image.read", "identity.authorization.read", "access_request.create", "access_request.self.read", "access_request.self.cancel", "procurement.work_order_approval.read", "procurement.work_order_approval.decide"],
  procurement: ["procurement.lifecycle.read", "procurement.lifecycle.manage", "procurement.lifecycle.review", "procurement.lifecycle.inspect", "procurement.lifecycle.handover", "procurement.lifecycle.readiness", "procurement.payments.read", "procurement.payments.propose", "procurement.payments.record", "procurement.lifecycle.evidence.read", "procurement.lifecycle.evidence.manage", "procurement.lifecycle.notifications.read", "pm.workspace.read", "pm.requests.act", "pm.requests.receive", "pm.certifications.act", "pm.evidence.manage", "pm.evidence.read", "pm.notifications.read", "projects.design_requirements.act", "procurement.vendor_access.read", "procurement.vendor_access.manage", "execution.tracker.read", "execution.access.retry", "execution.notifications.read", "procurement.vendor_suggestions.read", "projects.status.read", "chat.read", "chat.assistant.read", "chat.send", "chat.issue", "chat.read_state", "identity.self.read", "projects.list", "projects.read", "projects.design_workflow.read", "identity.self.profile_photo.manage", "organization.user_tasks.read", "organization.user_kpi.read", "identity.authorization.read", "access_request.create", "access_request.self.read", "access_request.self.cancel", "procurement.material_configuration.read", "procurement.material_configuration.manage", "procurement.dashboard.read", "procurement.workspace.read", "procurement.expense.create", "procurement.document.read", "procurement.items.read", "procurement.items.manage", "procurement.vendors.read", "procurement.vendors.create", "procurement.purchase_orders.read", "procurement.purchase_orders.manage", "procurement.progress.read", "procurement.vendor_work.media.read", "workflow.tasks.read", "workflow.tasks.update", "procurement.vendor_directory.read", "procurement.vendor_directory.create", "procurement.vendor_directory.update", "procurement.vendor_directory.lifecycle", "procurement.vendor_classification.create", "procurement.vendor_basket_proposal.read", "procurement.vendor_basket_proposal.create", "procurement.vendor_basket_proposal.update", "procurement.vendor_basket_proposal.submit", "procurement.vendor_allocation_baseline.correct", "procurement.vendor_kpi.read", "procurement.vendor_kpi.rate", "procurement.vendor_kpi.request", "procurement.vendor_induction.read", "procurement.vendor_induction.manage", "procurement.vendor_induction.request", "procurement.vendor_induction.review", "procurement.vendor_city.manage", "procurement.work_order_approval.read", "procurement.work_order_approval.decide"],
  finance_head: ["projects.signoff_payments.read", "projects.signoff_payments.review", "procurement.payments.read", "procurement.payments.record", "finance.procurement_payments.manage", "procurement.lifecycle.evidence.read", "procurement.lifecycle.evidence.manage", "pm.workspace.read", "pm.certifications.act", "pm.evidence.manage", "pm.evidence.read", "pm.notifications.read", "projects.status.read", "chat.read", "chat.assistant.read", "chat.send", "chat.issue", "chat.read_state", "identity.self.read", "identity.self.profile_photo.manage", "projects.design_workflow.act", "projects.design_workflow.payments.read", "organization.user_tasks.read", "organization.user_kpi.read", "identity.authorization.read", "access_request.create", "access_request.self.read", "access_request.self.cancel", "finance.bucket.read", "finance.entry.read", "finance.entry.create", "workflow.tasks.read", "workflow.tasks.update", "finance.vendor_invoice.manage", "procurement.work_order_approval.read", "procurement.work_order_approval.decide"],
  program_manager: [],
  site_manager: ["pm.estimates.read", "pm.vendor_suggestions.read", "pm.vendor_suggestions.manage", "pm.workspace.read", "pm.certifications.act", "pm.evidence.manage", "pm.evidence.read", "pm.notifications.read", "execution.tracker.read", "execution.staff.manage", "execution.verify", "execution.policy.manage", "execution.notifications.read", "projects.status.read", "chat.read", "chat.assistant.read", "chat.send", "chat.issue", "chat.read_state", "identity.self.read", "identity.self.profile_photo.manage", "organization.user_tasks.read", "organization.user_kpi.read", "identity.authorization.read", "access_request.create", "access_request.self.read", "access_request.self.cancel", "workflow.tasks.read", "workflow.tasks.update", "procurement.progress.read", "procurement.site_completion.manage", "procurement.vendor_work.media.read", "procurement.work_order_approval.read", "procurement.work_order_approval.decide", "pm.vendor_notices.respond", "pm.requests.create", "pm.requests.act", "pm.selections.act", "pm.supply.sign", "pm.vendors.manage", "pm.client.manage", "pm.snags.manage", "pm.quality.manage", "pm.performance.read", "pm.leaderboard.read", "pm.bonus.read", "projects.list", "projects.read", "projects.design_workflow.read"],
  worker_electrician: ["projects.status.read", "chat.read", "chat.assistant.read", "chat.send", "chat.issue", "chat.read_state", "identity.self.read", "identity.self.profile_photo.manage", "organization.user_tasks.read", "organization.user_kpi.read", "identity.authorization.read", "workflow.tasks.read", "workflow.tasks.update"],
  worker_plumber: ["projects.status.read", "chat.read", "chat.assistant.read", "chat.send", "chat.issue", "chat.read_state", "identity.self.read", "identity.self.profile_photo.manage", "organization.user_tasks.read", "organization.user_kpi.read", "identity.authorization.read", "workflow.tasks.read", "workflow.tasks.update"],
  worker_carpenter: ["projects.status.read", "chat.read", "chat.assistant.read", "chat.send", "chat.issue", "chat.read_state", "identity.self.read", "identity.self.profile_photo.manage", "organization.user_tasks.read", "organization.user_kpi.read", "identity.authorization.read", "workflow.tasks.read", "workflow.tasks.update"],
  worker_painter: ["projects.status.read", "chat.read", "chat.assistant.read", "chat.send", "chat.issue", "chat.read_state", "identity.self.read", "identity.self.profile_photo.manage", "organization.user_tasks.read", "organization.user_kpi.read", "identity.authorization.read", "workflow.tasks.read", "workflow.tasks.update"],
  worker_civil: ["projects.status.read", "chat.read", "chat.assistant.read", "chat.send", "chat.issue", "chat.read_state", "identity.self.read", "identity.self.profile_photo.manage", "organization.user_tasks.read", "organization.user_kpi.read", "identity.authorization.read", "workflow.tasks.read", "workflow.tasks.update"],
  worker_other: ["projects.status.read", "chat.read", "chat.assistant.read", "chat.send", "chat.issue", "chat.read_state", "identity.self.read", "identity.self.profile_photo.manage", "organization.user_tasks.read", "organization.user_kpi.read", "identity.authorization.read", "workflow.tasks.read", "workflow.tasks.update"],
  design_manager: ["pm.notifications.read", "projects.status.read", "chat.read", "chat.assistant.read", "chat.send", "chat.issue", "chat.read_state", "identity.self.read", "identity.self.profile_photo.manage", "projects.list", "projects.read", "projects.design_workflow.read", "design.task_events.read", "design.task_deadline.update", "organization.team.read", "organization.designer_summary.read", "organization.user_tasks.read", "organization.user_kpi.read", "organization.evaluation.create", "organization.evaluation.read", "audit.project_activity.read", "audit.designer.read", "audit.read", "design.version.read", "design.version_extraction.read", "design.version.approve", "design.version.download", "design.source_page_image.read", "design.section_revision_image.read", "estimation.plan_change_request.read", "estimation.plan_change_request.targets.update", "estimation.plan_change_request.resolve_page", "estimation.plan_page_image.read", "estimation.review_queue.read", "estimation.assignable_designers.read", "estimation.designer_assignment.create", "identity.authorization.read"],
  design_head: ["pm.notifications.read", "projects.status.read", "chat.read", "chat.assistant.read", "chat.send", "chat.issue", "chat.read_state", "identity.self.read", "identity.self.profile_photo.manage", "projects.list", "projects.read", "projects.design_workflow.read", "design.task_events.read", "design.task_deadline.update", "organization.tree.read", "organization.manager_designers.read", "organization.designer_summary.read", "organization.user_tasks.read", "organization.user_kpi.read", "organization.evaluation.create", "organization.evaluation.read", "audit.project_activity.read", "audit.designer.read", "audit.read", "design.version.read", "design.version_extraction.read", "design.version.approve", "design.version.download", "design.source_page_image.read", "design.section_revision_image.read", "estimation.plan_change_request.read", "estimation.plan_change_request.targets.update", "estimation.plan_change_request.resolve_page", "estimation.plan_page_image.read", "identity.authorization.read"],
  vendor: ["pm.evidence.read", "pm.workspace.read", "pm.vendor_notices.respond", "pm.notifications.read", "execution.tracker.read", "execution.work.update", "execution.notifications.read", "identity.self.read", "identity.self.profile_photo.manage", "identity.authorization.read", "projects.status.read", "procurement.vendor_work.read", "procurement.vendor_work.update", "procurement.vendor_work.media.read", "procurement.vendor_work.media.upload"],
  client: ["projects.signoff_agreement.read", "projects.signoff_agreement.accept", "projects.signoff_payments.read", "projects.signoff_payments.submit", "pm.notifications.read", "pm.workspace.read", "projects.design_requirements.act", "identity.project_invitation.accept", "ask_lisno.request", "chat.assistant.request","projects.status.read", "chat.read", "chat.assistant.read", "chat.send", "chat.issue", "chat.read_state", "identity.self.read", "identity.self.profile_photo.manage", "projects.design_workflow.act", "design.plan_response_tasks.read", "projects.list", "projects.client_summary.read", "projects.read", "projects.design_workflow.read", "design.client_latest_approved.read", "design.version.read", "design.version_extraction.read", "design.version.download", "design.client_sections.read", "design.client_section_decision", "design.source_page_image.read", "design.section_revision_image.read", "estimation.design_revision_image.read", "estimation.client_drawings.read", "estimation.client_annotation_draft.save", "estimation.client_drawing_decision", "estimation.client_plan_review.read", "estimation.client_plan_annotation_draft.save", "estimation.client_plan_target_preview", "estimation.client_plan_change_request.create", "estimation.client_plan_change_request.update", "estimation.client_estimate.list", "estimation.client_estimate_pdf.download", "estimation.client_estimate.decision", "procurement.client_work.read", "procurement.client_work.decide", "procurement.vendor_work.media.read", "identity.authorization.read"]
} as const satisfies Record<Role, readonly PermissionCode[]>;

export class AuthorizationConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthorizationConfigurationError";
  }
}

export function isProjectModule(value: unknown): value is ProjectModule {
  return typeof value === "string" && PROJECT_MODULES.some((module) => module === value);
}

export function isRequestableProjectModule(
  value: unknown
): value is RequestableProjectModule {
  return typeof value === "string" &&
    REQUESTABLE_PROJECT_MODULES.some((module) => module === value);
}

export function isPermissionCode(value: unknown): value is PermissionCode {
  return typeof value === "string" &&
    PERMISSION_CODES.some((permission) => permission === value);
}

export function roleMayRequestModule(role: unknown, module: unknown): boolean {
  return isRole(role) &&
    isRequestableProjectModule(module) &&
    REQUESTABLE_MODULES_BY_ROLE[role].some(
      (candidate: RequestableProjectModule) => candidate === module
    );
}

export function hasPermission(role: unknown, permission: unknown): boolean {
  return isRole(role) &&
    isPermissionCode(permission) &&
    ROLE_PERMISSIONS[role].some((candidate) => candidate === permission);
}

if (Object.keys(ROLE_PERMISSIONS).length !== ROLE_CODES.length) {
  throw new AuthorizationConfigurationError("Role permission policy is incomplete.");
}
