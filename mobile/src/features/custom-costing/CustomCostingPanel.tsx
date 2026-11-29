import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import type { CustomCostingLine, CustomCostingWorkspace, CustomCostInputs } from "../../../../shared/estimation/estimateCustomCosting";
import type { AuthenticatedSession } from "../../contracts/session";
import { ApiError } from "../../core/http/apiClient";
import { canPerformOperation } from "../../core/session/operationCapabilities";
import { useConfiguredRuntime } from "../../runtime/RuntimeProvider";
import { useScaffoldNavigationGuard } from "../../navigation/AdaptiveAppScaffold";
import { Button, Field } from "../../ui/primitives";
import { createIdempotencyKey } from "../finance/money";
import { EstimateSection, EstimateText, estimateStyles as styles } from "../estimate-authoring/EstimateUI";
import { estimatePaise } from "../estimate-authoring/staffEstimateModel";
import { cancelCustomCostingRequest, customCostingKeys, decideCustomCost, getCustomCostingSuggestions, requestCustomCosting, saveCustomCostDraft } from "./customCostingApi";
import { customCostRupees, customCostStateLabel, parseCustomCostRupees } from "./customCostingModel";
import { CustomCostCommandState, useCustomCostCommand, useCustomCosting } from "./useCustomCosting";

export function CustomCostingPanel({ estimateId, session, disabled = false, onChanged, onDraftStateChange }: {
  readonly estimateId: string; readonly session: AuthenticatedSession; readonly disabled?: boolean; readonly onChanged?: () => Promise<unknown> | void; readonly onDraftStateChange?: (blocked: boolean) => void;
}) {
  const context = useConfiguredRuntime();
  return <CostingPanel key={`${context.environment.environment.id}:${context.environment.generation}:${context.session.generation}:${session.user.id}:${estimateId}`} estimateId={estimateId} session={session} disabled={disabled} onChanged={onChanged} onDraftStateChange={onDraftStateChange} />;
}
function CostingPanel({ estimateId, session, disabled, onChanged, onDraftStateChange }: { estimateId: string; session: AuthenticatedSession; disabled: boolean; onChanged: (() => Promise<unknown> | void) | undefined; onDraftStateChange: ((blocked: boolean) => void) | undefined }) {
  const context = useConfiguredRuntime(); const query = useCustomCosting(estimateId, session);
  const command = useCustomCostCommand(session, estimateId, onChanged);
  const [dirtyLines, setDirtyLines] = useState<Record<string, boolean>>({});
  const draftChanged = useCallback((id: string, dirty: boolean) => setDirtyLines(current => current[id] === dirty ? current : { ...current, [id]: dirty }), []);
  const draftPending = !command.denied && (Object.values(dirtyLines).some(Boolean) || command.busy || command.blocked);
  const navigationGuard = useScaffoldNavigationGuard();
  useEffect(() => { onDraftStateChange?.(draftPending); navigationGuard?.setBlocked(draftPending); return () => { onDraftStateChange?.(false); navigationGuard?.setBlocked(false); }; }, [draftPending, onDraftStateChange, navigationGuard]);
  const [showDesigners, setShowDesigners] = useState(false); const [search, setSearch] = useState(""); const [offset, setOffset] = useState(0);
  const scope = { environmentId: context.environment.environment.id, userId: session.user.id };
  const op = (operation: Parameters<typeof canPerformOperation>[1]) => canPerformOperation(session, operation);
  const canRequest = op("POST /estimates/:estimateId/custom-costing/requests") && query.data?.canRequestDesigner === true;
  const suggestions = useQuery({ queryKey: customCostingKeys.suggestions(scope, estimateId, search, offset), queryFn: ({ signal }) => getCustomCostingSuggestions(context.runtime, estimateId, search, offset, signal),
    enabled: showDesigners && canRequest && op("GET /estimates/:estimateId/custom-costing/designer-suggestions") && !command.denied, retry: false });
  if (!op("GET /estimates/:estimateId/custom-costing") || command.denied || query.error instanceof ApiError && [401, 403, 404].includes(query.error.status)) return <EstimateSection title="Custom item costing"><EstimateText>Custom costing is unavailable for your current access.</EstimateText></EstimateSection>;
  if (query.isPending) return <EstimateSection title="Custom item costing"><EstimateText>Loading current costing…</EstimateText></EstimateSection>;
  if (query.isError || !query.data) return <EstimateSection title="Custom item costing"><EstimateText error>Costing could not be verified. Sending remains blocked until its current status is available.</EstimateText><Button label="Refresh custom costing" onPress={() => void query.refetch()} /></EstimateSection>;
  const workspace = query.data; const blocked = disabled || command.busy || command.blocked || query.isFetching;
  return <EstimateSection title="Custom item costing">
    <EstimateText>{workspace.approvedCount} of {workspace.requiredCount} custom items approved.</EstimateText>
    <EstimateText>{workspace.readyToSend ? "Custom costing is approved. Existing estimate approvals still apply." : "Complete Designer costing before sending the estimate."}</EstimateText>
    {workspace.assignment ? <EstimateText>Costing Designer: {workspace.assignment.designer.name}</EstimateText> : <EstimateText>No costing Designer has accepted yet.</EstimateText>}
    {workspace.blockers.map((reason, index) => <EstimateText key={index} error>{reason}</EstimateText>)}
    {disabled ? <EstimateText>Save the estimate scope and resolve pending changes before requesting costing.</EstimateText> : null}
    {canRequest ? <Button label={showDesigners ? "Close Designer selection" : "Request Designer costing"} variant="secondary" disabled={blocked} onPress={() => setShowDesigners(!showDesigners)} /> : null}
    {showDesigners && canRequest ? <View style={styles.stack}>
      <Field label="Search costing Designers" value={search} editable={!blocked} onChangeText={value => { setSearch(value); setOffset(0); }} />
      {suggestions.isPending ? <EstimateText>Loading available Designers…</EstimateText> : suggestions.isError ? <><EstimateText error>Available Designers could not be loaded.</EstimateText><Button label="Retry costing Designers" onPress={() => void suggestions.refetch()} /></> : <>
        {suggestions.data?.blockedReason ? <EstimateText>{suggestions.data.blockedReason}</EstimateText> : null}
        {!suggestions.data?.items.length ? <EstimateText>No Designers match this search.</EstimateText> : null}
        {suggestions.data?.items.map(designer => <View key={designer.id} style={styles.stack}>
          <EstimateText>{designer.name} · {designer.activeProjectCount} active projects</EstimateText>
          <EstimateText>Location: {designer.location ?? "Not recorded"} · {designer.locationMatch === "same_location" ? "Same location" : designer.locationMatch === "city_text" ? "Same city" : designer.locationMatch === "unknown" ? "Location match unavailable" : "Different location"}</EstimateText>
          <EstimateText>Preferred language: {designer.preferredLanguage ?? "Not recorded"}. Known languages: {designer.languagesKnown.join(", ") || "Not recorded"}.</EstimateText>
          <EstimateText>{designer.languageMatch === "preferred" ? "Preferred language matches" : designer.languageMatch === "known" ? "Known language matches" : designer.languageMatch === "unknown" ? "Language match unavailable" : "Language does not match"}</EstimateText>
          {designer.blockedReason ? <EstimateText>{designer.blockedReason}</EstimateText> : null}
          <Button label={`Request costing from ${designer.name}`} disabled={blocked || suggestions.isFetching || suggestions.data?.canRequest !== true || !designer.eligible} onPress={() => {
            const data = suggestions.data; if (!data || !data.canRequest || !designer.eligible) return;
            const input = { designerId: designer.id, expectedSourceRevision: data.sourceRevision, expectedAssignmentVersion: data.assignmentVersion, idempotencyKey: createIdempotencyKey() };
            void command.run(() => requestCustomCosting(context.runtime, estimateId, input));
          }} />
        </View>)}
        {suggestions.data ? <View style={styles.row}><Button label="Previous Designer page" variant="quiet" disabled={blocked || suggestions.isFetching || offset === 0} onPress={() => setOffset(Math.max(0, offset - 20))} /><Button label="Next Designer page" variant="quiet" disabled={blocked || suggestions.isFetching || !suggestions.data.pagination.hasMore} onPress={() => setOffset(offset + 20)} /></View> : null}
      </>}
    </View> : null}
    {workspace.requests.map(request => <View key={request.id} style={styles.stack}>
      <EstimateText>{request.designer.name}: {request.status}{request.closureReason ? ` · ${request.closureReason.replaceAll("_", " ")}` : ""}</EstimateText>
      {request.note ? <EstimateText>{request.note}</EstimateText> : null}
      {request.canCancel && op("POST /estimates/:estimateId/custom-costing/requests/:requestId/cancel") ? <Button label={`Cancel costing request to ${request.designer.name}`} disabled={blocked} variant="quiet" onPress={() => {
        const input = { expectedVersion: request.version, idempotencyKey: createIdempotencyKey() };
        void command.run(() => cancelCustomCostingRequest(context.runtime, estimateId, request.id, input));
      }} /> : null}
    </View>)}
    {workspace.lines.map(line => <CostingLine key={line.lineId} line={line} workspace={workspace} session={session} command={command} blocked={blocked} onDirtyChange={draftChanged} />)}
    <CustomCostCommandState command={command} />
  </EstimateSection>;
}

function fieldsFor(line: CustomCostingLine): Record<string, string> {
  if (line.pricingMode !== "in_house") return { unit: customCostRupees(line.draft?.kind === "unit" ? line.draft.baseCostPaise : null) };
  return Object.fromEntries(line.components.flatMap(component => {
    const saved = line.draft?.kind === "components" ? line.draft.components.find(item => item.componentId === component.id) : undefined;
    return [[`${component.id}:labor`, customCostRupees(saved?.laborCostPaise)], [`${component.id}:material`, customCostRupees(saved?.materialCostPaise)]];
  }));
}
function CostingLine({ line, workspace, session, command, blocked, onDirtyChange }: { line: CustomCostingLine; workspace: CustomCostingWorkspace; session: AuthenticatedSession; command: ReturnType<typeof useCustomCostCommand>; blocked: boolean; onDirtyChange: (id: string, dirty: boolean) => void }) {
  const context = useConfiguredRuntime();
  const [fields, setFields] = useState(() => fieldsFor(line)); const [dirty, setDirty] = useState(false); const [reason, setReason] = useState("");
  const [source, setSource] = useState({ fingerprint: line.sourceFingerprint, version: line.version });
  const readOnly = line.state === "approved" || line.state === "changes_requested" || (!line.canSave && !line.canApprove && !line.canRequestChanges);
  useEffect(() => { onDirtyChange(line.lineId, dirty && !readOnly); return () => onDirtyChange(line.lineId, false); }, [line.lineId, dirty, readOnly, onDirtyChange]);
  useEffect(() => { if (readOnly) { setDirty(false); setReason(""); } }, [readOnly]);
  useEffect(() => { if (!dirty) { setFields(fieldsFor(line)); setSource({ fingerprint: line.sourceFingerprint, version: line.version }); } }, [line, dirty]);
  const changed = source.fingerprint !== line.sourceFingerprint || source.version !== line.version;
  const editable = !readOnly && workspace.canReadCosts && line.canSave && canPerformOperation(session, "PUT /estimates/:estimateId/custom-costing/lines/:lineId");
  const canDecide = !readOnly && canPerformOperation(session, "POST /estimates/:estimateId/custom-costing/lines/:lineId/decision");
  const token = () => ({ expectedAssignmentVersion: workspace.assignmentVersion, expectedSourceFingerprint: line.sourceFingerprint, expectedLineVersion: line.version, idempotencyKey: createIdempotencyKey() });
  const set = (name: string, value: string) => { setFields(current => ({ ...current, [name]: value })); setDirty(true); };
  const submit = () => {
    if (blocked || changed || !editable) return;
    try {
      const costs: CustomCostInputs = line.pricingMode === "in_house" ? { kind: "components", components: line.components.map(component => ({ componentId: component.id,
        laborCostPaise: parseCustomCostRupees(fields[`${component.id}:labor`] ?? ""), materialCostPaise: parseCustomCostRupees(fields[`${component.id}:material`] ?? "") })) } : { kind: "unit", baseCostPaise: parseCustomCostRupees(fields.unit ?? "") };
      const input = { ...token(), costs };
      void command.run(() => saveCustomCostDraft(context.runtime, workspace.estimateId, line.lineId, input), () => setDirty(false));
    } catch (cause) { command.validation(cause instanceof Error ? cause.message : "Check the entered costs."); }
  };
  function decide(decision: "approve" | "request_changes") {
    if (blocked || changed || !canDecide || decision === "approve" && (dirty || !line.canApprove) || decision === "request_changes" && !line.canRequestChanges) return;
    if (decision === "request_changes" && !reason.trim()) { command.validation("Explain the changes needed before continuing."); return; }
    const input = { ...token(), decision, ...(reason.trim() ? { note: reason.trim() } : {}) };
    void command.run(() => decideCustomCost(context.runtime, workspace.estimateId, line.lineId, input), () => { setReason(""); setDirty(false); });
  }
  return <EstimateSection title={`${line.roomName} · ${line.name}`}>
    <EstimateText>{customCostStateLabel[line.state]} · {line.quantity} {line.unit} · {line.pricingMode?.replaceAll("_", " ") ?? "Mode unavailable"}{line.modeTier ? ` · ${line.modeTier}` : ""}</EstimateText>
    {line.specification ? <EstimateText>{line.specification}</EstimateText> : null}
    {line.blockers.map((reason, index) => <EstimateText key={index} error>{reason}</EstimateText>)}
    {workspace.canReadCosts && readOnly && line.draft ? line.draft.kind === "components" ? line.draft.components.map(component => <View key={component.componentId} style={styles.stack}>
      <EstimateText>{line.components.find(item => item.id === component.componentId)?.name ?? "Component"}</EstimateText>
      <EstimateText>Labour base cost per {line.unit}, before GST: {estimatePaise(component.laborCostPaise)}</EstimateText>
      <EstimateText>Material base cost per {line.unit}, before GST: {estimatePaise(component.materialCostPaise)}</EstimateText>
    </View>) : <EstimateText>Base cost per {line.unit}, before GST: {estimatePaise(line.draft.baseCostPaise)}</EstimateText> : null}
    {workspace.canReadCosts && !readOnly && (editable || line.draft) ? <>
      <EstimateText>Base cost per {line.unit}, before GST. Existing margin and tax rules apply.</EstimateText>
      {line.pricingMode === "in_house" ? line.components.map(component => <View key={component.id} style={styles.stack}>
        <EstimateText>{component.name}</EstimateText>
        {component.laborRequired ? <Field label={`${line.roomName} ${line.name} ${component.name} labour base cost (₹/${line.unit})`} value={fields[`${component.id}:labor`] ?? ""} keyboardType="decimal-pad" editable={editable && !blocked && !changed} onChangeText={value => set(`${component.id}:labor`, value)} /> : null}
        {component.materialRequired ? <Field label={`${line.roomName} ${line.name} ${component.name} material base cost (₹/${line.unit})`} value={fields[`${component.id}:material`] ?? ""} keyboardType="decimal-pad" editable={editable && !blocked && !changed} onChangeText={value => set(`${component.id}:material`, value)} /> : null}
      </View>) : <Field label={`${line.roomName} ${line.name} base cost (₹/${line.unit})`} value={fields.unit ?? ""} keyboardType="decimal-pad" editable={editable && !blocked && !changed} onChangeText={value => set("unit", value)} />}
      {changed && dirty ? <><EstimateText error>The saved costing changed. Your entered costs are preserved for comparison.</EstimateText><Button label={`Load latest cost for ${line.name}`} disabled={blocked} onPress={() => { setDirty(false); setFields(fieldsFor(line)); setSource({ fingerprint: line.sourceFingerprint, version: line.version }); }} /></> : null}
      {editable ? <Button label={`Save costing for ${line.name}`} disabled={blocked || changed} onPress={submit} /> : null}
      {dirty ? <Button label={`Discard local cost edits for ${line.name}`} variant="quiet" disabled={blocked} onPress={() => { setFields(fieldsFor(line)); setDirty(false); }} /> : null}
    </> : null}
    <EstimateText>Selling amount before GST: {estimatePaise(line.amountPaise)}</EstimateText>
    {canDecide && (line.canApprove || line.canRequestChanges) ? <>
      <Field label={`${line.roomName} ${line.name} costing review notes`} value={reason} onChangeText={setReason} editable={!blocked && !changed} multiline maxLength={1000} />
      {dirty ? <EstimateText>Save your cost changes before approving.</EstimateText> : null}
      {line.canApprove ? <Button label={`Approve custom cost for ${line.name}`} disabled={blocked || changed || dirty} onPress={() => decide("approve")} /> : null}
      {line.canRequestChanges ? <Button label={`Request changes for ${line.name}`} disabled={blocked || changed} variant="secondary" onPress={() => decide("request_changes")} /> : null}
    </> : null}
    {line.history.map(decision => <View key={decision.id}><EstimateText>{decision.action === "approved" ? "Approved" : "Changes requested"} by {decision.designer.name} · {new Date(decision.occurredAt).toLocaleString("en-IN")}</EstimateText>{decision.note ? <EstimateText>{decision.note}</EstimateText> : null}</View>)}
  </EstimateSection>;
}
