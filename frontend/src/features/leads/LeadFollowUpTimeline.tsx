import { useQuery } from "@tanstack/react-query";

import {
  LEAD_FOLLOW_UP_OUTCOME_LABELS,
  LEAD_FOLLOW_UP_TYPE_LABELS,
  LEAD_LOST_REASON_LABELS,
  LEAD_NEXT_ACTION_LABELS,
  type LeadStageHistoryEntry
} from "../../../../shared/leads/leadFollowUp";
import type { LeadActivity } from "../../api/types";
import { AsyncState } from "../../components/ui/AsyncState";
import { Button } from "../../components/ui/Button";
import { formatLeadDate, formatLeadDateTime, leadStageLabels, leadStageSourceLabels } from "./leadFollowUpPresentation";
import { getLeadActivities, leadKeys } from "./leadsApi";

function When({ actorName, occurredAt }: { actorName?: string | null; occurredAt: string }) {
  const label = formatLeadDateTime(occurredAt);
  return <small className="lead-timeline__meta">
    {actorName ? <span>{actorName}</span> : null}
    {label ? <time dateTime={occurredAt}>{label}</time> : null}
  </small>;
}

/** One logged follow-up. Rows recorded before the follow-up log show only the fields they have. */
export function LeadFollowUpEntry({ entry }: { entry: LeadActivity }) {
  const nextActionDate = formatLeadDate(entry.nextActionAt);
  const stageChanged = Boolean(entry.stageBefore && entry.stageAfter && entry.stageBefore !== entry.stageAfter);
  return <li className="lead-timeline__entry">
    <span className="lead-timeline__title">
      <strong>{LEAD_FOLLOW_UP_TYPE_LABELS[entry.type] ?? entry.type}</strong>
      {entry.outcome ? <span className="lead-timeline__outcome">{LEAD_FOLLOW_UP_OUTCOME_LABELS[entry.outcome] ?? entry.outcome}</span> : null}
    </span>
    <When actorName={entry.actorName} occurredAt={entry.occurredAt} />
    {entry.note ? <span className="lead-timeline__note">{entry.outcome ? <><span className="lead-timeline__label">Client said: </span>{entry.note}</> : entry.note}</span> : null}
    {entry.nextActionType ? <span><span className="lead-timeline__label">Next action: </span>{LEAD_NEXT_ACTION_LABELS[entry.nextActionType] ?? entry.nextActionType}{nextActionDate && entry.nextActionAt ? <> · <time dateTime={entry.nextActionAt}>{nextActionDate}</time></> : null}</span> : null}
    {stageChanged && entry.stageBefore && entry.stageAfter ? <span><span className="lead-timeline__label">Stage: </span>{leadStageLabels[entry.stageBefore] ?? entry.stageBefore} → {leadStageLabels[entry.stageAfter] ?? entry.stageAfter}</span> : null}
    {entry.lostReason ? <span><span className="lead-timeline__label">Lost reason: </span>{LEAD_LOST_REASON_LABELS[entry.lostReason] ?? entry.lostReason}{entry.competitorName ? ` · Competitor: ${entry.competitorName}` : ""}</span> : null}
  </li>;
}

/** A stage change made outside a follow-up (creation, estimate start, publication or decision). */
function StageChangeEntry({ entry }: { entry: LeadStageHistoryEntry }) {
  const to = leadStageLabels[entry.toStage] ?? entry.toStage;
  return <li className="lead-timeline__entry lead-timeline__entry--stage">
    <span className="lead-timeline__title">
      <strong>Stage change</strong>
      <span className="lead-timeline__outcome">{leadStageSourceLabels[entry.source] ?? entry.source}</span>
    </span>
    <When actorName={entry.actorName} occurredAt={entry.occurredAt} />
    <span><span className="lead-timeline__label">Stage: </span>{entry.fromStage ? `${leadStageLabels[entry.fromStage] ?? entry.fromStage} → ${to}` : to}</span>
  </li>;
}

type TimelineItem =
  | { kind: "follow_up"; at: number; entry: LeadActivity }
  | { kind: "stage"; at: number; entry: LeadStageHistoryEntry };

const time = (value: string) => {
  const at = new Date(value).getTime();
  return Number.isNaN(at) ? 0 : at;
};

/** Newest first: follow-ups plus stage changes that no follow-up recorded. */
export function mergeLeadTimeline(activities: readonly LeadActivity[], stageHistory: readonly LeadStageHistoryEntry[]): TimelineItem[] {
  return [
    ...activities.map((entry): TimelineItem => ({ kind: "follow_up", at: time(entry.occurredAt), entry })),
    ...stageHistory.filter((entry) => entry.source !== "follow_up")
      .map((entry): TimelineItem => ({ kind: "stage", at: time(entry.occurredAt), entry }))
  ].sort((left, right) => right.at - left.at);
}

/** The lead page "Follow-ups" section. The caller decides who may log and who may read. */
export function LeadFollowUps({ leadId, stageHistory, canRead, onLog }: {
  leadId: string;
  stageHistory: readonly LeadStageHistoryEntry[];
  canRead: boolean;
  onLog?: () => void;
}) {
  const activities = useQuery({ queryKey: leadKeys.activities(leadId), queryFn: () => getLeadActivities(leadId), enabled: canRead });
  const items = activities.isSuccess ? mergeLeadTimeline(activities.data.items, stageHistory) : [];
  return <section className="lead-follow-ups" aria-labelledby="lead-follow-ups-title">
    <header className="lead-follow-ups__header">
      <h2 id="lead-follow-ups-title">Follow-ups</h2>
      {onLog ? <Button type="button" variant="secondary" onClick={onLog}>Log follow-up</Button> : null}
    </header>
    {!canRead ? null
      : activities.isPending ? <p role="status">Loading follow-ups…</p>
      : activities.isError ? <AsyncState state="error" message="Follow-ups are unavailable." actionLabel="Retry follow-ups" onAction={() => void activities.refetch()} />
      : items.length ? <>
        <ol className="lead-timeline" aria-label="Follow-up timeline">
          {items.map((item) => item.kind === "follow_up"
            ? <LeadFollowUpEntry key={`follow-up:${item.entry.id}`} entry={item.entry} />
            : <StageChangeEntry key={`stage:${item.entry.id}`} entry={item.entry} />)}
        </ol>
        {activities.data.pagination.hasMore ? <p className="lead-follow-ups__more">Showing the latest {activities.data.items.length} follow-ups.</p> : null}
      </> : <p>No follow-ups recorded.</p>}
  </section>;
}
