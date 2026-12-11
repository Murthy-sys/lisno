import { Button } from "../../components/ui/Button";
import { useQuery } from "@tanstack/react-query";
import { adminProjectKeys, getAdminProject } from "../admin/adminProjectsApi";
import { currentQuotationApprovalState } from "../estimates/quotationApproval";
export function FinanceBudgetWorkflowPreview({ projectId, enabled, onOpen }: { projectId: string; enabled: boolean; onOpen: () => void }) {
  const query = useQuery({ queryKey: adminProjectKeys.detail(projectId), queryFn: () => getAdminProject(projectId), enabled });
  if (!enabled) return <><h3>Project workflow</h3><p>Workflow information is unavailable with your current access.</p></>;
  if (query.isPending) return <p role="status">Loading project workflow…</p>;
  if (query.isError || !query.data || query.data.id !== projectId) return <p role="status">Project workflow could not be loaded.</p>;
  const project = query.data, estimate = project.estimate;
  const approval = currentQuotationApprovalState(estimate);
  const preApproved = project.estimationWorkflowVersion === 3 ? estimate?.estimationPhase === "post" && approval !== "source_issue" : project.estimationWorkflowVersion === 2 ? estimate?.estimationPhase === "post" : estimate?.status === "client_approved";
  const designStatus = estimate?.designPlanStatus ?? "pending_assignment";
  const stages = [
    { name: "Project initiated", complete: true },
    { name: "Pre-design approved", complete: preApproved },
    { name: "Designer assigned", complete: Boolean(estimate?.designPlanDesigner) || designStatus !== "pending_assignment" },
    { name: "Design submitted", complete: ["ready_for_client", "changes_requested", "approved"].includes(designStatus) },
    { name: "Design approved", complete: project.estimationWorkflowVersion === 3 ? estimate?.designApproved === true : designStatus === "approved" },
    { name: "Project completed", complete: project.status === "completed" }
  ];
  return <><div className="finance-budget-preview-heading"><h3>Project workflow</h3><Button variant="secondary" size="compact" onClick={onOpen}>View full workflow</Button></div><p>Commercial approval, design handoff and delivery</p><ol className="finance-budget-stage-list">{stages.map(stage => <li key={stage.name} data-complete={stage.complete}><span aria-hidden="true">{stage.complete ? "✓" : "○"}</span><strong>{stage.name}</strong><small>{stage.complete ? "Complete" : "Pending"}</small></li>)}</ol></>;
}
