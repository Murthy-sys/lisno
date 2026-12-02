import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import type { CustomCostInputs, CustomCostingLine, CustomCostingWorkspace } from "../../../../shared/estimation/estimateCustomCosting";
import { costingLanguageLabel } from "../leads/CustomCostingPanel";
import { costingDenied, customCostingActor, customCostingKeys, customCostingPageSize, getCustomCostingInbox, useCustomCostingCommand, useCustomCostingWorkspace } from "../leads/customCostingApi";
import { configuredQuantityUnits, parseSellingRate } from "../leads/configuredEstimate";
import "../leads/customCosting.css";

const money = (paise: number | null) => paise === null ? "Not available" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
// Older API responses can report an approved state alongside outdated action flags.
const hasCostingActions = (line: CustomCostingLine) => line.state !== "approved" && line.state !== "changes_requested" &&
  (line.canSave || line.canApprove || line.canRequestChanges);

export function DesignerCustomCostingInbox() {
  const auth = useAuth();
  const actor = customCostingActor(auth);
  const enabled = auth.user?.role === "designer" && hasFrontendPermission(auth.authorization ?? null, "design.custom_costing.read");
  const { key: locationKey } = useLocation();
  const inbox = useQuery({ queryKey: customCostingKeys.inbox(actor, 0, ""), queryFn: () => getCustomCostingInbox(0), enabled, retry: false, refetchInterval: 60_000 });
  if (!enabled || costingDenied(inbox.error)) return null;
  const label = `Custom item costing${inbox.data ? ` (${inbox.data.pagination.total})` : inbox.isError ? " · Retry" : ""}`;
  return <CostingInboxPopup key={JSON.stringify([actor, locationKey])} actor={actor} label={label} />;
}

function CostingInboxPopup({ actor, label }: { actor: string; label: string }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  return <>
    <button ref={triggerRef} type="button" className="designer-assignment-reminder" aria-haspopup="dialog" aria-expanded={open}
      onClick={() => setOpen(true)}>{label}</button>
    {open ? <Dialog title="Custom item costing" eyebrow="Design" className="custom-costing-dialog"
      returnFocusRef={triggerRef} onClose={() => setOpen(false)}>
      <div className="ui-dialog__body"><CostingQueue actor={actor} embedded /></div>
    </Dialog> : null}
  </>;
}

export function DesignerCustomCostingQueue() {
  const auth = useAuth();
  const actor = customCostingActor(auth);
  if (auth.user?.role !== "designer" || !hasFrontendPermission(auth.authorization ?? null, "design.custom_costing.read")) return <p>Your current access does not allow Designer costing requests.</p>;
  return <CostingQueue key={actor} actor={actor} />;
}

function CostingQueue({ actor, embedded = false }: { actor: string; embedded?: boolean }) {
  const auth = useAuth();
  const [offset, setOffset] = useState(0);
  const [status, setStatus] = useState("");
  const inbox = useQuery({ queryKey: customCostingKeys.inbox(actor, offset, status), queryFn: () => getCustomCostingInbox(offset, status), retry: false, refetchInterval: 60_000 });
  const command = useCustomCostingCommand();
  const data = !costingDenied(inbox.error) ? inbox.data : undefined;
  const canDecide = hasFrontendPermission(auth.authorization ?? null, "design.custom_costing.decide");
  const refresh = async () => { await inbox.refetch(); command.clearFailure(); };
  const TaskHeading = embedded ? "h3" : "h2";
  return <section className={embedded ? "custom-costing custom-costing--popup" : "custom-costing custom-costing-page"} aria-label={embedded ? "Costing requests" : undefined} aria-labelledby={embedded ? undefined : "custom-costing-tasks-title"}>
    {!embedded ? <h1 id="custom-costing-tasks-title">Custom item costing</h1> : null}<p>{embedded ? "Accept a request, then enter and save the Custom item prices." : "Review pending requests and finish the Custom item costs you have accepted."}</p>
    {!embedded ? <label>Show costing requests<select value={status} disabled={command.blocked} onChange={event => { setStatus(event.target.value); setOffset(0); }}>
      <option value="">Active costing tasks</option><option value="pending">Pending</option><option value="accepted">Accepted</option><option value="declined">Declined</option><option value="cancelled">Cancelled</option>
    </select></label> : null}
    {inbox.isPending ? <p role="status">Loading costing requests…</p> : null}
    {inbox.isError ? <div role="alert"><p>{costingDenied(inbox.error) ? "Your current access does not allow these costing requests." : "Costing requests could not be refreshed."}</p><Button variant="secondary" onClick={() => void refresh()}>Retry costing requests</Button></div> : null}
    {command.isError ? <div role="alert"><p>{command.error.message}</p>{command.unconfirmed ? <><p>The response is uncertain. Retry the same decision.</p><Button disabled={command.isPending} variant="secondary" onClick={command.retry}>Retry same decision</Button></> : command.conflict ? <Button variant="secondary" onClick={() => void refresh()}>Refresh requests</Button> : null}</div> : null}
    {command.isSuccess ? <p role="status">Your response is saved.</p> : null}
    {data?.items.length === 0 ? <p>{embedded ? "No custom item costing tasks." : "No costing requests in this view."}</p> : null}
    <ul className="custom-costing__queue">{data?.items.map(request => <li key={request.id}>
      <TaskHeading>{request.projectName}</TaskHeading><p>{request.status === "accepted" ? "Accepted for custom costing" : request.status}</p>
      <dl>
        <div><dt>Location</dt><dd>{request.projectLocation?.trim() || "Not provided"}</dd></div>
        <div><dt>Preferred language</dt><dd>{costingLanguageLabel(request.preferredLanguage)}</dd></div>
      </dl>
      {request.blockedReason ? <p>{request.blockedReason}</p> : null}{request.note ? <p>{request.note}</p> : null}
      <div className="custom-costing__actions">{request.canOpenWorkspace ? <Link className="button button--primary" to={`/designer/custom-costing/${encodeURIComponent(request.estimateId)}`}>Open costing for {request.projectName}</Link> : null}
        {request.status === "pending" && request.canDecide && canDecide ? (["accept", "decline"] as const).map(decision => <Button key={decision} variant={decision === "accept" ? "primary" : "secondary"}
          disabled={command.blocked || inbox.isFetching || inbox.isError} aria-label={`${decision === "accept" ? "Accept" : "Decline"} costing request for ${request.projectName}`}
          onClick={() => command.mutate({ kind: "assignment", requestId: request.id, input: { decision, expectedVersion: request.version, idempotencyKey: crypto.randomUUID() } })}>{decision === "accept" ? "Accept costing request" : "Decline"}</Button>) : null}</div>
    </li>)}</ul>
    {data && (offset > 0 || data.pagination.hasMore) ? <nav className="custom-costing__actions" aria-label="Costing request pages">
      <Button variant="secondary" disabled={command.blocked || inbox.isFetching || !offset} onClick={() => setOffset(Math.max(0, offset - customCostingPageSize))}>Previous requests</Button>
      <Button variant="secondary" disabled={command.blocked || inbox.isFetching || !data.pagination.hasMore} onClick={() => setOffset(offset + customCostingPageSize)}>Next requests</Button>
    </nav> : null}
    {embedded ? <Link to="/designer/custom-costing">View all costing requests</Link> : <Link to="/designer/cost-approval-history">View cost approval history</Link>}
  </section>;
}

export function DesignerCustomCostingPage() {
  const { estimateId = "" } = useParams();
  const auth = useAuth();
  const enabled = auth.user?.role === "designer" && hasFrontendPermission(auth.authorization ?? null, "estimation.custom_costing.read");
  const query = useCustomCostingWorkspace(estimateId, enabled);
  const data = !costingDenied(query.error) ? query.data : undefined;
  const actor = customCostingActor(auth);
  const itemBlockers = new Set(data?.lines.flatMap(line => line.blockers));
  const requestBlockers = data?.blockers.filter(blocker =>
    blocker !== "The Designer must approve the current cost of every included Custom item before sending." &&
    !itemBlockers.has(blocker) &&
    !(blocker === "Restore current Configuration for the selected Custom items before requesting Designer costing." &&
      itemBlockers.has("Current Main Line Configuration is unavailable."))) ?? [];
  return <div className="custom-costing-page">
    <Link to="/designer/custom-costing">Back to costing requests</Link>
    <section className="custom-costing custom-costing__workspace" aria-labelledby="custom-costing-project-title">
      <h1 id="custom-costing-project-title">{data && enabled ? data.projectName : "Custom item costing"}</h1>
      {!enabled || costingDenied(query.error) ? <p>Your current access does not allow this costing workspace.</p> : query.isPending ? <p role="status">Loading the current custom scope…</p> : query.isError ? <div role="alert"><p>Custom costing could not be refreshed. Your entered costs remain on this page.</p><Button variant="secondary" onClick={() => void query.refetch()}>Retry costing workspace</Button></div> : null}
      {data && enabled ? <>
        {requestBlockers.length ? <ul>{requestBlockers.map((blocker, i) => <li key={i}>{blocker}</li>)}</ul> : null}
        {data.lines.length ? data.lines.map(line => <CustomCostLine key={`${actor}:${estimateId}:${line.lineId}`} workspace={data} line={line}
          disabled={query.isFetching || query.isError || !hasFrontendPermission(auth.authorization ?? null, "design.custom_costing.decide")} refresh={() => query.refetch()} />)
          : <p>No Custom items require costing.</p>}
      </> : null}
    </section>
  </div>;
}

type CostFields = Record<string, string>;
function fieldsFor(line: CustomCostingLine): CostFields {
  const value = (paise: number | null | undefined) => paise == null ? "" : (paise / 100).toFixed(2);
  if (line.draft?.kind === "unit") return { unit: value(line.draft.baseCostPaise) };
  if (line.draft?.kind === "components") return Object.fromEntries(line.draft.components.flatMap(component => [[`${component.componentId}:labor`, value(component.laborCostPaise)], [`${component.componentId}:material`, value(component.materialCostPaise)]]));
  return {};
}
const revision = (line: CustomCostingLine, workspace: CustomCostingWorkspace) => JSON.stringify([workspace.assignmentVersion, line.version, line.sourceFingerprint]);

function CustomCostLine({ workspace, line, disabled, refresh }: { workspace: CustomCostingWorkspace; line: CustomCostingLine; disabled: boolean; refresh: () => Promise<unknown> }) {
  const [fields, setFields] = useState<CostFields>(() => fieldsFor(line));
  const [quantityDraft, setQuantityDraft] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [dirty, setDirty] = useState(false);
  const [seenRevision, setSeenRevision] = useState(() => revision(line, workspace));
  const [validation, setValidation] = useState("");
  const command = useCustomCostingCommand();
  const currentRevision = revision(line, workspace);
  const sourceChanged = seenRevision !== currentRevision;
  const quantityInput = quantityDraft ?? String(line.quantity);
  const hasEdits = dirty || quantityDraft !== null;
  useEffect(() => {
    if (!command.isSuccess || command.variables.kind !== "decision" || command.variables.input.decision !== "approve" || !command.data || !("lines" in command.data)) return;
    const updated = command.data.lines.find(item => item.lineId === line.lineId);
    if (updated) { setFields(fieldsFor(updated)); setSeenRevision(revision(updated, command.data)); setDirty(false); setQuantityDraft(null); }
  }, [command.data, command.isSuccess, command.variables, line.lineId]);
  useEffect(() => {
    if (!hasEdits && !command.unconfirmed && seenRevision !== currentRevision) {
      setFields(fieldsFor(line)); setSeenRevision(currentRevision);
    }
  }, [hasEdits, command.unconfirmed, seenRevision, currentRevision, line]);
  const busy = disabled || command.blocked || sourceChanged;
  const canAct = hasCostingActions(line);
  const quantityScale = line.quantityDecimalScale;
  const canEditQuantity = line.canEditQuantity === true && quantityScale !== undefined;
  const context = `${line.name}, ${line.roomName}`;
  const setField = (key: string, value: string) => { setFields(current => ({ ...current, [key]: value })); setDirty(true); setValidation(""); };
  const commandInput = () => ({ expectedAssignmentVersion: workspace.assignmentVersion, expectedSourceFingerprint: line.sourceFingerprint, expectedLineVersion: line.version, idempotencyKey: crypto.randomUUID() });
  const savePrice = () => {
    if (!canAct || !line.canSave || busy) return;
    const parse = (key: string) => {
      const result = parseSellingRate(fields[key] ?? "");
      if (result.kind !== "value" || result.paise <= 0) throw new Error("Enter a positive amount with no more than two decimal places for each required cost.");
      return result.paise;
    };
    let costs: CustomCostInputs;
    let quantity: number | undefined;
    try {
      if (canEditQuantity) {
        const raw = quantityInput.trim();
        const scale = quantityScale;
        const entered = Number(raw);
        if (!/^\d+(?:\.\d+)?$/u.test(raw) || (raw.split(".")[1]?.length ?? 0) > scale ||
          configuredQuantityUnits(entered, scale, true) === null) {
          throw new Error(scale === 0 ? "Enter a positive whole-number quantity."
            : `Enter a positive quantity with up to ${scale} decimal ${scale === 1 ? "place" : "places"}.`);
        }
        if (entered !== line.quantity) quantity = entered;
      }
      costs = line.pricingMode === "in_house" ? { kind: "components", components: line.components.map(component => ({ componentId: component.id,
        laborCostPaise: component.laborRequired ? parse(`${component.id}:labor`) : null, materialCostPaise: component.materialRequired ? parse(`${component.id}:material`) : null })) }
        : { kind: "unit", baseCostPaise: parse("unit") };
    } catch (error) {
      if (error instanceof Error) setValidation(error.message);
      return;
    }
    setValidation("");
    command.mutate({ kind: "decision", estimateId: workspace.estimateId, lineId: line.lineId,
      input: { ...commandInput(), decision: "approve", costs, ...(quantity === undefined ? {} : { quantity }), ...(note.trim() ? { note: note.trim() } : {}) } });
  };
  const requestChanges = () => {
    if (!canAct || busy || !line.canRequestChanges) return;
    if (!note.trim()) { setValidation("Enter a reason before requesting changes."); return; }
    setValidation("");
    command.mutate({ kind: "decision", estimateId: workspace.estimateId, lineId: line.lineId,
      input: { ...commandInput(), decision: "request_changes", note: note.trim() } });
  };
  return <section className="custom-costing__workspace-item" aria-label={`Costing for ${context}`}>
    <h2>{line.name}</h2>
    {line.roomName ? <p className="custom-costing__item-room">{line.roomName}</p> : null}
    {line.specification ? <p>{line.specification}</p> : null}
    {line.blockers.length ? <ul>{line.blockers.map((blocker, i) => <li key={i}>{blocker}</li>)}</ul> : null}
    {canAct && sourceChanged && hasEdits ? <div role="alert"><p>The saved scope or assignment changed. Your entered values are preserved. Review the current item before saving again.</p>
      <Button variant="secondary" disabled={disabled || command.blocked} onClick={() => { setSeenRevision(currentRevision); setValidation(""); }}>I reviewed the current scope</Button></div> : null}
    {!(workspace.canReadCosts && canAct && canEditQuantity) ? <dl><div>
      <dt>Quantity ({line.unit})</dt><dd>{line.quantity}</dd>
      {canAct && line.quantityEditBlocker ? <dd>{line.quantityEditBlocker}</dd> : null}
    </div></dl> : null}
    {workspace.canReadCosts && !canAct ? <div className="custom-costing__costs">
      {line.draft?.kind === "components" ? line.draft.components.map(component => <div key={component.componentId}>
        <h3>{line.components.find(item => item.id === component.componentId)?.name ?? "Component name not recorded"}</h3>
        <dl><div><dt>Labour base cost (₹/{line.unit}, before GST)</dt><dd>{money(component.laborCostPaise)}</dd></div><div><dt>Material base cost (₹/{line.unit}, before GST)</dt><dd>{money(component.materialCostPaise)}</dd></div></dl>
      </div>) : <dl><div><dt>Base cost (₹/{line.unit}, before GST)</dt><dd>{money(line.draft?.kind === "unit" ? line.draft.baseCostPaise : null)}</dd></div></dl>}
    </div> : workspace.canReadCosts ? <div className="custom-costing__costs">
      {canEditQuantity ? <label>Quantity ({line.unit})<input aria-label={`Quantity for ${context} (${line.unit})`}
        inputMode={line.quantityDecimalScale === 0 ? "numeric" : "decimal"} value={quantityInput}
        disabled={busy || !line.canSave} onChange={event => {
          const value = event.target.value;
          setQuantityDraft(value === String(line.quantity) ? null : value);
          setValidation("");
        }} /></label> : null}
      {line.pricingMode === "in_house" ? line.components.map(component => <fieldset key={component.id} disabled={busy || !line.canSave}><legend>{component.name}</legend>
        {component.laborRequired ? <label>Labour base cost (₹/{line.unit}, before GST)<input aria-label={`Labour base cost for ${component.name}, ${context}`} inputMode="decimal" value={fields[`${component.id}:labor`] ?? ""} onChange={event => setField(`${component.id}:labor`, event.target.value)} /></label> : null}
        {component.materialRequired ? <label>Material base cost (₹/{line.unit}, before GST)<input aria-label={`Material base cost for ${component.name}, ${context}`} inputMode="decimal" value={fields[`${component.id}:material`] ?? ""} onChange={event => setField(`${component.id}:material`, event.target.value)} /></label> : null}
      </fieldset>) : <label>Base cost (₹/{line.unit}, before GST)<input aria-label={`Base cost for ${context}`} inputMode="decimal" value={fields.unit ?? ""} disabled={busy || !line.canSave} onChange={event => setField("unit", event.target.value)} /></label>}
    </div> : null}
    {canAct ? <>
      {line.canSave ? <div className="custom-costing__actions">
        <Button disabled={busy} onClick={savePrice}>Save price for {line.name}</Button>
        <p>GST is added automatically to the estimate.</p>
      </div> : null}
      <details className="ui-expansion-panel">
        <summary className="ui-expansion-trigger">Review options</summary>
        <label>Review note<textarea aria-label={`Review note for ${context}`} value={note} maxLength={1000} disabled={busy} onChange={event => setNote(event.target.value)} /></label>
        {line.canRequestChanges ? <Button variant="secondary" disabled={busy} onClick={requestChanges}>Request changes for {line.name}</Button> : null}
      </details>
    </> : null}
    {!canAct && line.latestDecision ? <>
      {line.state === "changes_requested" ? <p>Waiting for revised scope or a new costing assignment.</p> : null}
      {line.latestDecision.note ? <p><strong>Review note:</strong> {line.latestDecision.note}</p> : null}
      <Link to="/designer/cost-approval-history">View cost approval history</Link>
    </> : null}
    {validation ? <p role="alert">{validation}</p> : null}
    {command.isError ? <div role="alert"><p>{command.error.message}</p>{command.unconfirmed ? <><p>The save response is uncertain. Retry the same action to confirm its result.</p><Button variant="secondary" disabled={command.isPending} onClick={command.retry}>Retry same costing action</Button></> : command.conflict ? <Button variant="secondary" onClick={async () => { await refresh(); command.clearFailure(); }}>Refresh current costing</Button> : null}</div> : null}
    {command.isSuccess ? <p role="status">{command.variables.kind === "decision" && command.variables.input.decision === "approve" ? "Price saved and estimate updated." : "Costing decision saved."}</p> : null}
    {line.history.length ? <details className="ui-expansion-panel custom-costing__history"><summary className="ui-expansion-trigger">Costing decision history ({line.history.length})</summary><ol>{line.history.map(decision => <li key={decision.id}>
      {decision.action === "approved" ? "Approved" : "Changes requested"} by {decision.designer.name} · <time dateTime={decision.occurredAt}>{new Date(decision.occurredAt).toLocaleString()}</time>{decision.note ? <p>{decision.note}</p> : null}
    </li>)}</ol></details> : null}
  </section>;
}
