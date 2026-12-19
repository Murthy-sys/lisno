import {
  BriefcaseBusiness,
  Building2,
  ClipboardCheck,
  FolderKanban,
  House,
  KeyRound,
  LayoutDashboard,
  MailCheck,
  MessagesSquare,
  Palette,
  Settings2,
  ShoppingCart,
  TrendingUp,
  UsersRound,
  WalletCards,
  type LucideIcon
} from "lucide-react";

import {
  ROLE_CODES,
  WORKER_ROLES,
  type PermissionCode,
  type Role
} from "../api/authorization-contract";

export interface NavigationItem {
  readonly label: string;
  readonly to: string;
  readonly end: boolean;
  readonly icon: LucideIcon;
}

export interface NavigationGroupChild extends NavigationItem {
  readonly sidebarIcon: "procurement-dashboard" | "procurement-vendors";
}

export const NAVIGATION_GROUPS = {
  procurement: { label: "Procurement", icon: ShoppingCart }
} as const;

export interface RegisteredFrontendRoute {
  readonly path: string;
  readonly permission: PermissionCode | null;
  readonly rolePermissions?: Readonly<Partial<Record<Role, PermissionCode>>>;
  readonly presentationRoles: readonly Role[];
  readonly navigation: {
    readonly roles: readonly Role[];
    readonly item: NavigationItem;
    readonly labels?: Readonly<Partial<Record<Role, string>>>;
  } | null;
  readonly groupNavigation?: {
    readonly group: keyof typeof NAVIGATION_GROUPS;
    readonly roles: readonly Role[];
    readonly permission?: PermissionCode;
    readonly item: NavigationGroupChild;
  };
}

export const ROUTE_REGISTRY = [
  { path: "/inspections", permission: "inspection.tasks.read", presentationRoles: ["site_manager", "designer"], navigation: { roles: ["site_manager", "designer"], item: { label: "Inspection tasks", to: "/inspections", end: true, icon: ClipboardCheck } } },
  { path: "/projects/:projectId/inspections", permission: "inspection.tasks.read", presentationRoles: ["site_manager", "designer"], navigation: null },
  { path: "/execution", permission: "execution.tracker.read", presentationRoles: ["super_admin", "site_manager", "procurement"], navigation: { roles: ["super_admin", "site_manager", "procurement"], labels: { site_manager: "Dashboard" }, item: { label: "Execution", to: "/execution", end: true, icon: ClipboardCheck } } },
  { path: "/projects/:projectId/estimations", permission: "pm.estimates.read", presentationRoles: ["site_manager"], navigation: null },
  { path: "/projects/:projectId/execution", permission: "execution.tracker.read", presentationRoles: ["super_admin", "site_manager", "procurement"], navigation: null },
  { path: "/project-messages", permission: "chat.read", presentationRoles: ROLE_CODES, navigation: { roles: ROLE_CODES, item: { label: "Project messages", to: "/project-messages", end: true, icon: MessagesSquare } } },
  { path: "/project-manager/leaderboard", permission: "pm.leaderboard.read", presentationRoles: ["site_manager"], navigation: { roles: ["site_manager"], item: { label: "Leaderboard", to: "/project-manager/leaderboard", end: true, icon: UsersRound } } },
  { path: "/project-manager/bonus", permission: "pm.bonus.read", presentationRoles: ["site_manager"], navigation: { roles: ["site_manager"], item: { label: "My Bonus", to: "/project-manager/bonus", end: true, icon: WalletCards } } },
  { path: "/projects/:projectId/messages", permission: "chat.read", presentationRoles: ROLE_CODES, navigation: null },
  { path: "/designer", permission: "projects.list", presentationRoles: ["designer"], navigation: { roles: ["designer"], item: { label: "Workspace", to: "/designer", end: true, icon: LayoutDashboard } } },
  { path: "/designer/design-plans", permission: "design.plan_task.read", presentationRoles: ["designer"], navigation: { roles: ["designer"], item: { label: "Design plans", to: "/designer/design-plans", end: true, icon: Palette } } },
  { path: "/designer/cost-approval-history", permission: "design.custom_costing.read", presentationRoles: ["designer"], navigation: { roles: ["designer"], item: { label: "Cost approval history", to: "/designer/cost-approval-history", end: true, icon: ClipboardCheck } } },
  { path: "/designer/custom-costing", permission: "design.custom_costing.read", presentationRoles: ["designer"], navigation: null },
  { path: "/designer/custom-costing/:estimateId", permission: "design.custom_costing.read", presentationRoles: ["designer"], navigation: null },
  { path: "/designer/projects/:projectId", permission: "projects.read", presentationRoles: ["designer"], navigation: null },
  { path: "/manager", permission: "organization.team.read", presentationRoles: ["design_manager"], navigation: { roles: ["design_manager"], item: { label: "Team", to: "/manager", end: true, icon: UsersRound } } },
  { path: "/manager/designers/:designerId", permission: "organization.designer_summary.read", presentationRoles: ["design_manager"], navigation: null },
  { path: "/manager/projects/:projectId", permission: "projects.read", presentationRoles: ["design_manager"], navigation: null },
  { path: "/head", permission: "organization.tree.read", presentationRoles: ["design_head"], navigation: { roles: ["design_head"], item: { label: "Organization", to: "/head", end: true, icon: Building2 } } },
  { path: "/head/designers/:designerId", permission: "organization.designer_summary.read", presentationRoles: ["design_head"], navigation: null },
  { path: "/head/projects/:projectId", permission: "projects.read", presentationRoles: ["design_head"], navigation: null },
  { path: "/estimator-sales", permission: "estimation.lead.list", presentationRoles: ["estimator_sales"], navigation: { roles: ["estimator_sales"], item: { label: "Leads & estimates", to: "/estimator-sales", end: true, icon: BriefcaseBusiness } } },
  { path: "/estimator-sales/performance", permission: "sales.performance.read", presentationRoles: ["estimator_sales"], navigation: { roles: ["estimator_sales"], item: { label: "My performance", to: "/estimator-sales/performance", end: true, icon: TrendingUp } } },
  { path: "/estimator-sales/leads/:leadId", permission: "estimation.lead.read", presentationRoles: ["estimator_sales", "designer"], navigation: null },
  { path: "/estimator-sales/leads/:leadId/estimate", permission: "estimation.estimate.read", presentationRoles: ["estimator_sales", "designer"], navigation: null },
  { path: "/client", permission: "projects.client_summary.read", presentationRoles: ["client"], navigation: { roles: ["client"], item: { label: "My projects", to: "/client", end: true, icon: FolderKanban } } },
  { path: "/client/projects/:projectId", permission: "projects.read", presentationRoles: ["client"], navigation: null },
  { path: "/projects/:projectId/quotation", permission: "estimation.quotation.read", rolePermissions: { client: "estimation.client_estimate.list" }, presentationRoles: ["client", "designer"], navigation: null },
  { path: "/vendor", permission: "procurement.vendor_work.read", presentationRoles: ["vendor"], navigation: { roles: ["vendor"], item: { label: "My work", to: "/vendor", end: true, icon: ClipboardCheck } } },
  { path: "/vendor/projects", permission: "procurement.vendor_work.read", presentationRoles: ["vendor"], navigation: { roles: ["vendor"], item: { label: "All Projects", to: "/vendor/projects", end: false, icon: FolderKanban } } },
  { path: "/vendor/projects/:projectId", permission: "procurement.vendor_work.read", presentationRoles: ["vendor"], navigation: null },
  { path: "/admin/dashboard", permission: "admin.dashboard.read", presentationRoles: ["super_admin"], navigation: { roles: ["super_admin"], item: { label: "Dashboard", to: "/admin/dashboard", end: true, icon: LayoutDashboard } } },
  { path: "/admin/projects", permission: "projects.list", presentationRoles: ["admin", "super_admin"], navigation: { roles: ["admin", "super_admin"], item: { label: "My Projects", to: "/admin/projects", end: true, icon: FolderKanban }, labels: { super_admin: "All Projects" } } },
  { path: "/admin/projects/:projectId", permission: "projects.read", presentationRoles: ["admin", "super_admin"], navigation: null },
  { path: "/admin/users", permission: "identity.users.read", presentationRoles: ["super_admin"], navigation: { roles: ["super_admin"], item: { label: "Users", to: "/admin/users", end: true, icon: UsersRound } } },
  { path: "/admin/configuration/estimation", permission: "ai_estimator_knowledge.configuration.read", presentationRoles: ["super_admin"], navigation: { roles: ["super_admin"], item: { label: "Configuration", to: "/admin/configuration/estimation", end: false, icon: Settings2 } } },
  { path: "/admin/procurement", permission: "procurement.vendor_suggestions.read", presentationRoles: ["admin", "super_admin"], navigation: { roles: ["admin"], item: { label: "Procurement", to: "/admin/procurement", end: true, icon: ShoppingCart } }, groupNavigation: { group: "procurement", roles: ["super_admin"], permission: "procurement.vendor_directory.read", item: { label: "Dashboard", to: "/admin/procurement", end: true, icon: LayoutDashboard, sidebarIcon: "procurement-dashboard" } } },
  { path: "/admin/procurement/material-configuration", permission: "ai_estimator_knowledge.configuration.read", presentationRoles: ["super_admin"], navigation: null, groupNavigation: { group: "procurement", roles: ["super_admin"], item: { label: "Material Configuration", to: "/admin/procurement/material-configuration", end: true, icon: Settings2, sidebarIcon: "procurement-dashboard" } } },
  { path: "/admin/procurement/vendors", permission: "procurement.vendor_directory.read", presentationRoles: ["super_admin"], navigation: null, groupNavigation: { group: "procurement", roles: ["super_admin"], item: { label: "Vendors", to: "/admin/procurement/vendors", end: true, icon: UsersRound, sidebarIcon: "procurement-vendors" } } },
  { path: "/admin/procurement/vendors/:vendorId", permission: "procurement.vendor_kpi.read", presentationRoles: ["super_admin"], navigation: null },
  { path: "/admin/purchase-orders", permission: "procurement.purchase_orders.approve", presentationRoles: ["super_admin"], navigation: { roles: ["super_admin"], item: { label: "Purchase orders", to: "/admin/purchase-orders", end: true, icon: ShoppingCart } } },
  { path: "/admin/procurement/projects/:projectId/lifecycle", permission: "procurement.lifecycle.oversight", presentationRoles: ["super_admin"], navigation: null },
  { path: "/admin/project-completion", permission: "procurement.project_completion.decide", presentationRoles: ["super_admin"], navigation: { roles: ["super_admin"], item: { label: "Project completion", to: "/admin/project-completion", end: true, icon: ClipboardCheck } } },
  { path: "/procurement", permission: "procurement.workspace.read", presentationRoles: ["procurement"], navigation: null, groupNavigation: { group: "procurement", roles: ["procurement"], item: { label: "Projects", to: "/procurement", end: true, icon: LayoutDashboard, sidebarIcon: "procurement-dashboard" } } },
  { path: "/work-order-approvals", permission: "procurement.work_order_approval.read", presentationRoles: ["site_manager", "designer", "procurement", "finance_head", "super_admin"], navigation: { roles: ["designer", "procurement", "finance_head", "super_admin"], item: { label: "Work order approvals", to: "/work-order-approvals", end: true, icon: ClipboardCheck } } },
  { path: "/procurement/material-configuration", permission: "procurement.material_configuration.read", presentationRoles: ["procurement"], navigation: null, groupNavigation: { group: "procurement", roles: ["procurement"], item: { label: "Material Configuration", to: "/procurement/material-configuration", end: true, icon: Settings2, sidebarIcon: "procurement-dashboard" } } },
  { path: "/procurement/vendors", permission: "procurement.vendor_directory.read", presentationRoles: ["procurement"], navigation: null, groupNavigation: { group: "procurement", roles: ["procurement"], item: { label: "Vendors", to: "/procurement/vendors", end: true, icon: UsersRound, sidebarIcon: "procurement-vendors" } } },
  { path: "/procurement/vendors/:vendorId", permission: "procurement.vendor_kpi.read", presentationRoles: ["procurement"], navigation: null },
  { path: "/procurement/requests", permission: "procurement.vendor_directory.read", presentationRoles: ["procurement"], navigation: null, groupNavigation: { group: "procurement", roles: ["procurement"], item: { label: "All my requests", to: "/procurement/requests", end: true, icon: ClipboardCheck, sidebarIcon: "procurement-dashboard" } } },
  { path: "/admin/configuration/estimation/items/:itemId", permission: "ai_estimator_knowledge.configuration.read", presentationRoles: ["super_admin"], navigation: null },
  { path: "/admin/configuration/estimation/reusable-values", permission: "ai_estimator_knowledge.configuration.read", presentationRoles: ["super_admin"], navigation: null },
  { path: "/admin/configuration/estimation/workflow-timelines", permission: "workflow_timelines.read", presentationRoles: ["super_admin"], navigation: null },
  { path: "/admin/client-responses", permission: "estimation.client_response_tasks.read", presentationRoles: ["admin", "super_admin"], navigation: { roles: ["admin", "super_admin"], item: { label: "Client responses", to: "/admin/client-responses", end: true, icon: MailCheck } } },
  { path: "/admin/client-responses/:roundId", permission: "estimation.client_response_tasks.read", presentationRoles: ["admin", "super_admin"], navigation: null },
  { path: "/admin/design-approvals", permission: "design.plan_response_tasks.read", presentationRoles: ["admin", "super_admin"], navigation: { roles: ["admin", "super_admin"], item: { label: "Design approvals", to: "/admin/design-approvals", end: true, icon: Palette } } },
  { path: "/admin/estimate-item-reviews", permission: "estimation.item_reviews.decide", presentationRoles: ["super_admin"], navigation: { roles: ["super_admin"], item: { label: "Estimate item reviews", to: "/admin/estimate-item-reviews", end: true, icon: ClipboardCheck } } },
  { path: "/admin/sales-performance", permission: "sales.performance.read", presentationRoles: ["super_admin"], navigation: { roles: ["super_admin"], item: { label: "Sales team performance", to: "/admin/sales-performance", end: true, icon: TrendingUp } } },
  { path: "/admin/case-studies", permission: "sales.cases.library", presentationRoles: ["super_admin"], navigation: { roles: ["super_admin"], item: { label: "Case studies", to: "/admin/case-studies", end: true, icon: FolderKanban } } },
  { path: "/admin/sales-benchmarks", permission: "sales.benchmarks.read", presentationRoles: ["admin", "super_admin"], navigation: { roles: ["admin", "super_admin"], item: { label: "Sales benchmarks", to: "/admin/sales-benchmarks", end: true, icon: TrendingUp } } },
  { path: "/admin/access-requests", permission: "access_request.review.read", presentationRoles: ["admin", "super_admin"], navigation: { roles: ["admin", "super_admin"], item: { label: "Access requests", to: "/admin/access-requests", end: true, icon: ClipboardCheck } } },
  { path: "/procurement/projects/:projectId", permission: "procurement.workspace.read", presentationRoles: ["procurement"], navigation: null },
  { path: "/finance", permission: "finance.bucket.read", presentationRoles: ["finance_head", "super_admin"], navigation: { roles: ["finance_head", "super_admin"], item: { label: "Finance", to: "/finance", end: true, icon: WalletCards } } },
  { path: "/finance/projects/:projectId", permission: "finance.bucket.read", presentationRoles: ["finance_head", "super_admin"], navigation: null },
  { path: "/access-requests/mine", permission: "access_request.self.read", presentationRoles: ["designer", "procurement", "finance_head", "site_manager", "super_admin"], navigation: { roles: ["designer", "procurement", "finance_head"], item: { label: "My access requests", to: "/access-requests/mine", end: true, icon: KeyRound } } },
  { path: "/home", permission: "workflow.tasks.read", presentationRoles: ["procurement", "finance_head", "site_manager", ...WORKER_ROLES], navigation: { roles: ["procurement", "finance_head", ...WORKER_ROLES], labels: { procurement: "Dashboard" }, item: { label: "Home", to: "/home", end: true, icon: House } } },
  { path: "/access-denied", permission: null, presentationRoles: ROLE_CODES, navigation: null }
] as const satisfies readonly RegisteredFrontendRoute[];

export type RegisteredFrontendPath = (typeof ROUTE_REGISTRY)[number]["path"];

export function registeredRoute(path: RegisteredFrontendPath) {
  const route = ROUTE_REGISTRY.find((candidate) => candidate.path === path);
  if (!route) throw new Error(`Unregistered frontend route: ${path}`);
  return route;
}
