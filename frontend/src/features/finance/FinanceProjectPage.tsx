import { useQuery } from "@tanstack/react-query";
import { ProjectId } from "../../components/projects/ProjectId";
import { getProjectFinanceBucket, projectFinanceKeys } from "./projectFinanceApi";
import { ProjectStatusButton } from "../project-status/ProjectStatusButton";
import { PMCounterpartPanel } from "../project-manager/PMCounterpartPanel";
import { ProjectChatNavigation } from "../messages";
import { Link, useParams, useSearchParams } from "react-router-dom";

import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { PageHeader } from "../../components/ui/PageHeader";
import { FinanceProjectWorkflowControl } from "./FinanceProjectWorkflowControl";
import { ProjectFinancePanel } from "./ProjectFinancePanel";
import { FinanceWorkOrderAssessments } from "./FinanceWorkOrderAssessments";
import { ProcurementPaymentControls } from "./ProcurementPaymentControls";
import { StaffSignoffAgreements } from "../workflow/SignoffAgreementPanel";
import { SignoffPaymentHistory } from "../workflow/SignoffPaymentPanel";
import { FinanceBudgetWorkflowPreview } from "./FinanceBudgetWorkflowPreview";
import "./FinanceProjectReference.css";
import { projectBudgetListHref } from "./projectBudgetNavigation";

export function FinanceProjectPage() {
  const { projectId = "" } = useParams();
  const [params] = useSearchParams();
  const auth = useAuth();
  const isProjectBudget = auth.user?.role === "super_admin";
  const identity = useQuery({ queryKey: projectFinanceKeys.bucket(projectId), queryFn: () => getProjectFinanceBucket(projectId), enabled: isProjectBudget && hasFrontendPermission(auth.authorization, "finance.bucket.read") });
  const headerProject = identity.isSuccess && identity.data.projectId === projectId ? identity.data : null;
  const canControlWorkflow = auth.user?.role === "super_admin" &&
    hasFrontendPermission(auth.authorization, "projects.read") &&
    hasFrontendPermission(auth.authorization, "execution.worker_assignment.override");

  return (
    <section className={`finance-project-page${isProjectBudget ? " finance-project-page--reference" : ""}`} aria-labelledby="finance-project-title">
      {!isProjectBudget ? <PMCounterpartPanel projectId={projectId ?? ""} /> : null}
      <PageHeader
        id="finance-project-title"
        eyebrow="Project finance"
        actions={<>{isProjectBudget && headerProject ? <div className="finance-budget-header-identity"><strong>{headerProject.projectName}</strong><ProjectId projectNumber={headerProject.projectNumber} /></div> : null}<ProjectStatusButton projectId={projectId} presentation="chip" /></>}
        title={isProjectBudget ? "Project budget" : canControlWorkflow ? "Budget and delivery control" : "Budget detail"}
        description={isProjectBudget ? "Approved budget, reserved margin, and actual spending in one view." : canControlWorkflow
          ? "Review project finances, monitor the complete workflow, and assign exact trade workers."
          : "Review the approved commercial baseline and record actual project costs."}
        breadcrumb={<Link to={isProjectBudget ? projectBudgetListHref(params.get("returnTo")) : "/finance"}>{isProjectBudget ? "Back to Project Budgets" : "Back to Project finance"}</Link>}
      />
      <ProjectChatNavigation projectId={projectId} overviewTo={`/finance/projects/${projectId}`} overviewLabel="Finance" showStatus={false} />
      <ProjectFinancePanel projectId={projectId} presentation={isProjectBudget ? "project-budget" : "standard"}
        budgetContent={isProjectBudget ? {
          documents: hasFrontendPermission(auth.authorization, "projects.signoff_agreement.manage") ? <StaffSignoffAgreements projectId={projectId} canPublish /> : undefined,
          workflow: canControlWorkflow ? <FinanceProjectWorkflowControl projectId={projectId} /> : undefined,
          overview: openWorkflow => <>{hasFrontendPermission(auth.authorization, "projects.signoff_payments.read") ? <SignoffPaymentHistory projectId={projectId} staff budgetWorkflow={<FinanceBudgetWorkflowPreview projectId={projectId} enabled={canControlWorkflow} onOpen={openWorkflow} />} /> : null}
</>
        } : undefined} />
      {auth.user?.role === "finance_head" && hasFrontendPermission(auth.authorization, "finance.vendor_invoice.manage")
        ? <FinanceWorkOrderAssessments projectId={projectId} /> : null}
      <ProcurementPaymentControls projectId={projectId} />
      {!isProjectBudget && hasFrontendPermission(auth.authorization, "projects.signoff_payments.read") ? <SignoffPaymentHistory projectId={projectId} staff /> : null}
      {!isProjectBudget && canControlWorkflow ? <FinanceProjectWorkflowControl projectId={projectId} /> : null}
    </section>
  );
}
