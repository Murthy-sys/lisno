import { FURNITURE_VISIT_FEE_PAISE } from "../../../../shared/projects/furnitureVisitFee";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Checkbox, Field, FileInput, Input, Radio, Select, Textarea } from "../../components/ui/Field";
import { furnitureLinearUnits, isFurnitureLinearUnit, savedFurnitureLinearUnit } from "./furnitureLinearUnits";
import { FurnitureRequirementsReview } from "./FurnitureRequirementsReview";
import { getFurnitureUoms, performDesignWorkflowAction, projectWorkflowKeys, type DesignStageOperational, type DesignWorkflowAction, type DesignWorkflowStage, type DesignWorkflowView } from "./projectWorkflowApi";
import { useRefreshDesignWorkflow } from "./useRefreshDesignWorkflow";
import "./existingFurnitureWorkflow.css";

const formatVisitFee = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0 }).format(paise / 100);
const assistanceConfirmationLabel = "Acknowledge and request";
const supported = new Set(["furniture_upload", "furniture_dimensions_approve", "furniture_dimensions_return"]);
type FurnitureScopeReview = NonNullable<DesignStageOperational["furnitureReview"]>;
interface PersonalItem {
  id: string; name: string; uomId: string; dimensionUnit: string; measurementType: "dimensions" | "count";
  length: string; width: string; height: string; quantity: string;
}
const newItem = (): PersonalItem => ({ id: crypto.randomUUID(), name: "", uomId: "", dimensionUnit: "", measurementType: "dimensions", length: "", width: "", height: "", quantity: "" });

export function ExistingFurnitureWorkflow({ workflow, stage, refreshError = false, refreshing = false, presentation }: {
  workflow: DesignWorkflowView; stage: DesignWorkflowStage; refreshError?: boolean; refreshing?: boolean; presentation?: "full" | "client" | "designer";
}) {
  const [selected, setSelected] = useState<DesignWorkflowAction | null>(null);
  const [notice, setNotice] = useState("");
  const [choiceRevision, resetChoice] = useState(0);
  const operational = stage.operational;
  if (!operational) return null;
  const request = operational.clientFurnitureRequest;
  const review = operational.furnitureReview;
  const choice = presentation !== "designer" && (!review || review.status !== "source_issue" && review.approvedScopeRevision !== undefined)
    ? operational.availableActions.find(action => action.actor === "client" && action.id === (review ? "furniture_scope_review" : "furniture_choice"))
    : undefined;
  const feeConfirmation = operational.availableActions.find(action => action.id === "furniture_fee_confirm" && action.actor === "client");
  const actions = operational.availableActions.filter(action => supported.has(action.id));
  const names = request?.roomIds.map(id => operational.rooms?.find(room => room.id === id)?.name ?? workflow.furnitureRooms?.find(room => room.id === id)?.name).filter(Boolean);
  const choiceForm = choice ? <FurnitureChoiceForm key={`${workflow.projectId}:${stage.id}:${request?.responseEventId ?? request?.requestEventId ?? ""}:${choiceRevision}`}
    workflow={workflow} stage={stage} action={choice} review={review} onReset={() => resetChoice(value => value + 1)}
    onSaved={review ? () => setNotice("Existing furniture review saved.") : undefined}
    blocked={refreshing || refreshError} clientLayout={presentation === "client"} /> : null;
  return <section className="existing-furniture" aria-label="Existing furniture collection">
    {notice ? <p role="status">{notice}</p> : null}
    {review && presentation !== "designer" ? <FurnitureReviewSummary review={review} workflow={workflow} operational={operational} /> : null}
    {!review && (choiceForm ?? (request?.hasFurniture == null ? <p>Awaiting the Client’s furniture confirmation.</p> : null))}
    {request?.hasFurniture === false ? <p>The Client confirmed there is no existing furniture.</p> : request?.hasFurniture === true ? <div>
      <p>Rooms: {names?.join(", ") || "Room details unavailable"}</p>
      <p>{request.needsAssistance ? !feeConfirmation && request.assistanceFeePaise != null
        ? `Lisno assistance requested. ${formatVisitFee(request.assistanceFeePaise)} per visit before GST.`
        : "Lisno assistance requested." : "The Client will provide the existing furniture dimensions."}</p>
    </div> : null}
    {feeConfirmation ? <FurnitureFeeConfirmation key={`${workflow.projectId}:${stage.id}:${operational.version}`}
      projectId={workflow.projectId} stageId={stage.id} version={operational.version}
      blocked={refreshing || refreshError} action={feeConfirmation} /> : null}
    {operational.rooms?.some(room => room.dimensions) ? <FurnitureRequirementsReview key={`${workflow.projectId}:${stage.id}:${operational.version}`} projectId={workflow.projectId} operational={operational} /> : null}
    {review ? choiceForm : null}
    <div className="existing-furniture__actions">{actions.map(action => <div key={action.id}><Button variant="secondary" disabled={Boolean(action.disabledReason) || refreshError || refreshing} onClick={() => { setNotice(""); setSelected(action); }}>{action.label}</Button>{action.disabledReason ? <p>{action.disabledReason}</p> : null}</div>)}</div>
    {refreshError ? <p role="alert">Refresh the project workflow before changing furniture details.</p> : null}
    {selected ? <FurnitureActionForm key={selected.id} action={selected} workflow={workflow} stage={stage} blocked={refreshError || refreshing}
      onClose={() => setSelected(null)} onSaved={() => { setSelected(null); setNotice(selected.id === "furniture_upload" && selected.actor === "client" ? "Furniture dimensions saved and confirmed." : selected.id === "furniture_upload" ? "Dimensions submitted for Client approval." : "Furniture review saved."); }} /> : null}
  </section>;
}

function FurnitureReviewSummary({ review, workflow, operational }: {
  review: FurnitureScopeReview; workflow: DesignWorkflowView; operational: DesignStageOperational;
}) {
  const currentRooms = review.currentRooms ?? workflow.furnitureRooms ?? [];
  const roomNames = review.affectedRoomIds.map(id => currentRooms.find(room => room.id === id)?.name
    ?? operational.rooms?.find(room => room.id === id)?.name).filter(Boolean);
  return <div>
    <p><strong>Review existing furniture</strong></p>
    {review.status === "source_issue" ? <p role="status">{review.reason ?? "The approved estimate source must be resolved before reviewing existing furniture."}</p>
      : review.status === "confirm_saved" ? <p>The rooms still match the saved furniture details. Confirm the details or make any corrections.</p>
      : <p>{roomNames.length ? `Rooms to review: ${roomNames.join(", ")}.` : "Review your furniture details against the current approved rooms."}</p>}
  </div>;
}

function FurnitureFeeConfirmation({ projectId, stageId, version, blocked, action }: {
  projectId: string; stageId: string; version: number; blocked: boolean; action: DesignWorkflowAction;
}) {
  const refresh = useRefreshDesignWorkflow({ includeEstimatePricing: true });
  const commandKey = useRef<string>(null);
  const submitting = useRef(false);
  const mutation = useMutation({
    mutationFn: (idempotencyKey: string) => performDesignWorkflowAction({
      projectId, stageId, expectedVersion: version, action: "furniture_fee_confirm", data: {}, idempotencyKey
    }),
    onSuccess: refresh,
    onError: refresh,
    onSettled: () => { submitting.current = false; }
  });
  const disabled = blocked || Boolean(action.disabledReason) || mutation.isPending || mutation.isSuccess;
  return <div className="existing-furniture__fee">
    <p>One Lisno furniture measurement visit costs <strong>{formatVisitFee(FURNITURE_VISIT_FEE_PAISE)}</strong> before GST. Acknowledging this fee adds it to your current estimate.</p>
    <Button type="button" busy={mutation.isPending} disabled={disabled} onClick={() => {
      if (disabled || submitting.current) return;
      submitting.current = true;
      commandKey.current ??= crypto.randomUUID();
      mutation.mutate(commandKey.current);
    }}>{action.label}</Button>
    {action.disabledReason ? <p>{action.disabledReason}</p> : null}
    {mutation.isError ? <p role="alert">{mutation.error instanceof Error ? mutation.error.message : "The furniture visit fee could not be confirmed."}</p> : null}
  </div>;
}

function FurnitureChoiceForm({ workflow, stage, action, review, blocked, onReset, onSaved, clientLayout }: {
  workflow: DesignWorkflowView; stage: DesignWorkflowStage; action: DesignWorkflowAction; review?: FurnitureScopeReview;
  blocked: boolean; onReset: () => void; onSaved?: () => void; clientLayout: boolean;
}) {
  const id = useId();
  const refresh = useRefreshDesignWorkflow({ includeEstimatePricing: true });
  const operational = stage.operational!;
  const request = operational.clientFurnitureRequest;
  const rooms = review?.currentRooms ?? workflow.furnitureRooms ?? [];
  const [reviewRevision] = useState(review?.approvedScopeRevision);
  const [editing, setEditing] = useState(false);
  const confirmingSaved = review?.status === "confirm_saved" && !editing;
  const [hasFurniture, setHasFurniture] = useState(request?.hasFurniture == null ? "" : String(request.hasFurniture));
  const [assistance, setAssistance] = useState(request?.needsAssistance == null ? "" : String(request.needsAssistance));
  const [roomIds, setRoomIds] = useState(() => rooms.filter(room => request?.roomIds.includes(room.id)).map(room => room.id));
  const [measurementRoomIds, setMeasurementRoomIds] = useState<string[]>([]);
  const [draftVersion, setDraftVersion] = useState<number | null>(null);
  const stale = (draftVersion !== null && draftVersion !== operational.version) || reviewRevision !== review?.approvedScopeRevision;
  const command = useRef<{ signature: string; key: string } | null>(null);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const mutation = useMutation({
    mutationFn: ({ data, idempotencyKey }: { data: Record<string, unknown>; idempotencyKey: string }) => performDesignWorkflowAction({ projectId: workflow.projectId,
      stageId: stage.id, expectedVersion: draftVersion ?? operational.version, action: action.id, data, idempotencyKey, note: "" }),
    onSuccess: async () => { await refresh(); onSaved?.(); },
    onError: refresh,
    onSettled: () => { submitting.current = false; }
  });
  const disabled = blocked || stale || Boolean(action.disabledReason) || mutation.isPending || mutation.isSuccess;
  const [roomsOpen, setRoomsOpen] = useState(false);
  const roomTrigger = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (editing) form.current?.querySelector<HTMLElement>("input[type=radio], select")?.focus();
  }, [editing]);
  const previouslySelectedRooms = rooms.filter(room => roomIds.includes(room.id) && request?.roomIds.includes(room.id) &&
    operational.rooms?.some(saved => saved.id === room.id && saved.dimensions) && !review?.affectedRoomIds.includes(room.id));
  const updateChoice = (setter: (value: string) => void, value: string) => {
    setDraftVersion(operational.version);
    setter(value);
    setError("");
  };
  const toggleRoom = (roomId: string, checked: boolean) => {
    setDraftVersion(operational.version);
    setRoomIds(previous => checked ? [...previous, roomId] : previous.filter(value => value !== roomId));
    if (!checked) setMeasurementRoomIds(previous => previous.filter(value => value !== roomId));
    setError("");
  };
  return <form ref={form} className={clientLayout ? "existing-furniture__form existing-furniture__form--client" : "existing-furniture__form"} aria-label={action.label} noValidate onSubmit={event => {
    event.preventDefault();
    if (disabled || submitting.current) return;
    if (!confirmingSaved && !hasFurniture) { setError("Choose Yes or No."); return; }
    if (!confirmingSaved && hasFurniture === "true" && !roomIds.length) { setError("Select at least one room."); return; }
    if (!confirmingSaved && hasFurniture === "true" && !assistance) { setError("Choose whether you need assistance."); return; }
    setError(""); submitting.current = true;
    const choiceData = hasFurniture === "true" ? { hasFurniture: true, roomIds, needsAssistance: assistance === "true" } : { hasFurniture: false };
    const remeasure = previouslySelectedRooms.filter(room => measurementRoomIds.includes(room.id)).map(room => room.id);
    const data = review
      ? confirmingSaved ? { expectedScopeRevision: reviewRevision, mode: "confirm_saved" }
        : { expectedScopeRevision: reviewRevision, mode: "update_details", ...choiceData,
          ...(hasFurniture === "true" && remeasure.length ? { measurementRoomIds: remeasure } : {}) }
      : choiceData;
    const signature = JSON.stringify(data);
    if (command.current?.signature !== signature) command.current = { signature, key: crypto.randomUUID() };
    mutation.mutate({ data, idempotencyKey: command.current.key });
  }}>
    <fieldset disabled={disabled}>
      {confirmingSaved ? null : clientLayout ? <>
        <FurnitureAnswer label="Do you have existing furniture?" name={`${id}-furniture`} value={hasFurniture}
          onChange={value => { updateChoice(setHasFurniture, value); if (value === "false") setRoomsOpen(false); }} />
        {hasFurniture === "true" ? <>
          <div className="existing-furniture__question" role="group" aria-labelledby={`${id}-rooms-label`}>
            <span id={`${id}-rooms-label`}>Rooms with existing furniture</span>
            {rooms.length ? <div className="existing-furniture__picker" onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget)) setRoomsOpen(false);
            }} onKeyDown={event => {
              if (event.key === "Escape" && roomsOpen) {
                event.preventDefault();
                event.stopPropagation();
                setRoomsOpen(false);
                roomTrigger.current?.focus();
              }
            }}>
              <div className="existing-furniture__picker-field">
                {rooms.filter(room => roomIds.includes(room.id)).map(room => <span className="existing-furniture__chip" key={room.id}>
                  {room.name}
                  <button type="button" aria-label={`Remove ${room.name}`} onClick={() => { toggleRoom(room.id, false); roomTrigger.current?.focus(); }}>×</button>
                </span>)}
                <button ref={roomTrigger} type="button" className="existing-furniture__picker-trigger ui-expansion-trigger"
                  aria-expanded={roomsOpen} aria-controls={`${id}-rooms`} onClick={() => setRoomsOpen(open => !open)}>Select rooms</button>
              </div>
              <div id={`${id}-rooms`} className="existing-furniture__picker-options" hidden={!roomsOpen}>
                {rooms.map(room => <label key={room.id}><Checkbox checked={roomIds.includes(room.id)}
                  onChange={event => toggleRoom(room.id, event.currentTarget.checked)} />{room.name}</label>)}
              </div>
            </div> : <p>No approved project rooms are available.</p>}
          </div>
          <FurnitureAnswer label="Need Lisno assistance?" name={`${id}-assistance`} value={assistance} onChange={value => updateChoice(setAssistance, value)} />
          {assistance === "true" && !review ? <p className="existing-furniture__fee">Additional fee <strong>{formatVisitFee(FURNITURE_VISIT_FEE_PAISE)}</strong> per visit before GST. Confirming adds one visit to your current estimate.</p> : null}
        </> : null}
      </> : <>
      <Field id={`${id}-furniture`} label="Do you have existing furniture?" required>{props => <Select {...props} value={hasFurniture} onChange={event => { setDraftVersion(operational.version); setHasFurniture(event.target.value); setError(""); }}>
        <option value="">Select</option><option value="true">Yes</option><option value="false">No</option>
      </Select>}</Field>
      {hasFurniture === "true" ? <>
        <fieldset><legend>Rooms with existing furniture</legend>{rooms.map(room => <label key={room.id}>
          <Checkbox checked={roomIds.includes(room.id)} onChange={event => toggleRoom(room.id, event.currentTarget.checked)} />{room.name}</label>)}{!rooms.length ? <p>No approved project rooms are available.</p> : null}</fieldset>
        <Field id={`${id}-assistance`} label="Need Lisno assistance?" required>{props => <Select {...props} value={assistance} onChange={event => { setDraftVersion(operational.version); setAssistance(event.target.value); setError(""); }}>
          <option value="">Select</option><option value="true">Yes</option><option value="false">No, I will provide the dimensions</option>
        </Select>}</Field>
        {assistance === "true" && !review ? <p>Additional fee <strong>{formatVisitFee(FURNITURE_VISIT_FEE_PAISE)}</strong> per visit before GST. Confirming adds one visit to your current estimate.</p> : null}
      </> : null}
      </>}
      {review && !confirmingSaved && hasFurniture === "true" && previouslySelectedRooms.length ? <fieldset>
        <legend>Additional rooms needing updated measurements</legend>
        {previouslySelectedRooms.map(room => <label key={room.id}><Checkbox checked={measurementRoomIds.includes(room.id)} onChange={event => {
          const checked = event.currentTarget.checked;
          setDraftVersion(operational.version);
          setMeasurementRoomIds(previous => checked ? [...previous, room.id] : previous.filter(id => id !== room.id));
        }} />{room.name}</label>)}
      </fieldset> : null}
      <div className="existing-furniture__actions">
        <Button type="submit" busy={mutation.isPending} disabled={disabled}>{review ? confirmingSaved ? "Confirm saved details" : "Save furniture details"
          : hasFurniture === "true" && assistance === "true" ? assistanceConfirmationLabel : action.label}</Button>
        {confirmingSaved ? <Button type="button" variant="secondary" onClick={() => {
          setDraftVersion(operational.version); setEditing(true);
        }}>Update furniture details</Button> : null}
      </div>
    </fieldset>
    {stale ? <p role="alert">The project workflow changed. <Button variant="quiet" onClick={onReset}>Review current furniture details</Button></p> : null}
    {action.disabledReason ? <p>{action.disabledReason}</p> : null}
    {error ? <p role="alert">{error}</p> : null}
    {mutation.isError ? <p role="alert">{mutation.error instanceof Error ? mutation.error.message : "The furniture choice could not be saved."}</p> : null}
  </form>;
}

function FurnitureAnswer({ label, name, value, onChange }: {
  label: string; name: string; value: string; onChange: (value: string) => void;
}) {
  return <div className="existing-furniture__question" role="radiogroup" aria-labelledby={`${name}-label`} aria-required="true">
    <span id={`${name}-label`}>{label} <span aria-hidden="true">*</span></span>
    <div className="existing-furniture__answers">
      <label><Radio name={name} value="true" checked={value === "true"} onChange={() => onChange("true")} />Yes</label>
      <label><Radio name={name} value="false" checked={value === "false"} onChange={() => onChange("false")} />No</label>
    </div>
  </div>;
}

function FurnitureActionForm({ action, workflow, stage, blocked, onClose, onSaved }: {
  action: DesignWorkflowAction; workflow: DesignWorkflowView; stage: DesignWorkflowStage; blocked: boolean; onClose: () => void; onSaved: () => void;
}) {
  const id = useId();
  const refresh = useRefreshDesignWorkflow();
  const operational = stage.operational!;
  const request = operational.clientFurnitureRequest;
  const upload = action.id === "furniture_upload";
  const review = action.id === "furniture_dimensions_approve" || action.id === "furniture_dimensions_return";
  const selfEntry = upload && action.actor === "client";
  const rooms = (operational.rooms ?? []).filter(room =>
    request?.roomIds.includes(room.id) && (upload ? !room.dimensions || room.dimensions.status === "changes_requested" : !review || room.dimensions && (
      action.actor === "client" ? room.dimensions.provenance === "designer_assisted" && room.dimensions.status === "pending"
        : action.id === "furniture_dimensions_return" && room.dimensions.provenance === "client_self" && room.dimensions.status === "approved")));
  const [version] = useState(operational.version);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [roomIds, setRoomIds] = useState(() => rooms.map(room => room.id));
  const [confirmed, setConfirmed] = useState(false);
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [items, setItems] = useState<Record<string, PersonalItem[]>>(() => Object.fromEntries(rooms.map(room => {
    const saved = operational.rooms?.find(value => value.id === room.id)?.dimensions?.items;
    return [room.id, saved?.length ? saved.map(item => ({ id: item.id, name: item.name, uomId: item.uomId ?? "", dimensionUnit: savedFurnitureLinearUnit(item.unit), measurementType: item.measurementType ?? "dimensions",
      length: item.measurementType !== "count" ? String(item.length) : "", width: item.measurementType !== "count" ? String(item.width) : "", height: item.measurementType !== "count" && item.height !== undefined ? String(item.height) : "", quantity: item.measurementType === "count" ? String(item.quantity) : "" })) : [newItem()]];
  })));
  const [submissions] = useState(() => new Map((operational.rooms ?? []).flatMap(room => room.dimensions ? [[room.id, room.dimensions.submissionEventId] as const] : [])));
  const submitting = useRef(false);
  const needsCountUnits = upload && roomIds.some(roomId => items[roomId]?.some(item => item.measurementType === "count"));
  const uoms = useQuery({ queryKey: projectWorkflowKeys.furnitureUoms(workflow.projectId), queryFn: ({ signal }) => getFurnitureUoms(workflow.projectId, signal), enabled: needsCountUnits, retry: false });
  const mutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => performDesignWorkflowAction({ projectId: workflow.projectId, stageId: stage.id, expectedVersion: version, action: action.id, data, idempotencyKey, note: note.trim(), file }),
    onSuccess: async () => { await refresh(); onSaved(); },
    onError: async () => { await refresh(); },
    onSettled: () => { submitting.current = false; }
  });
  const currentAction = operational.availableActions.find(value => value.id === action.id);
  const stale = version !== operational.version || !currentAction || Boolean(currentAction.disabledReason);
  const disabled = blocked || stale || mutation.isPending;
  const changeItem = (roomId: string, itemId: string, update: Partial<PersonalItem>) => {
    setDirty(true); setError(""); setItems(previous => ({ ...previous, [roomId]: previous[roomId]!.map(item => item.id === itemId ? { ...item, ...update } : item) }));
  };
  const submit = () => {
    if (disabled || submitting.current) return;
    let data: Record<string, unknown>;
    if (!roomIds.length) { setError("Select at least one room."); return; }
    if (review) {
      if (action.id === "furniture_dimensions_return" && !note.trim()) { setError("Explain which measurements need correction."); return; }
      data = { submissions: roomIds.map(roomId => ({ roomId, submissionEventId: submissions.get(roomId) })) };
    } else {
      if (needsCountUnits && (!uoms.data || uoms.isError)) { setError("Load the configured units before submitting counts."); return; }
      if (selfEntry && !confirmed) { setError("Confirm that you have checked the measurements."); return; }
      const parsed = [];
      for (const roomId of roomIds) {
        if (!items[roomId]?.length) { setError("Add at least one furniture item for each selected room."); return; }
        const rowItems = [];
        for (const item of items[roomId]!) {
          if (!item.name.trim()) { setError("Enter a name for each furniture item."); return; }
          if (item.measurementType === "count" && !uoms.data?.some(unit => unit.id === item.uomId)) { setError("Select a configured unit for each count item."); return; }
          if (item.measurementType === "count") {
            if (!/^\d+$/.test(item.quantity.trim()) || !Number.isSafeInteger(Number(item.quantity)) || Number(item.quantity) <= 0) { setError("Enter a positive whole-number count for each count item."); return; }
            rowItems.push({ id: item.id, name: item.name.trim(), uomId: item.uomId, measurementType: "count", quantity: Number(item.quantity) });
          } else {
            if (!isFurnitureLinearUnit(item.dimensionUnit)) { setError("Select mm, cm or ft for each item requiring dimensions."); return; }
            if ([item.length, item.width, ...(item.height.trim() ? [item.height] : [])].some(value => !value.trim() || !Number.isFinite(Number(value)) || Number(value) <= 0)) { setError("Enter positive length and width, and a positive height when provided."); return; }
            rowItems.push({ id: item.id, name: item.name.trim(), dimensionUnit: item.dimensionUnit, measurementType: "dimensions", length: Number(item.length), width: Number(item.width), ...(item.height.trim() ? { height: Number(item.height) } : {}) });
          }
        }
        parsed.push({ roomId, items: rowItems });
      }
      data = { rooms: parsed, ...(selfEntry ? { confirmed: true } : {}) };
    }
    if (action.requiresProof && !file) { setError("Attach the required evidence document."); return; }
    if (file && !/\.(pdf|png|jpe?g|webp)$/iu.test(file.name)) { setError("Choose a PDF, JPG, PNG or WebP file."); return; }
    setError(""); submitting.current = true; mutation.mutate(data);
  };
  return <ContextPanel title={action.label} eyebrow="Existing furniture" className="existing-furniture-panel" width={upload ? "wide" : "medium"} dirty={dirty} busy={mutation.isPending} onClose={onClose}
    footer={({ requestClose }) => <div className="existing-furniture__actions"><Button type="submit" form={`${id}-form`} busy={mutation.isPending} disabled={disabled || needsCountUnits && (uoms.isPending || uoms.isError)}>{action.label}</Button><Button variant="secondary" disabled={mutation.isPending} onClick={requestClose}>Cancel</Button></div>}>
    <form id={`${id}-form`} className="existing-furniture__form" noValidate aria-label={action.label} onSubmit={event => { event.preventDefault(); submit(); }}>
      <fieldset disabled={disabled}>
        <fieldset><legend>{review ? "Rooms to review" : "Rooms"}</legend>{rooms.map(room => <label key={room.id}><Checkbox checked={roomIds.includes(room.id)} onChange={event => { setRoomIds(previous => event.target.checked ? [...previous, room.id] : previous.filter(value => value !== room.id)); setDirty(true); }} />{room.name}</label>)}{!rooms.length ? <p>No applicable project rooms are available.</p> : null}</fieldset>
        {upload ? <>
          {!needsCountUnits ? null : uoms.isPending ? <p role="status">Loading configured units…</p> : uoms.isError ? <p role="alert">Units could not be loaded. <Button variant="secondary" onClick={() => void uoms.refetch()}>Retry units</Button></p> : null}
          {rooms.filter(room => roomIds.includes(room.id)).map(room => <section className="existing-furniture__room" key={room.id} aria-label={`Furniture in ${room.name}`}><h3>{room.name}</h3>
            {(items[room.id] ?? []).map((item, index) => <fieldset className="existing-furniture__item" key={item.id}><legend>Furniture item {index + 1}</legend>
              <Field id={`${id}-${item.id}-name`} label={`Item name in ${room.name}`} required>{props => <Input {...props} maxLength={200} value={item.name} onChange={event => changeItem(room.id, item.id, { name: event.target.value })} />}</Field>
              <Field id={`${id}-${item.id}-type`} label={`Measurement type for item ${index + 1}`} required>{props => <Select {...props} value={item.measurementType} onChange={event => changeItem(room.id, item.id, { measurementType: event.target.value as PersonalItem["measurementType"] })}><option value="dimensions">Dimensions</option><option value="count">Count</option></Select>}</Field>
              {item.measurementType === "count" ? <Field id={`${id}-${item.id}-unit`} label={`Unit for item ${index + 1}`} required>{props => <Select {...props} value={item.uomId} onChange={event => changeItem(room.id, item.id, { uomId: event.target.value })}><option value="">Choose unit</option>{uoms.data?.map(unit => <option key={unit.id} value={unit.id}>{unit.name} ({unit.code})</option>)}</Select>}</Field> : <Field id={`${id}-${item.id}-unit`} label={`Dimension unit for item ${index + 1}`} hint="Applies to length, width, and height." required>{props => <Select {...props} value={item.dimensionUnit} onChange={event => changeItem(room.id, item.id, { dimensionUnit: event.target.value })}><option value="">Choose unit</option>{furnitureLinearUnits.map(unit => <option key={unit} value={unit}>{unit}</option>)}</Select>}</Field>}
              {(item.measurementType === "count" ? ["quantity"] as const : ["length", "width", "height"] as const).map(field => <Field key={field} id={`${id}-${item.id}-${field}`} label={`${field === "quantity" ? "Count" : field[0]!.toUpperCase() + field.slice(1)} for item ${index + 1}`} required={field !== "height"}>{props => <Input {...props} type="text" inputMode={field === "quantity" ? "numeric" : "decimal"} value={item[field]} onChange={event => changeItem(room.id, item.id, { [field]: event.target.value })} />}</Field>)}
              <Button variant="quiet" onClick={() => { setItems(previous => ({ ...previous, [room.id]: previous[room.id]!.filter(value => value.id !== item.id) })); setDirty(true); }}>Remove item {index + 1}</Button>
            </fieldset>)}
            <Button variant="secondary" onClick={() => { setItems(previous => ({ ...previous, [room.id]: [...(previous[room.id] ?? []), newItem()] })); setDirty(true); }}>Add furniture item in {room.name}</Button>
          </section>)}
          {selfEntry ? <label><Checkbox checked={confirmed} onChange={event => { setConfirmed(event.target.checked); setDirty(true); }} />I have checked and confirm these furniture measurements.</label> : <p>The Client will review these measurements before the rooms are marked ready.</p>}
        </> : null}
        {action.requiresProof || upload ? <Field id={`${id}-file`} label={action.requiresProof ? "Furniture dimensions evidence" : "Supporting document (optional)"} required={action.requiresProof}>{props => <FileInput {...props} accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={event => { setFile(event.target.files?.[0] ?? null); setDirty(true); }} />}</Field> : null}
        {action.id === "furniture_dimensions_return" ? <Field id={`${id}-reason`} label="Corrections needed" required>{props => <Textarea {...props} value={note} maxLength={1000} onChange={event => { setNote(event.target.value); setDirty(true); }} />}</Field> : null}
      </fieldset>
      {stale ? <p role="alert">The furniture request changed. Your entries are preserved. Close this form and review the current request before submitting.</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      {mutation.isError ? <p role="alert">{mutation.error instanceof Error ? mutation.error.message : "The action could not be saved."}</p> : null}
    </form>
  </ContextPanel>;
}
