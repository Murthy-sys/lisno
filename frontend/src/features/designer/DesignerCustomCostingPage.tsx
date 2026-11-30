import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import type { CustomCostInputs, CustomCostingLine, CustomCostingWorkspace } from "../../../../shared/estimation/estimateCustomCosting";
import { costingLanguageLabel, customCostingStateLabels } from "../leads/CustomCostingPanel";
import { costingDenied, customCostingActor, customCostingKeys, customCostingPageSize, getCustomCostingInbox, useCustomCostingCommand, useCustomCostingWorkspace } from "../leads/customCostingApi";
import { parseSellingRate } from "../leads/configuredEstimate";
import "../leads/customCosting.css";

const money = (paise: number | null) => paise === null ? "Not available" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
// Older API responses can report an approved state alongside outdated action flags.
const hasCostingActions = (line: CustomCostingLine) => line.state !== "approved" && line.state !== "changes_requested" &&
  (line.canSave || line.canApprove || line.canRequestChanges);

export function DesignerCustomCostingInbox() {
  const auth = useAuth();
  const actor = customCostingActor(auth);
  const enabled = auth.user?.role === "designer" && hasFrontendPermission(auth.authorization ?? null, "design.custom_costing.read");
  const inbox = useQuery({ queryKey: customCostingKeys.inbox(actor, 0, ""), queryFn: () => getCustomCostingInbox(0), enabled, retry: false, refetchInterval: 60_000 });
  if (!enabled || costingDenied(inbox.error)) return null;
  return <Link className="designer-assignment-reminder" to="/designer/custom-costing">Custom item costing{inbox.data ? ` (${inbox.data.pagination.total})` : inbox.isError ? " · Retry" : ""}</Link>;
}

export function DesignerCustomCostingQueue() {
  const auth = useAuth();
  const actor = customCostingActor(auth);
  if (auth.user?.role !== "designer" || !hasFrontendPermission(auth.authorization ?? null, "design.custom_costing.read")) return <p>Your current access does not allow Designer costing requests.</p>;
  return <CostingQueue key={actor} actor={actor} />;
}

/** The same actionable request queue is shown on the Designer home screen. */
export function DesignerCustomCostingTasks() {
  const auth = useAuth();
  if (auth.user?.role !== "designer" || !hasFrontendPermission(auth.authorization ?? null, "design.custom_costing.read")) return null;
  const actor = customCostingActor(auth);
  return <CostingQueue key={actor} actor={actor} embedded />;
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
  const Heading = embedded ? "h2" : "h1";
  const TaskHeading = embedded ? "h3" : "h2";
  return <section className={embedded ? "custom-costing" : "custom-costing custom-costing-page"} aria-labelledby="custom-costing-tasks-title">
    <Heading id="custom-costing-tasks-title">Custom item costing</Heading><p>{embedded ? "Accept a request, then enter and approve the Custom item costs." : "Review pending requests and finish the Custom item costs you have accepted."}</p>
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
      <dl><div><dt>Location</dt><dd>{request.projectLocation || "Not provided"}</dd></div><div><dt>Project language</dt><dd>{costingLanguageLabel(request.preferredLanguage)}</dd></div>
        <div><dt>Custom scope</dt><dd>{request.scopeSummary.itemCount} items · {request.scopeSummary.roomCount} rooms</dd></div></dl>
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
  return <div className="custom-costing-page">
    <Link to="/designer/custom-costing">Back to costing requests</Link>
    <section className="custom-costing"><h1>Custom item costing</h1>
      {!enabled || costingDenied(query.error) ? <p>Your current access does not allow this costing workspace.</p> : query.isPending ? <p role="status">Loading the current custom scope…</p> : query.isError ? <div role="alert"><p>Custom costing could not be refreshed. Your entered costs remain on this page.</p><Button variant="secondary" onClick={() => void query.refetch()}>Retry costing workspace</Button></div> : null}
      {data && enabled ? <><h2>{data.projectName}</h2><p>{data.approvedCount} of {data.requiredCount} Custom item costs approved.</p>
        <p>{data.lines.some(hasCostingActions) ? "Enter base costs per stated unit before GST. Existing margins and tax rules determine Client selling amounts."
          : data.requiredCount > 0 && data.approvedCount === data.requiredCount ? "All Custom item costs are approved. These items are read-only."
          : "Review the recorded costs and decisions below."}</p>
        {data.blockers.length ? <ul>{data.blockers.map((blocker, i) => <li key={i}>{blocker}</li>)}</ul> : null}
        {!data.lines.length ? <p>No Custom items require costing.</p> : null}</> : null}
    </section>
    {data && enabled ? data.lines.map(line => <CustomCostLine key={`${actor}:${estimateId}:${line.lineId}`} workspace={data} line={line}
      disabled={query.isFetching || query.isError || !hasFrontendPermission(auth.authorization ?? null, "design.custom_costing.decide")} refresh={() => query.refetch()} />) : null}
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
  const [note, setNote] = useState("");
  const [dirty, setDirty] = useState(false);
  const [seenRevision, setSeenRevision] = useState(() => revision(line, workspace));
  const [validation, setValidation] = useState("");
  const command = useCustomCostingCommand();
  const currentRevision = revision(line, workspace);
  const sourceChanged = seenRevision !== currentRevision;
  useEffect(() => {
    if (!command.isSuccess || command.variables.kind !== "save" || !command.data || !("lines" in command.data)) return;
    const updated = command.data.lines.find(item => item.lineId === line.lineId);
    if (updated) { setFields(fieldsFor(updated)); setSeenRevision(revision(updated, command.data)); setDirty(false); }
  }, [command.data, command.isSuccess, command.variables, line.lineId]);
  useEffect(() => {
    if (!dirty && !command.unconfirmed && seenRevision !== currentRevision) {
      setFields(fieldsFor(line)); setSeenRevision(currentRevision);
    }
  }, [dirty, command.unconfirmed, seenRevision, currentRevision, line]);
  const busy = disabled || command.blocked || sourceChanged;
  const canAct = hasCostingActions(line);
  const context = `${line.name}, ${line.roomName}`;
  const setCost = (key: string, value: string) => { setFields(current => ({ ...current, [key]: value })); setDirty(true); setValidation(""); };
  const commandInput = () => ({ expectedAssignmentVersion: workspace.assignmentVersion, expectedSourceFingerprint: line.sourceFingerprint, expectedLineVersion: line.version, idempotencyKey: crypto.randomUUID() });
  const save = async () => {
    if (!canAct || !line.canSave || busy) return;
    const parse = (key: string) => { const result = parseSellingRate(fields[key] ?? ""); if (result.kind === "invalid") throw new Error("Enter a valid amount with no more than two decimal places."); return result.paise; };
    try {
      const costs: CustomCostInputs = line.pricingMode === "in_house" ? { kind: "components", components: line.components.map(component => ({ componentId: component.id,
        laborCostPaise: component.laborRequired ? parse(`${component.id}:labor`) : null, materialCostPaise: component.materialRequired ? parse(`${component.id}:material`) : null })) }
        : { kind: "unit", baseCostPaise: parse("unit") };
      const result = await command.mutateAsync({ kind: "save", estimateId: workspace.estimateId, lineId: line.lineId, input: { ...commandInput(), costs } });
      if ("lines" in result) { const updated = result.lines.find(item => item.lineId === line.lineId); if (updated) { setFields(fieldsFor(updated)); setSeenRevision(revision(updated, result)); setDirty(false); } }
    } catch (error) { if (!(error instanceof Error)) return; if (error.message.startsWith("Enter a valid")) setValidation(error.message); }
  };
  const decide = (decision: "approve" | "request_changes") => {
    if (!canAct || busy || (decision === "approve" ? !line.canApprove || dirty : !line.canRequestChanges)) return;
    if (decision === "request_changes" && !note.trim()) { setValidation("Enter a reason before requesting changes."); return; }
    setValidation("");
    command.mutate({ kind: "decision", estimateId: workspace.estimateId, lineId: line.lineId, input: { ...commandInput(), decision, ...(note.trim() ? { note: note.trim() } : {}) } });
  };
  return <section className="custom-costing" aria-label={`Costing for ${context}`}>
    <h2>{line.name}</h2><p>{line.roomName} · {customCostingStateLabels[line.state]}</p>
    {line.specification ? <p>{line.specification}</p> : null}
    <dl><div><dt>Quantity</dt><dd>{line.quantity} {line.unit}</dd></div><div><dt>Pricing</dt><dd>{line.pricingMode?.replaceAll("_", " ") ?? "Not available"} · {line.modeTier ?? "Not available"}</dd></div>
      {line.pricingMode !== "in_house" ? <div><dt>{line.pricingMode === "pmc" ? "Vendor unit rate before GST" : "Client unit selling rate before GST"}</dt><dd>{money(line.unitRatePaise)}</dd></div> : null}<div><dt>{line.pricingMode === "pmc" ? "Vendor payable before GST" : "Client line amount before GST"}</dt><dd>{money(line.amountPaise)}</dd></div></dl>
    {line.blockers.length ? <ul>{line.blockers.map((blocker, i) => <li key={i}>{blocker}</li>)}</ul> : null}
    {canAct && sourceChanged && dirty ? <div role="alert"><p>The saved scope or assignment changed. Your entered costs are preserved. Review the current item before saving again.</p>
      <Button variant="secondary" disabled={disabled || command.blocked} onClick={() => { setSeenRevision(currentRevision); setValidation(""); }}>I reviewed the current scope</Button></div> : null}
    {workspace.canReadCosts && !canAct ? <div className="custom-costing__costs">
      {line.draft?.kind === "components" ? line.draft.components.map(component => <div key={component.componentId}>
        <h3>{line.components.find(item => item.id === component.componentId)?.name ?? "Component name not recorded"}</h3>
        <dl><div><dt>Labour base cost (₹/{line.unit}, before GST)</dt><dd>{money(component.laborCostPaise)}</dd></div><div><dt>Material base cost (₹/{line.unit}, before GST)</dt><dd>{money(component.materialCostPaise)}</dd></div></dl>
      </div>) : <dl><div><dt>Base cost (₹/{line.unit}, before GST)</dt><dd>{money(line.draft?.kind === "unit" ? line.draft.baseCostPaise : null)}</dd></div></dl>}
    </div> : workspace.canReadCosts ? <div className="custom-costing__costs">
      {line.pricingMode === "in_house" ? line.components.map(component => <fieldset key={component.id} disabled={busy || !line.canSave}><legend>{component.name}</legend>
        {component.laborRequired ? <label>Labour base cost (₹/{line.unit}, before GST)<input aria-label={`Labour base cost for ${component.name}, ${context}`} inputMode="decimal" value={fields[`${component.id}:labor`] ?? ""} onChange={event => setCost(`${component.id}:labor`, event.target.value)} /></label> : null}
        {component.materialRequired ? <label>Material base cost (₹/{line.unit}, before GST)<input aria-label={`Material base cost for ${component.name}, ${context}`} inputMode="decimal" value={fields[`${component.id}:material`] ?? ""} onChange={event => setCost(`${component.id}:material`, event.target.value)} /></label> : null}
      </fieldset>) : <label>Base cost (₹/{line.unit}, before GST)<input aria-label={`Base cost for ${context}`} inputMode="decimal" value={fields.unit ?? ""} disabled={busy || !line.canSave} onChange={event => setCost("unit", event.target.value)} /></label>}
    </div> : null}
    {canAct ? <>
      <label>Review note<textarea aria-label={`Review note for ${context}`} value={note} maxLength={1000} disabled={busy} onChange={event => setNote(event.target.value)} /></label>
      <div className="custom-costing__actions">
        {line.canSave ? <Button variant="secondary" disabled={busy} onClick={() => void save()}>Save costing for {line.name}</Button> : null}
        {line.canApprove ? <Button disabled={busy || dirty} onClick={() => decide("approve")}>Approve custom cost for {line.name}</Button> : null}
        {line.canRequestChanges ? <Button variant="secondary" disabled={busy} onClick={() => decide("request_changes")}>Request changes for {line.name}</Button> : null}
      </div>{dirty ? <p>Save the costing draft before approving.</p> : null}
    </> : null}
    {!canAct && line.latestDecision ? <>
      {line.state === "changes_requested" ? <p>Waiting for revised scope or a new costing assignment.</p> : null}
      {line.latestDecision.note ? <p><strong>Review note:</strong> {line.latestDecision.note}</p> : null}
      <Link to="/designer/cost-approval-history">View cost approval history</Link>
    </> : null}
    {validation ? <p role="alert">{validation}</p> : null}
    {command.isError ? <div role="alert"><p>{command.error.message}</p>{command.unconfirmed ? <><p>The save response is uncertain. Retry the same action to confirm its result.</p><Button variant="secondary" disabled={command.isPending} onClick={command.retry}>Retry same costing action</Button></> : command.conflict ? <Button variant="secondary" onClick={async () => { await refresh(); command.clearFailure(); }}>Refresh current costing</Button> : null}</div> : null}
    {command.isSuccess ? <p role="status">{command.variables.kind === "save" ? "Cost draft saved. Approval is a separate action." : "Costing decision saved."}</p> : null}
    {line.history.length ? <details className="ui-expansion-panel custom-costing__history"><summary className="ui-expansion-trigger">Costing decision history ({line.history.length})</summary><ol>{line.history.map(decision => <li key={decision.id}>
      {decision.action === "approved" ? "Approved" : "Changes requested"} by {decision.designer.name} · <time dateTime={decision.occurredAt}>{new Date(decision.occurredAt).toLocaleString()}</time>{decision.note ? <p>{decision.note}</p> : null}
    </li>)}</ol></details> : null}
  </section>;
}
