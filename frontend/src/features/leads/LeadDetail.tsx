import { KeyCollectionHeader } from "../workflow/KeyCollectionHeader";
import { ProjectId } from "../../components/projects/ProjectId";
import { ProjectChatNavigation } from "../messages";
import { ProjectStatusButton } from "../project-status/ProjectStatusButton";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useCallback, useState } from "react";
import type { LeadStage } from "../../api/types";
import { Field, Select } from "../../components/ui/Field";
import { AsyncState } from "../../components/ui/AsyncState";
import { ContactAndEstimateCard } from "./ContactAndEstimateCard";
import { ProjectWorkflowPanel } from "../workflow/ProjectWorkflowPanel";
import { ProjectClientInvitationStatus } from "../admin/ProjectClientInvitationStatus";
import { StaffEstimateCollaboration } from "./StaffEstimateCollaboration";
import { StaffEstimateRequirements } from "./StaffEstimateRequirements";
import "../../styles/estimator-dashboard.css";
import "./estimationProgress.css";
import { LEAD_LOST_REASON_LABELS } from "../../../../shared/leads/leadFollowUp";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { LeadFollowUpDialog } from "./LeadFollowUpDialog";
import { LeadFollowUps } from "./LeadFollowUpTimeline";
import { LeadSiteScopeSection } from "./LeadSiteScopeSection";
import { CaseOpenHistory } from "../case-studies/CaseSharing";
import { LeadCaseStudies } from "../case-studies/CaseStudies";
import { LeadBenchmarkCard } from "./LeadBenchmarkCard";
import { LeadHealthPanel, LeadRedDecisionPrompt } from "./LeadHealthPanel";
import { leadStageLabels, leadStageOrder, stageAge } from "./leadFollowUpPresentation";
import { getLead, getLeadEstimate, leadKeys, updateLead } from "./leadsApi";

const labels = leadStageLabels;
const estimateStartedStages: LeadStage[] = ["estimate_in_progress", "estimate_sent", "negotiation", "won"];
export function LeadDetail({ returnTo }: { returnTo?: string } = {}) {
  const { leadId = "" } = useParams();
  return <LeadDetailContent key={leadId} leadId={leadId} returnTo={returnTo} />;
}

function LeadDetailContent({ leadId, returnTo }: { leadId: string; returnTo?: string }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [summaryContainer, setSummaryContainer] = useState<HTMLDivElement | null>(null);
  const summaryRef = useCallback((element: HTMLDivElement | null) => setSummaryContainer(element), []);
  const lead = useQuery({ queryKey: leadKeys.detail(leadId), queryFn: () => getLead(leadId) });
  // A Nurture lead does not say which stage it was parked from, so only a saved estimate tells whether one was started.
  const parked = lead.data?.stage === "nurture";
  const estimate = useQuery({ queryKey: leadKeys.estimate(leadId), queryFn: () => getLeadEstimate(leadId), enabled: parked || [2, 3].includes(lead.data?.estimationWorkflowVersion ?? 0) });
  const { authorization, user } = useAuth();
  // Designers reach this page read-only; follow-ups belong to the owning Sales user.
  const canLogFollowUp = !returnTo && hasFrontendPermission(authorization, "estimation.lead_activity.create");
  const canReadFollowUps = !returnTo && hasFrontendPermission(authorization, "estimation.lead_activity.read");
  // Site and scope values are edited by the owning Sales user only; a designer's view stays read-only.
  const canUpdateLead = !returnTo && hasFrontendPermission(authorization, "estimation.lead.update");
  const canViewFloorPlan = hasFrontendPermission(authorization, "estimation.lead_floor_plan.read");
  const canManageFloorPlan = !returnTo && hasFrontendPermission(authorization, "estimation.lead_floor_plan.manage");
  const [followUp, setFollowUp] = useState<{ targetStage?: LeadStage } | null>(null);
  // Only "Start estimate" changes the stage directly; every other change is saved with a follow-up.
  const stage = useMutation({
    mutationFn: ({ value }: { value: "estimate_in_progress"; openEstimate?: boolean }) => updateLead(leadId, { stage: value }),
    onSuccess: () => client.invalidateQueries({ queryKey: leadKeys.all })
  });
  if (lead.isPending) return <AsyncState state="loading" message="Loading lead details…" />;
  if (lead.isError) return <AsyncState state="error" message="We couldn't load this lead." actionLabel="Try again" onAction={() => void lead.refetch()} />;
  const item = lead.data;
  const estimateStarted = parked ? Boolean(estimate.data) : estimateStartedStages.includes(item.stage);
  const estimateLabel = parked && !estimate.isSuccess ? "Open estimate" : estimateStarted ? "Continue estimate" : "Start estimate";
  // The server returns a lead only to its owner among Sales users; this guards a mismatched identity.
  const viewingAsOwner = !user || !item.ownerId || item.ownerId === user.id;
  const lifecycle = estimate.data?.estimation;
  const quotation = lifecycle?.workflowVersion === 3 || item.estimationWorkflowVersion === 3;
  const pastApproval = quotation ? lifecycle?.phase === "post" || Boolean(lifecycle?.preApproval) : Boolean(lifecycle?.finalApproval);
  const reviewableDraft = !pastApproval && !lifecycle?.editClosedAt && (!estimate.data ||
    ["draft", "designer_changes_requested", "client_changes_requested"].includes(lifecycle?.status ?? estimate.data.status));
  const canReviewPlan = user?.role === "estimator_sales" && item.ownerId === user.id &&
    canManageFloorPlan && canViewFloorPlan && hasFrontendPermission(authorization, "estimation.estimate.read") &&
    hasFrontendPermission(authorization, "estimation.estimate.save") && reviewableDraft &&
    (item.stage === "estimate_in_progress" || (!estimateStarted && !parked && item.stage !== "lost" && canUpdateLead));
  const openEstimate = (uploadedAt?: string) => {
    if (stage.isPending) return;
    const destination = `/estimator-sales/leads/${leadId}/estimate`;
    const enter = () => uploadedAt
      ? navigate(destination, { state: { reviewFloorPlan: { leadId, uploadedAt } } })
      : navigate(destination);
    // "Start estimate" may change the stage only from a pre-estimate stage; a Nurture lead leaves Nurture through a follow-up.
    if (estimateStarted || parked || returnTo) {
      enter();
      return;
    }
    // The keyed detail's observer drops this callback if the user leaves this lead.
    stage.mutate({ value: "estimate_in_progress", openEstimate: true }, { onSuccess: enter });
  };
  const stageControl = (
    <Field id="lead-detail-stage" label="Lead stage">
      {(props) => (
        <Select {...props} disabled={stage.isPending || !canLogFollowUp} value={item.stage}
          // Stays on the saved stage: the picked stage is saved only together with its follow-up.
          onChange={(event) => { if (event.target.value !== item.stage) setFollowUp({ targetStage: event.target.value as LeadStage }); }}>
          {leadStageOrder.map((value) => <option key={value} value={value}>{labels[value]}</option>)}
        </Select>
      )}
    </Field>
  );
  const workflow = item.projectId ? (
    <ProjectWorkflowPanel showAppointmentTimer={false} key={item.projectId} projectId={item.projectId} showInitialPayment={false} />
  ) : null;
  const content = (
    <div key="content" className="lead-detail__grid">
      <ContactAndEstimateCard
        // A Lost lead has no next action; the last one stays on its follow-up history only.
        nextAction={item.stage === "lost" ? "" : item.nextAction}
        buttonLabel={stage.isPending && stage.variables.openEstimate ? "Opening…" : estimateLabel}
        onContinue={() => openEstimate()}
        buttonDisabled={stage.isPending}
        closedSummary={item.stage === "lost" ? (
          <dl className="lead-lost-summary" aria-label="Lost lead">
            <div><dt>Lost reason</dt><dd>{item.lostReason ? LEAD_LOST_REASON_LABELS[item.lostReason] ?? item.lostReason : "Not recorded"}</dd></div>
            {item.competitorName ? <div><dt>Competitor</dt><dd>{item.competitorName}</dd></div> : null}
          </dl>
        ) : undefined}
      />
    </div>
  );

  return (
    <section className="lead-detail estimator-dashboard lead-detail--estimate-progress" aria-labelledby="lead-detail-title">
      <Link to={returnTo ?? "/estimator-sales"} className="lead-detail__back-link">
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#D89A3E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5" /><path d="M12 19l-7-7 7-7" /></svg>
        {returnTo ? "Back to design plans" : "All leads"}
      </Link>
      <header className="estimation-progress__header">
        <div className="estimation-progress__identity">
          <p className="estimation-progress__eyebrow">{labels[item.stage]}</p>
          <p className="estimation-progress__stage-age">{stageAge(item)}</p>
          <div className="estimation-progress__title-row">
            <h1 id="lead-detail-title">{item.projectName}</h1>
            {item.propertyType ? <span className="estimation-progress__property">{item.propertyType}</span> : null}
          </div>
          <ProjectId className="estimation-progress__project-number" projectNumber={item.projectNumber} />
          <ul className="estimation-progress__contacts" aria-label="Client contact details">
            <li>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="7" r="4" /><path d="M4 21v-3a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v3H4Z" /></svg>
              <span>{item.clientName}</span>
            </li>
            {item.clientMobile ? <li>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m7 3 3 5-3 3a16 16 0 0 0 6 6l3-3 5 3-1 4C10 22 2 14 3 4l4-1Z" /></svg>
              <a href={`tel:${item.clientMobile}`}>{item.clientMobile}</a>
            </li> : null}
            {item.clientEmail ? <li>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="1" /><path d="m2 5 10 8L22 5" /></svg>
              <a href={`mailto:${item.clientEmail}`}>{item.clientEmail}</a>
            </li> : null}
          </ul>
          {item.location ? <p className="estimation-progress__location">{item.location}</p> : null}
        </div>
        <div className="estimation-progress__header-controls">
          {item.projectId ? <div className="project-status-header-actions"><KeyCollectionHeader projectId={item.projectId} projectName={item.projectName} /><ProjectStatusButton projectId={item.projectId} presentation="chip" /></div> : null}
          {returnTo ? <p>{labels[item.stage]}</p> : <><LeadRedDecisionPrompt lead={item} />{stageControl}</>}
          {item.projectId ? <div ref={summaryRef} className="estimation-progress__critical" /> : null}
        </div>
      </header>
      {item.projectId ? (
        <ProjectChatNavigation
          projectId={item.projectId}
          overviewTo={`/estimator-sales/leads/${leadId}`}
          overviewLabel="Lead"
          summaryContainer={summaryContainer}
          presentation="estimate-progress"
          showStatus={false}
        />
      ) : null}
      {stage.isError ? <p role="alert">The lead could not be updated. Try again.</p> : null}
      {/* Health and benchmarks belong to Sales and Super Admin; a designer's read-only view leaves them out. */}
      {returnTo ? null : <div className="lead-health-layout">
        <LeadHealthPanel lead={item} />
        <LeadBenchmarkCard lead={item} benchmark={item.benchmark} />
        {user?.role === "estimator_sales" && item.ownerId === user.id && hasFrontendPermission(authorization, "sales.cases.match") && <>
          <LeadCaseStudies key={item.id} leadId={item.id} stalled={item.benchmark?.suggestion?.rule === "site_visit_stalled"} />
          <CaseOpenHistory leadId={item.id} />
        </>}
      </div>}
      {content}
      {canLogFollowUp || canReadFollowUps ? <LeadFollowUps
        leadId={leadId}
        stageHistory={item.stageHistory ?? []}
        canRead={canReadFollowUps}
        onLog={canLogFollowUp ? () => setFollowUp({}) : undefined}
      /> : null}
      <LeadSiteScopeSection
        lead={item}
        canEdit={canUpdateLead && viewingAsOwner}
        canViewFloorPlan={canViewFloorPlan}
        canManageFloorPlan={canManageFloorPlan && viewingAsOwner}
        reviewPlan={canReviewPlan ? {
          startEstimate: !estimateStarted, disabled: stage.isPending || estimate.isFetching || estimate.isError,
          open: plan => openEstimate(plan.uploadedAt)
        } : undefined}
      />
      {followUp && canLogFollowUp ? <LeadFollowUpDialog
        lead={item}
        targetStage={followUp.targetStage}
        onClose={() => setFollowUp(null)}
      /> : null}
      {[2, 3].includes(item.estimationWorkflowVersion ?? 0) && item.projectId ? <>
        {!returnTo ? <ProjectClientInvitationStatus projectId={item.projectId} /> : null}
        {estimate.isPending ? <p role="status">Loading estimate workflow…</p> : estimate.isError ? <p role="alert">The estimate workflow could not be loaded. Open the estimate to retry.</p> : estimate.data ? <StaffEstimateCollaboration estimate={estimate.data} disabled={estimate.isFetching} /> : <p>{item.estimationWorkflowVersion === 3 ? "Pre-design quotation · Start the estimate and collect the client’s requirements." : "Pre-estimation · Start the estimate and collect the client’s requirements."}</p>}
        <StaffEstimateRequirements projectId={item.projectId} estimate={estimate.data ?? null} disabled={estimate.isPending || estimate.isError || estimate.isFetching} />
      </> : null}
      {workflow}
    </section>
  );
}
