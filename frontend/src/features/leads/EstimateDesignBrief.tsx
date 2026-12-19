import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ESTIMATE_BRIEF_TEXT_FIELDS, ESTIMATE_BRIEF_FIELD_LIMIT, ESTIMATE_ROOM_BRIEF_FIELD_LIMIT,
  type EstimateBrief, type EstimateBriefFields, type UpdateEstimateBrief
} from "../../../../shared/estimation/estimateBrief";
import type { EstimateDraftEligibility } from "../../../../backend/src/contracts/estimate-draft-eligibility";
import { roomGeometry, type RoomMeasurements } from "../../../../shared/estimation/roomMeasurements";
import { apiClient } from "../../api/client";
import type { Lead } from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { LeadFloorPlan } from "./LeadSiteScopeSection";
import { FloorPlanMeasurementReview, type PlanEditor, type PlanSource } from "./FloorPlanMeasurementReview";
import { LeadSiteScopeDialog } from "./LeadSiteScopeDialog";
import { leadBudgetLabel } from "./leadSiteScopePresentation";
import { leadKeys, type EstimateDraft } from "./leadsApi";
import type { MissingItemDraft } from "./EstimateItemReviewPanel";
import "./estimateDesignBrief.css";

const estimatePath = (id: string) => `/estimates/${encodeURIComponent(id)}`;
const briefKey = (actor: string, id: string, version: number) => [...leadKeys.all, "estimate-brief", actor, id, version] as const;
export const useEstimateBrief = (actorId: string, estimateId: string, version: number, enabled: boolean) => useQuery({
  queryKey: briefKey(actorId, estimateId, version),
  enabled: enabled && Boolean(actorId && estimateId && version), retry: false,
  queryFn: async ({ signal }) => {
    const result = await apiClient.get<EstimateBrief>(`${estimatePath(estimateId)}/brief`, { signal, showGlobalLoader: false });
    if (result?.estimateId !== estimateId || result.estimateVersion !== version || !Array.isArray(result.rooms)) {
      throw new Error("The saved estimate has changed. Refresh the estimate before editing its brief.");
    }
    return result;
  }
});

export const useEstimateDraftEligibility = (actorId: string, estimateId: string, version: number | undefined, enabled: boolean) => useQuery({
  queryKey: [...leadKeys.all, "draft-eligibility", actorId, estimateId, version],
  enabled: enabled && Boolean(actorId && estimateId && version), retry: false,
  queryFn: ({ signal }) => apiClient.get<EstimateDraftEligibility>(`${estimatePath(estimateId)}/draft-eligibility`, { signal, showGlobalLoader: false })
});

interface Props {
  hidden?: boolean;
  planEditor?: PlanEditor;
  initialPlanReview?: { uploadedAt?: string };
  lead: Lead;
  estimate: EstimateDraft | null;
  editable: boolean;
  needsSave: boolean;
  onReviewRoom: (roomId: string) => void;
  onReviewSetup: () => void;
  onRequestMissingItem: (draft: MissingItemDraft) => void;
  onOpenRequests?: () => void;
  children?: ReactNode;
}

const labels: Record<keyof EstimateBriefFields, string> = {
  requirements: "Requirements", designBrief: "Design brief", preferences: "Preferences", inclusions: "Include",
  exclusions: "Exclude", constraints: "Constraints", notes: "Notes"
};
function textFields(row: EstimateBriefFields): EstimateBriefFields {
  return { requirements: row.requirements, designBrief: row.designBrief, preferences: row.preferences,
    inclusions: row.inclusions, exclusions: row.exclusions, constraints: row.constraints, notes: row.notes };
}
function inputFrom(brief: EstimateBrief): UpdateEstimateBrief {
  return { ...textFields(brief), expectedEstimateVersion: brief.estimateVersion, expectedVersion: brief.version,
    scopeFingerprint: brief.scopeFingerprint, rooms: brief.rooms.map(row => ({ roomId: row.roomId, ...textFields(row) })) };
}

function BriefFields({ value, room, onChange }: {
  value: EstimateBriefFields; room?: string; onChange: (fields: EstimateBriefFields) => void;
}) {
  return <div className="estimate-brief__fields">{ESTIMATE_BRIEF_TEXT_FIELDS.map(field => <label key={field}>
    {labels[field]}<textarea rows={2} value={value[field]} aria-label={`${room ?? "Project"} · ${labels[field]}`}
      maxLength={room ? ESTIMATE_ROOM_BRIEF_FIELD_LIMIT : ESTIMATE_BRIEF_FIELD_LIMIT}
      onChange={event => onChange({ ...textFields(value), [field]: event.target.value })} />
  </label>)}</div>;
}

function Measurements({ estimate, onReviewRoom, onReviewSetup }: Pick<Props, "estimate" | "onReviewRoom" | "onReviewSetup">) {
  if (!estimate?.rooms.length) return <Button size="compact" variant="quiet" onClick={onReviewSetup}>Select rooms in setup</Button>;
  return <ul>{estimate.rooms.map(row => {
    const { id, label } = row;
    if (typeof id !== "string" || typeof label !== "string") return null;
    const room = row as RoomMeasurements;
    const geometry = roomGeometry(room);
    return <li key={id}>
      <strong>{label}</strong> · {geometry.error || (geometry.floor == null ? "Length and width needed"
        : `${room.length} × ${room.width} ft · ${geometry.floor} sq ft · ${room.height ? "Height " + room.height + " ft" : "Height missing"}`)}
      <Button variant="quiet" size="compact" onClick={() => onReviewRoom(id)}>Review {label}</Button>
    </li>;
  })}</ul>;
}

function CatalogueReadiness({ result, brief, disabled, onRequestMissingItem }: {
  result: ReturnType<typeof useEstimateDraftEligibility>; brief: EstimateBrief; disabled: boolean;
  onRequestMissingItem: Props["onRequestMissingItem"];
}) {
  const [roomId, setRoomId] = useState("");
  const data = result.isError ? undefined : result.data;
  const selected = brief.rooms.find(room => room.roomId === roomId);
  return <section aria-label="Catalogue readiness">
    <h4>Catalogue readiness</h4>
    {result.isLoading && <p role="status">Checking available items…</p>}
    {result.isError && <p role="alert">The current catalogue could not be verified. Manual estimation remains available.</p>}
    {data && <>
      <p>Manual estimation · {data.manualAvailable} available · {data.manualUnavailable} unavailable</p>
      <p>Claude draft · {data.eligibleCount} eligible · {data.excluded.length} excluded</p>
      {data.excluded.length > 0 && <details>
        <summary>Review excluded items</summary>
        <label>Room for requests<select value={selected?.roomId ?? ""} onChange={event => setRoomId(event.target.value)}>
          <option value="">Choose room</option>
          {brief.rooms.map(room => <option key={room.roomId} value={room.roomId}>{room.roomName}</option>)}
        </select></label>
        <ul>{data.excluded.map(item => {
          const room = item.roomId ? brief.rooms.find(candidate => candidate.roomId === item.roomId) : selected;
          return <li key={JSON.stringify([item.mainLineId, item.roomId])}>
            <strong>{item.name}</strong> · {item.reason}
            <Button size="compact" variant="secondary" disabled={disabled || !room || result.isFetching} onClick={() => room &&
              onRequestMissingItem({ roomId: room.roomId, description: item.name, query: item.name })}>
              Request missing item{room ? " in " + room.roomName : ""}
            </Button>
          </li>;
        })}</ul>
      </details>}
    </>}
    <Button variant="quiet" size="compact" disabled={result.isFetching} onClick={() => void result.refetch()}>Refresh readiness</Button>
  </section>;
}

function BriefWorkspace({ lead, estimate, editable, needsSave, onReviewRoom, onReviewSetup, onRequestMissingItem, onOpenRequests, children, planEditor, readPlan }: Props & {
  readPlan: (source: PlanSource) => void;
}) {
  const { user, authorization } = useAuth();
  const allowed = (permission: Parameters<typeof hasFrontendPermission>[1]) => hasFrontendPermission(authorization ?? null, permission);
  const [editBudget, setEditBudget] = useState(false);
  const [draft, setDraft] = useState<UpdateEstimateBrief | null>(null);
  const client = useQueryClient();
  const actor = user?.id ?? "", estimateId = estimate?.id ?? "", version = estimate?.version ?? 0;
  const query = useEstimateBrief(actor, estimateId, version, true);
  const brief = query.isError ? undefined : query.data;
  const eligibility = useEstimateDraftEligibility(actor, estimateId, version, Boolean(brief) && !needsSave);
  const save = useMutation({
    mutationFn: (input: UpdateEstimateBrief) => apiClient.put<EstimateBrief>(`${estimatePath(estimateId)}/brief`, input, { showGlobalLoader: false }),
    onSuccess: async updated => {
      client.setQueryData(briefKey(actor, estimateId, version), updated);
      setDraft(null);
      await client.invalidateQueries({ queryKey: [...leadKeys.all, "draft-eligibility", actor, estimateId] });
    },
    onError: () => { void query.refetch(); }
  });
  const conflict = draft && brief && (brief.version !== draft.expectedVersion || brief.estimateVersion !== draft.expectedEstimateVersion ||
    brief.scopeFingerprint !== draft.scopeFingerprint);
  const active = draft ?? (brief && inputFrom(brief));
  const canEdit = editable && !save.isPending;
  const budget = leadBudgetLabel(lead);
  const requests = brief?.clientRequests ?? [];
  const canManagePlan = editable && allowed("estimation.lead_floor_plan.manage");
  return <>
    <h4>Lead floor plan</h4>
    <LeadFloorPlan leadId={lead.id} floorPlan={lead.floorPlan ?? null} canView={allowed("estimation.lead_floor_plan.read")} canManage={canManagePlan}
      onUploaded={planEditor && canManagePlan ? (plan, file) => readPlan({ plan, file }) : undefined} />
    {planEditor && canManagePlan && <>
      <p>Upload a plan with labelled rooms, dimensions and units. Check the suggested items and quantities in Estimate Builder before saving.</p>
      {lead.floorPlan && allowed("estimation.lead_floor_plan.read") && <div className="estimate-brief__actions">
        <Button size="compact" variant="secondary" onClick={() => readPlan({ plan: lead.floorPlan! })}>Read measurements</Button>
        {planEditor.openBuilder && <Button size="compact" variant="quiet"
          onClick={() => readPlan({ plan: lead.floorPlan!, reviewOnly: true })}>Review room matches</Button>}
      </div>}
    </>}
    <p>Budget · {budget ?? "Not captured"} {editable && allowed("estimation.lead.update") &&
      <Button variant="quiet" size="compact" onClick={() => setEditBudget(true)}>Edit lead budget</Button>}</p>
    {editBudget && <LeadSiteScopeDialog lead={lead} onClose={() => setEditBudget(false)} />}
    <h4>Rooms and measurements</h4>
    <Measurements estimate={estimate} onReviewRoom={onReviewRoom} onReviewSetup={onReviewSetup} />
    {(!estimateId || needsSave) && <p role="status">Save the estimate to use the latest rooms, measurements and tiers in the brief.</p>}
    {query.isLoading && <p role="status">Loading saved brief…</p>}
    {query.isError && <p role="alert">{query.error.message} <Button variant="secondary" onClick={() => void query.refetch()}>Retry brief</Button></p>}
    {brief && active && <>
      <p>Saved tiers · {brief.tiers.join(", ") || "No tier selected"} <Button size="compact" variant="quiet" onClick={onReviewSetup}>Review setup</Button></p>
      <h4>Client requests</h4>
      {requests.length ? <>
        <ul>{requests.map(request => <li key={request.id}>{request.text} · {request.status}</li>)}</ul>
        {onOpenRequests && <Button variant="secondary" size="compact" onClick={onOpenRequests}>Review client requests</Button>}
      </> : <p>No open or included client requests.</p>}
      <h4>Requirements and design brief</h4>
      <p>These notes are for estimation. Client requests and design approval are recorded separately.</p>
      {brief.updatedAt && <p>Revision {brief.version} · {brief.updatedBy} · {new Date(brief.updatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</p>}
      {!active.requirements.trim() && !active.designBrief.trim() && <p>Project requirements and design brief are blank. You can still estimate manually.</p>}
      <fieldset disabled={!canEdit || Boolean(conflict)}>
        <legend>Project</legend>
        <BriefFields value={active} onChange={fields => setDraft({ ...active, ...fields })} />
        {active.rooms.map(row => {
          const name = brief.rooms.find(item => item.roomId === row.roomId)?.roomName ?? "Removed room";
          return <details key={row.roomId}>
            <summary>{name} · Room brief</summary>
            <BriefFields room={name} value={row} onChange={fields => setDraft({ ...active,
              rooms: active.rooms.map(room => room.roomId === row.roomId ? { ...room, ...fields } : room) })} />
          </details>;
        })}
      </fieldset>
      {conflict && <p role="alert">The saved brief or room list changed. Your text is preserved above. Copy any changes you need before reloading the saved brief.</p>}
      {save.error && <p role="alert">{save.error.message}</p>}
      {save.isSuccess && !draft && <p role="status">Brief saved.</p>}
      {editable && <div className="estimate-brief__actions">
        <Button size="compact" busy={save.isPending} disabled={needsSave || !draft || Boolean(conflict) || query.isFetching}
          onClick={() => draft && save.mutate(draft)}>Save brief</Button>
        {draft && <Button size="compact" variant="quiet" disabled={save.isPending} onClick={() => { setDraft(null); save.reset(); }}>
          {conflict ? "Reload saved brief" : "Discard brief edits"}
        </Button>}
      </div>}
      {!needsSave && <CatalogueReadiness result={eligibility} brief={brief} disabled={!editable} onRequestMissingItem={onRequestMissingItem} />}
      {children && (draft || needsSave || save.isPending ? <p role="status">Save the estimate and brief before drafting with Claude.</p> : children)}
    </>}
  </>;
}

export function EstimateDesignBrief(props: Props) {
  const [opened, setOpened] = useState(false);
  const details = useRef<HTMLDetailsElement>(null);
  const [source, setSource] = useState<PlanSource>();
  const entryHandled = useRef(false);
  const [planChanged, setPlanChanged] = useState(false);
  const current = props.lead.floorPlan;
  const readPlan = (value: PlanSource) => {
    if (!details.current || details.current.hidden) return;
    entryHandled.current = true;
    setPlanChanged(false);
    details.current.open = true;
    setOpened(true);
    setSource(value);
  };
  useEffect(() => {
    if (entryHandled.current || !props.initialPlanReview || !props.planEditor || props.hidden || !props.editable) return;
    entryHandled.current = true;
    const expected = props.initialPlanReview.uploadedAt;
    if (expected && expected !== current?.uploadedAt) {
      setPlanChanged(true);
      if (details.current) details.current.open = true;
      setOpened(true);
      return;
    }
    if (current) readPlan({ plan: current });
  }, [current, props.initialPlanReview, props.planEditor, props.hidden, props.editable]);
  const currentPlan = source && current && source.plan.uploadedAt === current.uploadedAt &&
    source.plan.fileName === current.fileName && source.plan.sizeBytes === current.sizeBytes && source.plan.mimeType === current.mimeType;
  return <>
    <details ref={details} hidden={props.hidden} className="estimate-brief" onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
      <summary>Documents and brief</summary>
      {opened && <BriefWorkspace key={`${props.lead.id}:${props.estimate?.id ?? ""}`} {...props} readPlan={readPlan} />}
    </details>
    {planChanged && !props.hidden && <p role="alert">The attached plan changed. Check the current file in Documents and brief before reading measurements.</p>}
    {source && props.planEditor && !props.hidden && (currentPlan
      ? <FloorPlanMeasurementReview key={JSON.stringify([props.lead.id, source.plan.uploadedAt, source.plan.fileName, source.plan.sizeBytes])}
          leadId={props.lead.id} source={source} disabled={!props.editable}
          {...props.planEditor}
          onClose={() => setSource(undefined)} onApply={changes => {
            if (!props.editable || props.planEditor?.onApply(changes) === false) return false;
            setSource(undefined);
            if (details.current) details.current.open = false;
          }} />
      : <p role="alert">The attached plan changed or could not be refreshed. Read the current plan again.</p>)}
  </>;
}
