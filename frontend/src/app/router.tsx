import { AssignedInspectionPage } from "../features/inspections/AssignedInspectionPage";
import { ProcurementLifecycleOversightPage } from "../features/admin/ProcurementLifecycleOversightPage";
import { ProjectManagerEstimationsPage } from "../features/project-manager/ProjectManagerEstimationsPage";
import { ProjectManagerDashboard, ProjectManagerProjectPage } from "../features/project-manager/ProjectManagerWorkspace";
import { ProjectManagerLeaderboard, ProjectManagerBonus } from "../features/project-manager/PMPerformancePages";
import {
  createBrowserRouter,
  RouterProvider,
  Route,
  Routes,
  Navigate,
  useLocation,
  useNavigationType,
  useParams,
} from "react-router-dom";
import { useState, type ReactNode } from "react";

import type { Role } from "../api/types";
import { roleHomePath, safeReturnPath } from "./routePaths";
import {
  registeredRoute,
  type RegisteredFrontendPath
} from "./routeRegistry";
import { AccessDeniedPage } from "../auth/AccessDeniedPage";
import { AuthRouteState } from "../auth/AuthRouteState";
import { useAuth } from "../auth/AuthProvider";
import { LoginPage } from "../auth/LoginPage";
import { InvitationAcceptancePage } from "../auth/InvitationAcceptancePage";
import { ProjectInvitationAcceptancePage } from "../auth/ProjectInvitationAcceptancePage";
import { ForgotPasswordPage } from "../auth/ForgotPasswordPage";
import { PasswordResetPage } from "../auth/PasswordResetPage";
import { PermissionRoute } from "../auth/PermissionRoute";
import { SignupPage } from "../auth/SignupPage";
import { ProtectedRoute } from "../auth/ProtectedRoute";
import { AppShell } from "../components/layout/AppShell";
import { ProjectChatLayout, ProjectMessagesListPage, ProjectMessagesPage } from "../features/messages";
import { RouteFocusManager } from "../components/layout/RouteFocusManager";
import { StatusBadge } from "../components/ui/StatusBadge";
import { DesignerDashboard } from "../features/designer/DesignerDashboard";
import { DesignerDesignPlanTasksPage } from "../features/designer/DesignerDesignPlanTasksPage";
import { DesignerCustomCostingPage, DesignerCustomCostingQueue } from "../features/designer/DesignerCustomCostingPage";
import { DesignerCostApprovalHistoryPage } from "../features/designer/DesignerCostApprovalHistoryPage";
import { ProjectWorkspace } from "../features/designer/ProjectWorkspace";
import { ManagerDashboard } from "../features/manager/ManagerDashboard";
import { DesignerDetail } from "../features/manager/DesignerDetail";
import { ManagementProjectWorkspace } from "../features/manager/ManagementProjectWorkspace";
import { HeadDashboard } from "../features/head/HeadDashboard";
import { ClientDashboard } from "../features/client/ClientDashboard";
import { ClientProject } from "../features/client/ClientProject";
import { LeadDashboard } from "../features/leads/LeadDashboard";
import { LeadDetail } from "../features/leads/LeadDetail";
import { LeadEstimateWorkspace } from "../features/leads/LeadEstimateWorkspace";
import { ProjectQuotationWorkspace } from "../features/estimates/ProjectQuotationWorkspace";
import { UserDirectoryPage } from "../features/admin/UserDirectoryPage";
import { AdminProjectsPage } from "../features/admin/AdminProjectsPage";
import { AdminProjectDetailPage } from "../features/admin/AdminProjectDetailPage";
import { ClientResponseInboxPage } from "../features/admin/ClientResponseInboxPage";
import { ClientResponseTaskDetailPage } from "../features/admin/ClientResponseTaskDetailPage";
import { DesignPlanResponseInboxPage } from "../features/admin/DesignPlanResponseInboxPage";
import { AccessRequestInboxPage } from "../features/access/AccessRequestInboxPage";
import { MyAccessRequestsPage } from "../features/access/MyAccessRequestsPage";
import { NeutralHomePage } from "../features/home/NeutralHomePage";
import { KpiPanel } from "../components/kpi/KpiPanel";
import { PageHeader } from "../components/ui/PageHeader";
import { OperationalTaskQueue } from "../features/workflow/OperationalTaskQueue";
import { FinanceOverviewPage } from "../features/finance/FinanceOverviewPage";
import { FinanceProjectPage } from "../features/finance/FinanceProjectPage";
import { ProcurementProjectPage } from "../features/procurement/ProcurementProjectPage";
import { ProcurementMaterialConfigurationPage } from "../features/procurement/ProcurementMaterialConfigurationPage";
import { ProcurementWorkspace } from "../features/procurement/ProcurementWorkspace";
import { ProcurementProjectsDashboard } from "../features/procurement/ProcurementProjectsDashboard";
import { ProcurementManagementPage } from "../features/procurement/ProcurementManagementPage";
import { ProcurementDashboardPage } from "../features/procurement/ProcurementDashboardPage";
import { ProcurementRequestsPage } from "../features/procurement/ProcurementRequestsPage";
import { ProcurementVendorDirectory } from "../features/procurement/ProcurementVendorDirectory";
import { SuperAdminPurchaseOrdersPage } from "../features/procurement/SuperAdminPurchaseOrdersPage";
import { ExecutionPortfolioPage, ProjectExecutionPage } from "../features/execution/ExecutionWorkspace";
import { VendorProjectsPage } from "../features/vendor/VendorProjectsPage";
import { VendorProjectDetailPage } from "../features/vendor/VendorProjectDetailPage";
import { VendorWorkPage } from "../features/vendor/VendorWorkPage";
import { VendorKpiStaffPage } from "../features/procurement/VendorKpiStaffPage";
import { VendorKpiPublicPage } from "../features/procurement/VendorKpiPublicPage";
import { VendorInductionPublicPage } from "../features/procurement/VendorInductionPublicPage";
import { VendorBoqPublicPage } from "../features/procurement/VendorBoqPublicPage";
import { ProcurementBasketApprovalQueue } from "../features/procurement/ProcurementBasketApprovalQueue";
import { WorkflowTimelinesPage } from "../features/workflow-timelines/WorkflowTimelinesPage";
import { KnowledgeBaseIndexPage } from "../features/ai-estimator-knowledge/KnowledgeBaseIndexPage";
import { KnowledgeItemWorkspacePage } from "../features/ai-estimator-knowledge/KnowledgeItemWorkspacePage";
import { KnowledgeReusableValuesPage } from "../features/ai-estimator-knowledge/KnowledgeReusableValuesPage";
import { SuperAdminDashboardPage } from "../features/admin/dashboard/SuperAdminDashboardPage";
import { ProjectCompletionPage } from "../features/admin/ProjectCompletionPage";
import { EstimateItemReviewInbox } from "../features/leads/EstimateItemReviewInbox";
import { SalesPerformancePage } from "../features/sales-performance/SalesPerformancePage";
import { CaseStudyLibrary } from "../features/case-studies/CaseStudies";
import { SalesBenchmarksPage } from "../features/sales-benchmarks/SalesBenchmarksPage";

interface RoleHomeContent {
  heading: string;
  eyebrow: string;
  description: string;
  status: string;
}

const roleHomeContent: Record<Role, RoleHomeContent> = {
  super_admin: {
    heading: "Super Admin workspace",
    eyebrow: "Organization administration",
    description: "Your global administration tools are being prepared.",
    status: "Ready for staged access"
  },
  admin: {
    heading: "Sales Manager workspace",
    eyebrow: "Project administration",
    description: "Your project administration tools are being prepared.",
    status: "Ready for staged access"
  },
  designer: {
    heading: "Designer workspace",
    eyebrow: "My design operations",
    description:
      "Your active projects, upcoming tasks, risk signals, and KPI story will live here.",
    status: "Ready for project work"
  },
  design_manager: {
    heading: "Design manager workspace",
    eyebrow: "Team design operations",
    description:
      "Designer workload, deadlines, performance, and evaluations will live here.",
    status: "Ready for team oversight"
  },
  design_head: {
    heading: "Design head workspace",
    eyebrow: "Organization design operations",
    description:
      "Manager teams, organization health, and evaluation coverage will live here.",
    status: "Ready for organization review"
  },
  estimator_sales: { heading: "Sales workspace", eyebrow: "Lead operations", description: "Your leads and estimates will live here.", status: "Ready for lead work" },
  procurement: {
    heading: "Procurement dashboard",
    eyebrow: "Procurement",
    description: "Your authorized procurement work will appear here.",
    status: "Ready for staged access"
  },
  program_manager: {
    heading: "Program Manager workspace",
    eyebrow: "Project execution",
    description: "Track commitments, daily reports and verification for your projects.",
    status: "Ready for project oversight"
  },
  vendor: {
    heading: "Vendor workspace",
    eyebrow: "Assigned orders and work",
    description: "Review approved orders and update your assigned work.",
    status: "Ready for assigned work"
  },
  finance_head: {
    heading: "Finance Manager workspace",
    eyebrow: "Project finance",
    description: "Your authorized finance work will appear here.",
    status: "Ready for staged access"
  },
  site_manager: {
    heading: "Project Manager workspace",
    eyebrow: "Project execution",
    description: "Your authorized execution work will appear here.",
    status: "Ready for staged access"
  },
  worker_electrician: {
    heading: "Electrician workspace",
    eyebrow: "Site work",
    description: "Your assigned electrical work will appear here.",
    status: "Ready for staged access"
  },
  worker_plumber: {
    heading: "Plumber workspace",
    eyebrow: "Site work",
    description: "Your assigned plumbing work will appear here.",
    status: "Ready for staged access"
  },
  worker_carpenter: {
    heading: "Carpenter workspace",
    eyebrow: "Site work",
    description: "Your assigned carpentry work will appear here.",
    status: "Ready for staged access"
  },
  worker_painter: {
    heading: "Painter workspace",
    eyebrow: "Site work",
    description: "Your assigned painting work will appear here.",
    status: "Ready for staged access"
  },
  worker_civil: {
    heading: "Civil Worker workspace",
    eyebrow: "Site work",
    description: "Your assigned civil work will appear here.",
    status: "Ready for staged access"
  },
  worker_other: {
    heading: "Other Worker workspace",
    eyebrow: "Site work",
    description: "Your assigned project work will appear here.",
    status: "Ready for staged access"
  },
  client: {
    heading: "Client workspace",
    eyebrow: "My projects",
    description:
      "Approved plans, floor progress, and project delivery updates will live here.",
    status: "Ready for approved updates"
  }
};

export function roleHomeContentFor(role: Role): Readonly<RoleHomeContent> {
  return roleHomeContent[role];
}

function RoleLanding({ role }: { role: Role }) {
  const content = roleHomeContentFor(role);
  const auth = useAuth();

  return (
    <section className={`role-landing${role === "procurement" ? " procurement-reference-landing" : ""}`} aria-labelledby="workspace-title">
      {role !== "procurement" ? <PageHeader
        id="workspace-title"
        eyebrow={content.eyebrow}
        title={content.heading}
        description={`Welcome, ${auth.user?.name ?? ""}.`}
        metadata={<StatusBadge label={content.status} tone="success" />}
      /> : null}
      {/*
        No placeholder panel here: every role that reaches /home also renders
        the queue below, which carries its own empty state. The old card sat
        above real tasks announcing that work "will appear here".
      */}
      {role === "procurement" ? <ProcurementProjectsDashboard /> : null}
      {auth.user ? <KpiPanel userId={auth.user.id} presentation={role === "procurement" ? "procurement" : undefined} /> : null}
      {[
        "finance_head",
        "site_manager",
        "worker_electrician",
        "worker_plumber",
        "worker_carpenter",
        "worker_painter",
        "worker_civil",
        "worker_other"
      ].includes(role) ? <OperationalTaskQueue role={role} /> : null}
    </section>
  );
}

function CurrentRoleLanding() {
  const auth = useAuth();

  if (auth.user?.role === "site_manager") return <Navigate to="/execution" replace />;
  return auth.user ? <RoleLanding role={auth.user.role} /> : null;
}

function ExecutionPortfolioRoute() {
  const { user } = useAuth();
  return user?.role === "site_manager" ? <ProjectManagerDashboard /> : <ExecutionPortfolioPage />;
}

function LeadEstimateRoute({ editor = false }: { editor?: boolean }) {
  const { user } = useAuth();
  const returnTo = user?.role === "designer" ? "/designer/design-plans" : undefined;
  return editor ? <LeadEstimateWorkspace returnTo={returnTo} /> : <LeadDetail returnTo={returnTo} />;
}

function ProjectExecutionRoute() {
  const { user } = useAuth();
  const { projectId } = useParams();
  return user?.role === "site_manager" ? <ProjectManagerProjectPage key={projectId} /> : <ProjectExecutionPage />;
}

function LoginRoute() {
  const auth = useAuth();
  const location = useLocation();

  if (auth.status === "restoring") {
    return (
      <AuthRouteState
        title="Welcome back"
        state="loading"
        message="Restoring your session…"
      />
    );
  }
  if (auth.status === "authenticated" && auth.user) {
    const locationState = location.state as { from?: unknown } | null;
    const from = typeof locationState?.from === "string" ? locationState.from : null;
    return (
      <Navigate
        to={safeReturnPath(auth.user.role, from)}
        replace
        state={{ routeFocus: true }}
      />
    );
  }
  return <LoginPage />;
}

function SignupRoute() {
  const auth = useAuth();
  const location = useLocation();
  const navigationType = useNavigationType();

  if (auth.status === "restoring") {
    return (
      <AuthRouteState
        title="Create your client account"
        state="loading"
        message="Restoring your session…"
      />
    );
  }
  if (auth.status === "authenticated" && auth.user) {
    const signupState = location.state as { signupRouteFocus?: unknown } | null;
    return (
      <Navigate
        to={roleHomePath(auth.user.role)}
        replace
        state={
          signupState?.signupRouteFocus === true &&
          navigationType === "REPLACE"
            ? { routeFocus: true }
            : undefined
        }
      />
    );
  }
  return <SignupPage />;
}

function HomeRedirect() {
  const auth = useAuth();

  if (auth.status === "restoring") {
    return (
      <AuthRouteState
        title="Opening your workspace"
        state="loading"
        message="Restoring your session…"
      />
    );
  }
  if (auth.status === "error") {
    return (
      <AuthRouteState
        title="Opening your workspace"
        state="error"
        message="We couldn't restore your session."
        action={{ label: "Try again", onAction: () => void auth.restore() }}
      />
    );
  }
  return (
    <Navigate
      to={
        auth.status === "authenticated" && auth.user
          ? roleHomePath(auth.user.role)
          : "/login"
      }
      replace
    />
  );
}

const stagedElements = {
  "/admin/dashboard": <SuperAdminDashboardPage />,
  "/admin/projects": <AdminProjectsPage />,
  "/admin/projects/:projectId": <AdminProjectDetailPage />,
  "/admin/users": <UserDirectoryPage />,
  "/admin/configuration/estimation": <KnowledgeBaseIndexPage />,
  "/admin/configuration/estimation/items/:itemId": <KnowledgeItemWorkspacePage />,
  "/admin/configuration/estimation/reusable-values": <KnowledgeReusableValuesPage />,
  "/admin/configuration/estimation/workflow-timelines": <WorkflowTimelinesPage />,
  "/admin/client-responses": <ClientResponseInboxPage />,
  "/admin/client-responses/:roundId": <ClientResponseTaskDetailPage />,
  "/admin/design-approvals": <DesignPlanResponseInboxPage />,
  "/admin/access-requests": <AccessRequestInboxPage />,
  "/finance": <FinanceOverviewPage />,
  "/finance/projects/:projectId": <FinanceProjectPage />,
  "/access-requests/mine": <MyAccessRequestsPage />
} as const satisfies Partial<Record<RegisteredFrontendPath, ReactNode>>;

function registeredElement(path: RegisteredFrontendPath, children: ReactNode) {
  const route = registeredRoute(path);
  if (route.permission === null) return children;

  return (
    <PermissionRoute
      permission={route.permission}
      rolePermissions={"rolePermissions" in route ? route.rolePermissions : undefined}
      presentationRoles={route.presentationRoles}
    >
      {children}
    </PermissionRoute>
  );
}

function AdminProcurementLanding() {
  const auth = useAuth();
  return auth.user?.role === "super_admin" ? (
    <PermissionRoute permission="procurement.vendor_directory.read" presentationRoles={["super_admin"]}>
      <ProcurementDashboardPage />
    </PermissionRoute>
  ) : <ProcurementManagementPage />;
}

function VendorDirectoryRoute() {
  return <section className="vendor-procurement" aria-labelledby="vendor-procurement-title"><ProcurementVendorDirectory /></section>;
}

export function AppRoutes() {
  return (
    <>
      <RouteFocusManager />
      <Routes>
      <Route path="/login" element={<LoginRoute />} />
      <Route path="/signup" element={<SignupRoute />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<PasswordResetPage />} />
      <Route path="/vendor-kpi" element={<VendorKpiPublicPage />} />
      <Route path="/vendor-induction" element={<VendorInductionPublicPage />} />
      <Route path="/vendor-boq" element={<VendorBoqPublicPage />} />
      <Route path="/accept-invitation" element={<InvitationAcceptancePage />} />
      <Route path="/accept-project-invitation" element={<ProjectInvitationAcceptancePage />} />
      <Route path="/" element={<HomeRedirect />} />
      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route
          path="/home"
          element={registeredElement("/home", <CurrentRoleLanding />)}
        />
        <Route path="/admin/procurement" element={registeredElement("/admin/procurement", <AdminProcurementLanding />)} />
        <Route path="/admin/procurement/material-configuration" element={registeredElement("/admin/procurement/material-configuration", <ProcurementMaterialConfigurationPage />)} />
        <Route path="/admin/procurement/vendors" element={registeredElement("/admin/procurement/vendors", <VendorDirectoryRoute />)} />
        <Route path="/admin/procurement/vendors/:vendorId" element={registeredElement("/admin/procurement/vendors/:vendorId", <VendorKpiStaffPage />)} />
        <Route path="/admin/purchase-orders" element={registeredElement("/admin/purchase-orders", <SuperAdminPurchaseOrdersPage />)} />
        <Route path="/admin/procurement/projects/:projectId/lifecycle" element={registeredElement("/admin/procurement/projects/:projectId/lifecycle", <ProcurementLifecycleOversightPage />)} />
        <Route path="/admin/project-completion" element={registeredElement("/admin/project-completion", <ProjectCompletionPage />)} />
        <Route path="/admin/estimate-item-reviews" element={registeredElement("/admin/estimate-item-reviews", <EstimateItemReviewInbox />)} />
        <Route path="/admin/sales-performance" element={registeredElement("/admin/sales-performance", <SalesPerformancePage />)} />
        <Route path="/estimator-sales/performance" element={registeredElement("/estimator-sales/performance", <SalesPerformancePage />)} />
        <Route path="/admin/case-studies" element={registeredElement("/admin/case-studies", <CaseStudyLibrary />)} />
        <Route path="/admin/sales-benchmarks" element={registeredElement("/admin/sales-benchmarks", <SalesBenchmarksPage />)} />
        <Route path="/project-manager/leaderboard" element={registeredElement("/project-manager/leaderboard", <ProjectManagerLeaderboard />)} />
        <Route path="/project-manager/bonus" element={registeredElement("/project-manager/bonus", <ProjectManagerBonus />)} />
        <Route path="/inspections" element={registeredElement("/inspections", <AssignedInspectionPage />)} />
        <Route path="/projects/:projectId/inspections" element={registeredElement("/projects/:projectId/inspections", <AssignedInspectionPage />)} />
        <Route path="/execution" element={registeredElement("/execution", <ExecutionPortfolioRoute />)} />
        <Route path="/projects/:projectId/estimations" element={registeredElement("/projects/:projectId/estimations", <ProjectManagerEstimationsPage />)} />
        <Route path="/projects/:projectId/execution" element={registeredElement("/projects/:projectId/execution", <ProjectExecutionRoute />)} />
        <Route path="/vendor" element={registeredElement("/vendor", <VendorWorkPage />)} />
        <Route path="/vendor/projects" element={registeredElement("/vendor/projects", <VendorProjectsPage />)} />
        <Route path="/vendor/projects/:projectId" element={registeredElement("/vendor/projects/:projectId", <VendorProjectDetailPage />)} />
        <Route path="/procurement" element={registeredElement("/procurement", <ProcurementWorkspace />)} />
        <Route path="/work-order-approvals" element={registeredElement("/work-order-approvals", <ProcurementBasketApprovalQueue />)} />
        <Route path="/procurement/vendors" element={registeredElement("/procurement/vendors", <VendorDirectoryRoute />)} />
        <Route path="/procurement/vendors/:vendorId" element={registeredElement("/procurement/vendors/:vendorId", <VendorKpiStaffPage />)} />
        <Route path="/procurement/material-configuration" element={registeredElement("/procurement/material-configuration", <ProcurementMaterialConfigurationPage />)} />
        <Route path="/procurement/requests" element={registeredElement("/procurement/requests", <ProcurementRequestsPage />)} />
        <Route element={<ProjectChatLayout />}>
          <Route path="/project-messages" element={registeredElement("/project-messages", <ProjectMessagesListPage />)} />
          <Route path="/projects/:projectId/messages" element={registeredElement("/projects/:projectId/messages", <ProjectMessagesPage />)} />
        </Route>
        <Route
          path="/designer"
          element={registeredElement("/designer", <DesignerDashboard />)}
        />
        <Route
          path="/designer/design-plans"
          element={registeredElement(
            "/designer/design-plans",
            <DesignerDesignPlanTasksPage />
          )}
        />
        <Route path="/designer/cost-approval-history" element={registeredElement("/designer/cost-approval-history", <DesignerCostApprovalHistoryPage />)} />
        <Route path="/designer/custom-costing" element={registeredElement("/designer/custom-costing", <DesignerCustomCostingQueue />)} />
        <Route path="/designer/custom-costing/:estimateId" element={registeredElement("/designer/custom-costing/:estimateId", <DesignerCustomCostingPage />)} />
        <Route
          path="/designer/projects/:projectId"
          element={registeredElement(
            "/designer/projects/:projectId",
            <ProjectWorkspace />
          )}
        />
        <Route
          path="/manager"
          element={registeredElement("/manager", <ManagerDashboard />)}
        />
        <Route
          path="/manager/designers/:designerId"
          element={registeredElement(
            "/manager/designers/:designerId",
            <DesignerDetail />
          )}
        />
        <Route
          path="/manager/projects/:projectId"
          element={registeredElement(
            "/manager/projects/:projectId",
            <ManagementProjectWorkspace />
          )}
        />
        <Route
          path="/head"
          element={registeredElement("/head", <HeadDashboard />)}
        />
        <Route
          path="/head/designers/:designerId"
          element={registeredElement(
            "/head/designers/:designerId",
            <DesignerDetail />
          )}
        />
        <Route
          path="/head/projects/:projectId"
          element={registeredElement(
            "/head/projects/:projectId",
            <ManagementProjectWorkspace />
          )}
        />
        <Route
          path="/estimator-sales"
          element={registeredElement("/estimator-sales", <LeadDashboard />)}
        />
        <Route
          path="/estimator-sales/leads/:leadId"
          element={registeredElement(
            "/estimator-sales/leads/:leadId",
            <LeadEstimateRoute />
          )}
        />
        <Route
          path="/estimator-sales/leads/:leadId/estimate"
          element={registeredElement(
            "/estimator-sales/leads/:leadId/estimate",
            <LeadEstimateRoute editor />
          )}
        />
        <Route
          path="/client"
          element={registeredElement("/client", <ClientDashboard />)}
        />
        <Route path="/projects/:projectId/quotation" element={registeredElement("/projects/:projectId/quotation", <ProjectQuotationWorkspace />)} />
        <Route
          path="/client/projects/:projectId"
          element={registeredElement(
            "/client/projects/:projectId",
            <ClientProject />
          )}
        />
        <Route
          path="/admin/dashboard"
          element={registeredElement(
            "/admin/dashboard",
            stagedElements["/admin/dashboard"]
          )}
        />
        <Route
          path="/admin/projects"
          element={registeredElement("/admin/projects", stagedElements["/admin/projects"])}
        />
        <Route
          path="/admin/projects/:projectId"
          element={registeredElement("/admin/projects/:projectId", stagedElements["/admin/projects/:projectId"])}
        />
        <Route
          path="/admin/users"
          element={registeredElement("/admin/users", stagedElements["/admin/users"])}
        />
        <Route
          path="/admin/configuration/estimation"
          element={registeredElement(
            "/admin/configuration/estimation",
            stagedElements["/admin/configuration/estimation"]
          )}
        />
        <Route
          path="/admin/configuration/estimation/items/:itemId"
          element={registeredElement(
            "/admin/configuration/estimation/items/:itemId",
            stagedElements["/admin/configuration/estimation/items/:itemId"]
          )}
        />
        <Route
          path="/admin/configuration/estimation/reusable-values"
          element={registeredElement(
            "/admin/configuration/estimation/reusable-values",
            stagedElements["/admin/configuration/estimation/reusable-values"]
          )}
        />
        <Route
          path="/admin/configuration/estimation/workflow-timelines"
          element={registeredElement(
            "/admin/configuration/estimation/workflow-timelines",
            stagedElements["/admin/configuration/estimation/workflow-timelines"]
          )}
        />
        <Route
          path="/admin/client-responses"
          element={registeredElement(
            "/admin/client-responses",
            stagedElements["/admin/client-responses"]
          )}
        />
        <Route
          path="/admin/client-responses/:roundId"
          element={registeredElement(
            "/admin/client-responses/:roundId",
            stagedElements["/admin/client-responses/:roundId"]
          )}
        />
        <Route
          path="/admin/design-approvals"
          element={registeredElement(
            "/admin/design-approvals",
            stagedElements["/admin/design-approvals"]
          )}
        />
        <Route
          path="/admin/access-requests"
          element={registeredElement(
            "/admin/access-requests",
            stagedElements["/admin/access-requests"]
          )}
        />
        <Route
          path="/procurement/projects/:projectId"
          element={registeredElement(
            "/procurement/projects/:projectId",
            <ProcurementProjectPage />
          )}
        />
        <Route
          path="/finance"
          element={registeredElement("/finance", stagedElements["/finance"])}
        />
        <Route
          path="/finance/projects/:projectId"
          element={registeredElement(
            "/finance/projects/:projectId",
            stagedElements["/finance/projects/:projectId"]
          )}
        />
        <Route
          path="/access-requests/mine"
          element={registeredElement(
            "/access-requests/mine",
            stagedElements["/access-requests/mine"]
          )}
        />
        <Route
          path="/access-denied"
          element={registeredElement("/access-denied", <AccessDeniedPage />)}
        />
        <Route
          path="*"
          element={
            <NeutralHomePage
              title="Page not found"
              description="The page you requested does not exist."
            />
          }
        />
      </Route>
      </Routes>
    </>
  );
}

export function AppRouter() {
  const [router] = useState(createAppBrowserRouter);
  return <RouterProvider router={router} />;
}

export function createAppBrowserRouter() {
  return createBrowserRouter(
    [
      {
        path: "*",
        element: <AppRoutes />
      }
    ],
    {
      // Route data is rendered by AppRoutes/TanStack Query rather than router
      // loaders. Marking the shell hydrated avoids a synthetic initial loader
      // request while preserving normal browser navigation and blockers.
      hydrationData: { loaderData: {}, actionData: null, errors: null },
      window
    }
  );
}
