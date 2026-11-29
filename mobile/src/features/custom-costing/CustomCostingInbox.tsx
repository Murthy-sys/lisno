import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import type { AuthenticatedSession } from "../../contracts/session";
import { ApiError } from "../../core/http/apiClient";
import { canPerformOperation } from "../../core/session/operationCapabilities";
import { useConfiguredRuntime } from "../../runtime/RuntimeProvider";
import { BrandLoader } from "../../ui/brand";
import { Button, StateView } from "../../ui/primitives";
import { createIdempotencyKey } from "../finance/money";
import { EstimateSection, EstimateText, EstimateTheme, estimateStyles as styles } from "../estimate-authoring/EstimateUI";
import { customCostingKeys, decideCustomCostingRequest, getCustomCostingInbox } from "./customCostingApi";
import { CustomCostingPanel } from "./CustomCostingPanel";
import { CustomCostCommandState, useCustomCostCommand } from "./useCustomCosting";

export function CustomCostingInbox({ session }: { readonly session: AuthenticatedSession }) {
  const context = useConfiguredRuntime();
  return <Inbox key={`${context.environment.environment.id}:${context.environment.generation}:${context.session.generation}:${session.user.id}`} session={session} />;
}
function Inbox({ session }: { session: AuthenticatedSession }) {
  const context = useConfiguredRuntime(); const [offset, setOffset] = useState(0); const [estimateId, setEstimateId] = useState<string | null>(null);
  const [draftPending, setDraftPending] = useState(false);
  const scope = { environmentId: context.environment.environment.id, userId: session.user.id };
  const allowed = canPerformOperation(session, "GET /designer/custom-costing-requests");
  const canDecide = canPerformOperation(session, "POST /designer/custom-costing-requests/:requestId/decision");
  const command = useCustomCostCommand(session, "inbox");
  const query = useQuery({ queryKey: customCostingKeys.inbox(scope, offset), queryFn: ({ signal }) => getCustomCostingInbox(context.runtime, offset, signal),
    enabled: allowed && !command.denied && context.environment.status === "ready", retry: false });
  if (!allowed || command.denied || query.error instanceof ApiError && [401, 403, 404].includes(query.error.status)) return <StateView tone="denied" title="Custom costing unavailable" message="Your account cannot open these Designer requests." />;
  if (query.isPending) return <BrandLoader label="Loading Designer costing requests" tone="dark" />;
  if (query.isError || !query.data) return <StateView tone="error" title="Costing requests could not be verified" message="Refresh before accepting or reviewing costing." actionLabel="Refresh costing requests" onAction={() => void query.refetch()} />;
  if (estimateId) return <EstimateTheme><ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
    <Button label="Back to costing requests" variant="quiet" disabled={draftPending} onPress={() => setEstimateId(null)} />
    {draftPending ? <EstimateText>Save or discard local cost edits and resolve pending requests before leaving.</EstimateText> : null}
    <CustomCostingPanel estimateId={estimateId} session={session} onDraftStateChange={setDraftPending} />
  </ScrollView></EstimateTheme>;
  const blocked = command.busy || command.blocked || query.isFetching;
  return <EstimateTheme><ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
    <EstimateSection title="Custom item costing"><EstimateText>Accept a costing request, review the custom scope and approve its base costs before Client estimation.</EstimateText><EstimateText>Costing acceptance is separate from the project's later Design assignment.</EstimateText></EstimateSection>
    {!query.data.items.length ? <EstimateText>No costing requests or accepted assignments are available.</EstimateText> : null}
    {query.data.items.map(request => <EstimateSection key={request.id} title={request.projectName}>
      <EstimateText>{request.status} · {request.scopeSummary.itemCount} custom items across {request.scopeSummary.roomCount} rooms</EstimateText>
      <EstimateText>Location: {request.projectLocation ?? "Not recorded"} · Language: {request.preferredLanguage ?? "Not recorded"}</EstimateText>
      {request.blockedReason ? <EstimateText>{request.blockedReason}</EstimateText> : null}
      {request.canDecide && canDecide ? <View style={styles.row}>{(["accept", "decline"] as const).map(decision => <Button key={decision} label={`${decision === "accept" ? "Accept" : "Decline"} costing for ${request.projectName}`} variant={decision === "accept" ? "primary" : "secondary"} disabled={blocked} onPress={() => {
        const input = { decision, expectedVersion: request.version, idempotencyKey: createIdempotencyKey() };
        void command.run(() => decideCustomCostingRequest(context.runtime, request.id, input));
      }} />)}</View> : null}
      {request.canOpenWorkspace ? <Button label={`Open costing for ${request.projectName}`} disabled={blocked} onPress={() => setEstimateId(request.estimateId)} /> : null}
    </EstimateSection>)}
    <View style={styles.row}><Button label="Previous costing page" variant="quiet" disabled={blocked || offset === 0} onPress={() => setOffset(Math.max(0, offset - 20))} /><Button label="Next costing page" variant="quiet" disabled={blocked || !query.data.pagination.hasMore} onPress={() => setOffset(offset + 20)} /></View>
    <CustomCostCommandState command={command} />
  </ScrollView></EstimateTheme>;
}
