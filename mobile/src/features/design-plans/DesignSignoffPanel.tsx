import { useState } from "react";
import type { DesignSignoffCommand, DesignSignoffView } from "../../../../shared/projects/designSignoff";
import type { AuthenticatedSession } from "../../contracts/session";
import { canPerformOperation } from "../../core/session/operationCapabilities";
import { Button, Field } from "../../ui/primitives";
import { useConfiguredRuntime } from "../../runtime/RuntimeProvider";
import { createIdempotencyKey } from "../finance/money";
import { KnowledgeCard, KnowledgeChoice, KnowledgeText } from "../knowledge/knowledgeUi";
import { DesignCommandState, useDesignCommand, useDesignDraftGuard, useDesignOwner, useDesignRefresh } from "./DesignPlanControls";
import { signOffDesign } from "./designPlanApi";

const labels = {
  awaiting_client_approval: "Awaiting Client design approval",
  awaiting_designer_signoff: "Awaiting designer signoff",
  signed_off: "Design signed off",
  stale: "Current design requires a new signoff",
  source_issue: "Design source needs reconciliation"
} as const;
const sourceKey = (view: DesignSignoffView | undefined) => view?.source
  ? `${view.source.reviewRoundId}:${view.source.sourceDigest}:${view.source.assignmentDigest}:${view.source.designLifecycleVersion}` : "unavailable";

interface SignoffPanelProps {
  readonly projectId: string; readonly estimateId: string; readonly view: DesignSignoffView | undefined;
  readonly session: AuthenticatedSession; readonly checking?: boolean;
}
export function DesignSignoffPanel(props: SignoffPanelProps) {
  const context = useConfiguredRuntime();
  return <SignoffPanel key={`${context.environment.environment.id}:${context.environment.generation}:${context.session.generation}:${props.session.user.id}:${props.projectId}:${props.estimateId}`} {...props} />;
}
function SignoffPanel({ projectId, estimateId, view, session, checking = false }: SignoffPanelProps) {
  const owner = useDesignOwner(`signoff:${projectId}:${estimateId}`, session);
  const refresh = useDesignRefresh(session);
  const [note, setNote] = useState(""); const [confirmed, setConfirmed] = useState(false);
  const [basis, setBasis] = useState(sourceKey(view)); const [saved, setSaved] = useState<DesignSignoffView | null>(null);
  const [denied, setDenied] = useState(false);
  const command = useDesignCommand(owner, refresh, () => setDenied(true));
  const current = saved?.source?.sourceDigest === view?.source?.sourceDigest ? saved ?? view : view;
  const validIdentity = current?.projectId === projectId && current.estimateId === estimateId;
  const stale = sourceKey(view) !== basis;
  const maySign = validIdentity && current.canSignOff && current.responsibleDesigner?.id === session.user.id &&
    session.user.role === "designer" && canPerformOperation(session, "POST /projects/:projectId/design-plan/signoff");
  useDesignDraftGuard(Boolean(maySign && (confirmed || note) && !saved));

  if (denied) return <KnowledgeCard title="Designer signoff"><KnowledgeText error>Design signoff is unavailable for your current access.</KnowledgeText></KnowledgeCard>;
  if (!current || !validIdentity) return <KnowledgeCard title="Designer signoff"><KnowledgeText>Signoff readiness is unavailable. Refresh before continuing to Procurement.</KnowledgeText><Button label="Refresh designer signoff" variant="quiet" onPress={() => void refresh()} /></KnowledgeCard>;

  const submit = () => {
    const source = view?.source;
    if (!maySign || !source || !confirmed || checking || stale || command.busy || command.blocked) return;
    const input: DesignSignoffCommand = {
      expectedReviewRoundId: source.reviewRoundId, expectedDesignPlanVersion: source.designPlanVersion,
      expectedDesignLifecycleVersion: source.designLifecycleVersion, expectedSourceDigest: source.sourceDigest,
      expectedAssignmentDigest: source.assignmentDigest, confirmation: true, note: note.trim() || null,
      idempotencyKey: createIdempotencyKey()
    };
    void command.run(() => signOffDesign(owner.context.runtime, projectId, estimateId, input), {
      replaySafe: true, after: result => { setSaved(result as DesignSignoffView); setConfirmed(false); setNote(""); }
    });
  };

  return <KnowledgeCard title="Designer signoff">
    <KnowledgeText>{labels[current.state]}</KnowledgeText>
    {current.clientApproval ? <KnowledgeText>Client design approval recorded {new Date(current.clientApproval.at).toLocaleString()}.</KnowledgeText> : null}
    {current.source ? <KnowledgeText>Approved design v{current.source.designPlanVersion}</KnowledgeText> : null}
    {current.responsibleDesigner ? <KnowledgeText>Responsible Designer: {current.responsibleDesigner.name}</KnowledgeText> : null}
    {current.blockers.map(blocker => <KnowledgeText key={blocker.code}>{blocker.message}</KnowledgeText>)}
    {current.signoff ? <KnowledgeText>{current.state === "signed_off" ? "Signed" : "Previous signoff"} by {current.signoff.signerName} on {new Date(current.signoff.signedAt).toLocaleString()} · Design v{current.signoff.designPlanVersion}{current.signoff.note ? ` · ${current.signoff.note}` : ""}</KnowledgeText> : null}
    {maySign ? <>
      {stale ? <><KnowledgeText>The approved source changed. Review the current design before confirming again.</KnowledgeText><Button label="Review current approved design" variant="secondary" disabled={command.busy || command.retryAvailable || checking} onPress={() => { setBasis(sourceKey(view)); setConfirmed(false); command.reset(); }} /></> : null}
      <KnowledgeChoice label="I confirm the Client-approved design is ready for Procurement" multiple selected={confirmed} disabled={checking || stale || command.busy || command.blocked} onPress={() => setConfirmed(!confirmed)} />
      <Field label="Designer signoff note (optional)" value={note} onChangeText={setNote} multiline maxLength={1000} editable={!checking && !stale && !command.busy && !command.blocked} />
      <Button label="Sign off design" loading={command.busy} disabled={!confirmed || checking || stale || command.busy || command.blocked} onPress={submit} />
    </> : null}
    <DesignCommandState command={command} onRefresh={async () => { await refresh(); if (!command.retryAvailable) { command.reset(); setConfirmed(false); setBasis(sourceKey(view)); } }} />
  </KnowledgeCard>;
}
