import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";

import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { AsyncState } from "../../components/ui/AsyncState";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { LeadFollowUpDialog } from "./LeadFollowUpDialog";
import { LeadFollowUpEntry } from "./LeadFollowUpTimeline";
import { LeadCaseStudies } from "../case-studies/CaseStudies";
import { LeadBenchmarkCard } from "./LeadBenchmarkCard";
import { LeadHealthPanel } from "./LeadHealthPanel";
import { formatLeadDate, leadStageLabels, propertyAndLocation, stageAge } from "./leadFollowUpPresentation";
import { NOT_CAPTURED, formatCalendarDate, formatCarpetArea, leadBudgetLabel, leadTemperatureLabel, roomsInScopeLabel } from "./leadSiteScopePresentation";
import { getLead, getLeadActivities, leadKeys } from "./leadsApi";

export function LeadQuickReview({ leadId, onClose }: { leadId: string; onClose: () => void }) {
  const { authorization } = useAuth();
  const canRead = hasFrontendPermission(authorization, "estimation.lead.read");
  const canReadActivities = hasFrontendPermission(authorization, "estimation.lead_activity.read");
  const canLogFollowUp = canRead && hasFrontendPermission(authorization, "estimation.lead_activity.create");
  const [logging, setLogging] = useState(false);
  const lead = useQuery({ queryKey: leadKeys.detail(leadId), queryFn: () => getLead(leadId), enabled: canRead });
  const activities = useQuery({ queryKey: leadKeys.activities(leadId), queryFn: () => getLeadActivities(leadId), enabled: canRead && canReadActivities });
  const item = lead.isSuccess ? lead.data : null;
  const nextActionDate = item ? formatLeadDate(item.nextActionAt) : null;
  const possession = item ? formatCalendarDate(item.possessionDate) : null;
  // Newest first, whatever order the page arrives in.
  const entries = activities.isSuccess
    ? [...activities.data.items].sort((left, right) => new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime())
    : [];

  return <ContextPanel title="Lead review" description={canRead && item ? item.projectName : undefined} onClose={onClose} width="medium">
    {!canRead ? <p role="status">You do not have access to this lead.</p> : lead.isPending ? <AsyncState state="loading" message="Loading lead details…" /> : lead.isError ? <AsyncState state="error" message="This lead is unavailable." actionLabel="Try again" onAction={() => void lead.refetch()} /> : item ? <div className="lead-quick-review">
      <header><h3>{item.clientName}</h3><p>{leadStageLabels[item.stage] ?? item.stage}</p><p className="lead-quick-review__stage-age">{stageAge(item)}</p></header>
      <LeadHealthPanel lead={item} headingLevel="h3" />
      <dl className="lead-quick-review__metadata">
        <div><dt>Project</dt><dd>{item.projectName}</dd></div>
        <div><dt>Property</dt><dd>{propertyAndLocation(item.propertyType, item.location) || NOT_CAPTURED}</dd></div>
        <div><dt>Email</dt><dd>{item.clientEmail}</dd></div>
        <div><dt>Mobile</dt><dd>{item.clientMobile}</dd></div>
        <div><dt>Temperature</dt><dd>{leadTemperatureLabel(item.leadTemperature) ?? NOT_CAPTURED}</dd></div>
        <div><dt>Carpet area</dt><dd>{formatCarpetArea(item.areaSqft) ?? NOT_CAPTURED}</dd></div>
        <div><dt>Possession date</dt><dd>{possession && item.possessionDate ? <time dateTime={item.possessionDate}>{possession}</time> : NOT_CAPTURED}</dd></div>
        <div><dt>Rooms in scope</dt><dd>{roomsInScopeLabel(item.roomsInScope) ?? NOT_CAPTURED}</dd></div>
        <div><dt>Budget</dt><dd>{leadBudgetLabel(item) ?? NOT_CAPTURED}</dd></div>
        {/* A Lost lead has no next action; the last one stays on its follow-up history only. */}
        <div><dt>Next action</dt><dd>{item.stage === "lost" ? "—" : <>{item.nextAction || "No next action set"}{nextActionDate ? <small><time dateTime={item.nextActionAt}>{nextActionDate}</time></small> : <small>Date not set</small>}</>}</dd></div>
      </dl>
      <LeadBenchmarkCard lead={item} benchmark={item.benchmark} />
      {hasFrontendPermission(authorization, "sales.cases.match") && <LeadCaseStudies key={item.id} leadId={item.id} stalled={item.benchmark?.suggestion?.rule === "site_visit_stalled"} compact />}
      {canLogFollowUp || canReadActivities ? <section aria-label="Recent follow-ups">
        <div className="lead-follow-ups__header"><h3>Recent follow-ups</h3>
          {canLogFollowUp ? <Button type="button" variant="secondary" size="compact" onClick={() => setLogging(true)}>Log follow-up</Button> : null}
        </div>
        {!canReadActivities ? null : activities.isPending ? <p role="status">Loading follow-ups…</p> : activities.isError ? <AsyncState state="error" message="Follow-ups are unavailable." actionLabel="Retry follow-ups" onAction={() => void activities.refetch()} /> : entries.length ? <ol className="lead-timeline">{entries.map((entry) => <LeadFollowUpEntry key={entry.id} entry={entry} />)}</ol> : <p>No follow-ups recorded.</p>}
      </section> : null}
      <Link className="ui-button ui-button--primary" to={`/estimator-sales/leads/${encodeURIComponent(leadId)}`}>Open lead workspace</Link>
      {logging && canLogFollowUp ? <LeadFollowUpDialog lead={item} onClose={() => setLogging(false)} /> : null}
    </div> : null}
  </ContextPanel>;
}
