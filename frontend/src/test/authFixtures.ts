import {
  AUTHORIZATION_POLICY_VERSION,
  type AuthorizationSnapshot,
  type PermissionCode,
  type Role
} from "../api/authorization-contract";

const BASE_SESSION_PERMISSIONS = [
  "projects.status.read",
  "identity.self.read",
  "identity.authorization.read"
] as const satisfies readonly PermissionCode[];

const DEFAULT_PERMISSIONS_BY_ROLE = {
  super_admin: [
    "workflow_timelines.read",
    "workflow_timelines.update",
    "projects.initiation_defaults.read",
    "projects.initiation_defaults.manage",
    ...BASE_SESSION_PERMISSIONS,
    "projects.list",
    "projects.read",
    "projects.initiate",
    "organization.estimators.read",
    "design.plan_assignment.manage",
    "design.plan_response_tasks.read",
    "design.plan_response_tasks.decide",
    "execution.worker_assignment.override",
    "finance.bucket.read",
    "finance.entry.read",
    "finance.entry.create",
    "identity.users.read",
    "identity.users.update",
    "identity.user_invitations.read",
    "identity.user_invitations.create",
    "identity.user_invitations.resend",
    "identity.user_invitations.revoke",
    "access_request.review.read",
    "access_request.self.read",
    "ai_estimator_knowledge.configuration.read",
    "ai_estimator_knowledge.configuration.create",
    "ai_estimator_knowledge.configuration.update",
    "ai_estimator_knowledge.configuration.lifecycle",
    "ai_estimator_knowledge.quality_control_options.create",
    "ai_estimator_knowledge.context.read",
    "admin.dashboard.read",
    "procurement.vendor_suggestions.read",
    "procurement.vendors.read",
    "procurement.vendor_directory.read",
    "procurement.vendor_access.read",
    "procurement.vendor_access.manage",
    "procurement.vendor_directory.create",
    "procurement.vendor_directory.update",
    "procurement.vendor_directory.lifecycle",
    "procurement.vendor_kpi.read",
    "procurement.vendor_kpi.rate",
    "procurement.vendor_kpi.request",
    "procurement.vendor_induction.read",
    "procurement.vendor_induction.manage",
    "procurement.vendor_induction.request",
    "procurement.vendor_induction.review",
    "procurement.vendor_classification.create",
    "procurement.vendor_basket_proposal.read",
    "procurement.vendor_basket_proposal.create",
    "procurement.vendor_basket_proposal.update",
    "procurement.vendor_basket_proposal.submit",
    "procurement.vendor_allocation_baseline.correct"
  ],
  admin: [
    "projects.initiation_defaults.read",
    ...BASE_SESSION_PERMISSIONS,
    "projects.list",
    "projects.read",
    "projects.initiate",
    "organization.estimators.read",
    "access_request.review.read",
    "access_request.review.decide",
    "project_access_grant.revoke",
    "procurement.vendor_suggestions.read",
    "procurement.vendor_suggestions.manage",
    "procurement.vendors.read"
  ],
  estimator_sales: [
    "projects.initiation_defaults.read",
    ...BASE_SESSION_PERMISSIONS,
    "projects.initiate",
    "estimation.lead.list",
    "estimation.lead.read",
    "estimation.estimate.read"
  ],
  designer: [
    "design.key_collection_reminders.read",
    "design.assignment_requests.read",
    "design.assignment_requests.decide",
    ...BASE_SESSION_PERMISSIONS,
    "projects.list",
    "projects.read",
    "design.plan_task.read",
    "access_request.self.read"
  ],
  procurement: [
    ...BASE_SESSION_PERMISSIONS,
    "projects.list",
    "projects.read",
    "projects.design_workflow.read",
    "workflow.tasks.read",
    "workflow.tasks.update",
    "procurement.material_configuration.read",
    "procurement.material_configuration.manage",
    "procurement.dashboard.read",
    "procurement.workspace.read",
    "procurement.items.read",
    "procurement.items.manage",
    "procurement.vendors.read",
    "procurement.vendors.create",
    "procurement.vendor_suggestions.read",
    "procurement.expense.create",
    "procurement.document.read",
    "procurement.vendor_directory.read",
    "procurement.vendor_access.read",
    "procurement.vendor_access.manage",
    "procurement.vendor_directory.create",
    "procurement.vendor_directory.update",
    "procurement.vendor_directory.lifecycle",
    "procurement.vendor_kpi.read",
    "procurement.vendor_kpi.rate",
    "procurement.vendor_kpi.request",
    "procurement.vendor_induction.read",
    "procurement.vendor_induction.manage",
    "procurement.vendor_induction.request",
    "procurement.vendor_induction.review",
    "procurement.vendor_classification.create",
    "procurement.vendor_basket_proposal.read",
    "procurement.vendor_basket_proposal.create",
    "procurement.vendor_basket_proposal.update",
    "procurement.vendor_basket_proposal.submit",
    "procurement.vendor_allocation_baseline.correct",
    "access_request.self.read"
  ],
  program_manager: [],
  finance_head: [
    ...BASE_SESSION_PERMISSIONS,
    "workflow.tasks.read",
    "workflow.tasks.update",
    "finance.bucket.read",
    "finance.entry.read",
    "finance.entry.create",
    "access_request.self.read"
  ],
  site_manager: [
    "pm.estimates.read", "pm.vendor_suggestions.read", "pm.vendor_suggestions.manage",
    ...BASE_SESSION_PERMISSIONS,
    "projects.list", "projects.read", "projects.design_workflow.read",
    "execution.tracker.read", "execution.verify", "execution.staff.manage",
    "procurement.site_completion.manage", "chat.read",
    "pm.workspace.read", "pm.performance.read", "pm.leaderboard.read", "pm.bonus.read",
    "procurement.work_order_approval.read",
    "procurement.work_order_approval.decide",
    "workflow.tasks.read",
    "workflow.tasks.update",
    "access_request.self.read"
  ],
  worker_electrician: [...BASE_SESSION_PERMISSIONS, "workflow.tasks.read", "workflow.tasks.update"],
  worker_plumber: [...BASE_SESSION_PERMISSIONS, "workflow.tasks.read", "workflow.tasks.update"],
  worker_carpenter: [...BASE_SESSION_PERMISSIONS, "workflow.tasks.read", "workflow.tasks.update"],
  worker_painter: [...BASE_SESSION_PERMISSIONS, "workflow.tasks.read", "workflow.tasks.update"],
  worker_civil: [...BASE_SESSION_PERMISSIONS, "workflow.tasks.read", "workflow.tasks.update"],
  worker_other: [...BASE_SESSION_PERMISSIONS, "workflow.tasks.read", "workflow.tasks.update"],
  design_manager: [
    ...BASE_SESSION_PERMISSIONS,
    "organization.team.read",
    "organization.designer_summary.read",
    "projects.read"
  ],
  design_head: [
    ...BASE_SESSION_PERMISSIONS,
    "organization.tree.read",
    "organization.designer_summary.read",
    "projects.read"
  ],
  vendor: [...BASE_SESSION_PERMISSIONS, "procurement.vendor_work.read"],
  client: [
    ...BASE_SESSION_PERMISSIONS,
    "ask_lisno.request",
    "projects.client_summary.read",
    "projects.read"
  ]
} as const satisfies Readonly<Record<Role, readonly PermissionCode[]>>;

export function authorizationFor(
  role: Role,
  permissions: readonly PermissionCode[] = DEFAULT_PERMISSIONS_BY_ROLE[role]
): AuthorizationSnapshot {
  return Object.freeze({
    role,
    policyVersion: AUTHORIZATION_POLICY_VERSION,
    permissions: Object.freeze([...permissions])
  });
}
