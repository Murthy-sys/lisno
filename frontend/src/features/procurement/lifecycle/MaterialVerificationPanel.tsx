import { useId, useState } from "react";
import type { MaterialVerificationItem, MaterialVerificationPage, MaterialVerificationStage } from "../../../../../shared/procurement/materialVerification";
import { ROLE_LABELS } from "../../../api/authorization-contract";
import { Button } from "../../../components/ui/Button";
import { Dialog } from "../../../components/ui/Dialog";
import { Field, Input, Select, Textarea } from "../../../components/ui/Field";
import { materialVerificationApi } from "./lifecycleApi";
import {
  EvidenceField, isoInputDate, lifecycleDate, MutationNotice, Pager, ReadEvidence, ReadState, TargetRecord,
  useLifecycleQuery, useLifecycleWrite, useLifecycleDraft, type LifecyclePanelProps
} from "./LifecycleShared";
import "./lifecycle.css";

const stageLabels = {
  before_delivery: "Before-delivery verification",
  after_delivery: "After-delivery verification"
} satisfies Record<MaterialVerificationStage, string>;
const statusLabels = {
  owners_required: "Responsible roles required",
  awaiting_delivery: "Awaiting delivery receipt",
  pending: "Pending",
  passed: "Passed",
  failed: "Failed",
  historical: "Previous order revision"
} satisfies Record<MaterialVerificationItem["status"], string>;

export function MaterialVerificationPanel({ stage, mayRecord, ...props }: LifecyclePanelProps & {
  stage?: MaterialVerificationStage;
  mayRecord: boolean;
}) {
  const titleId = useId();
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState<{ item: MaterialVerificationItem; sourceDigest: string } | null>(null);
  const api = materialVerificationApi(props.projectId, props.scopeId);
  const query = useLifecycleQuery(props, "material-verifications", () => api.list(stage, offset), { stage, offset });
  if (query.data?.total === 0 && !query.isError && offset === 0) return null;
  return <section className="lc-check-section" aria-labelledby={titleId}>
    <h3 id={titleId}>{stage ? stageLabels[stage] : "Material delivery verification"}</h3>
    <ReadState query={query}>{(page, stale) => <>
      {page.items.map(item => <TargetRecord key={item.id} id={item.id}>
        <div className="lc-row-head"><div>
          <h4>{item.description}</h4>
          <p>{[item.brandName, item.roomName, item.orderNumber].filter(Boolean).join(" · ")}</p>
          {!stage ? <p>{stageLabels[item.stage]}</p> : null}
        </div><span className="lc-status">{statusLabels[item.status]}{item.late ? " · Late" : ""}</span></div>
        {item.eligibleRoles.length ? <p>Responsible roles: {item.eligibleRoles.map(role => ROLE_LABELS[role]).join(", ")}</p> : null}
        {item.deliveryRecordedAt ? <p>Delivery receipt recorded {lifecycleDate(item.deliveryRecordedAt)}.</p> : null}
        {item.results.length ? <details className="ui-expansion-panel">
          <summary className="ui-expansion-trigger">Verification history ({item.results.length})</summary>
          <ol className="lc-history">{item.results.map(result => <li key={result.id}>
            <strong>{result.result === "pass" ? "Passed" : "Failed"} · {result.actorName} ({ROLE_LABELS[result.actorRole]})</strong>
            <span>Performed {lifecycleDate(result.performedAt)} · Recorded {lifecycleDate(result.recordedAt)}</span>
            <p>{result.remarks}</p>{result.findingId ? <p>Corrective finding recorded in the project workspace.</p> : null}{result.correctionReason ? <p>Correction: {result.correctionReason}</p> : null}
            <ReadEvidence {...props} entityId={item.id} purpose="material_verification" ids={result.evidenceIds} />
          </li>)}</ol>
        </details> : null}
        {mayRecord && item.canRecord ? <Button type="button" variant="secondary" disabled={stale || props.disabled}
          onClick={() => setEditing({ item, sourceDigest: page.sourceDigest })}>{item.version ? "Append verification correction" : "Record verification"}</Button> : null}
      </TargetRecord>)}
      <Pager offset={offset} limit={page.limit} total={page.total} onChange={setOffset} label="Material verification pages" />
      {editing ? <VerificationForm key={editing.item.id} {...props} {...editing} disabled={props.disabled || stale} findingOwners={page.findingOwners}
        onClose={() => setEditing(null)} /> : null}
    </>}</ReadState>
  </section>;
}

function VerificationForm({ item, sourceDigest, findingOwners, onClose, ...props }: LifecyclePanelProps & {
  item: MaterialVerificationItem;
  sourceDigest: string;
  findingOwners: MaterialVerificationPage["findingOwners"];
  onClose: () => void;
}) {
  const id = useId();
  const [performedAt, setPerformedAt] = useState("");
  const [result, setResult] = useState<"" | "pass" | "fail">("");
  const [remarks, setRemarks] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [evidenceIds, setEvidenceIds] = useState<string[]>([]);
  const [addFinding, setAddFinding] = useState(false);
  const [ownerId, setOwnerId] = useState("");
  const [dueAt, setDueAt] = useState("");
  const api = materialVerificationApi(props.projectId, props.scopeId);
  const command = useLifecycleWrite(values => api.record(item.id, values), onClose);
  useLifecycleDraft({ performedAt, result, remarks, correctionReason, evidenceIds, addFinding, ownerId, dueAt }, command.isSuccess);
  return <Dialog title={item.version ? "Append verification correction" : "Record verification"} eyebrow={stageLabels[item.stage]}
    description={item.description} onClose={onClose} busy={command.isPending}>
    <form className="lc-form" onSubmit={event => {
      event.preventDefault();
      if (!performedAt || !result || props.disabled || command.isPending) return;
      command.mutate({ expectedVersion: item.version, sourceDigest, performedAt: isoInputDate(performedAt), result, remarks, evidenceIds,
        ...(item.version ? { correctionReason } : {}),
        ...(result === "fail" && addFinding ? { finding: { ownerId, dueAt: isoInputDate(dueAt) } } : {}) });
    }}>
      <fieldset disabled={props.disabled || command.isPending}>
        <Field id={`${id}-when`} label="Actual verification date and time" required>{field =>
          <Input {...field} type="datetime-local" value={performedAt} onChange={event => setPerformedAt(event.target.value)} />}</Field>
        <Field id={`${id}-result`} label="Result" required>{field =>
          <Select {...field} value={result} onChange={event => setResult(event.target.value as typeof result)}>
            <option value="">Choose result</option><option value="pass">Pass</option><option value="fail">Fail</option>
          </Select>}</Field>
        <Field id={`${id}-remarks`} label="Remarks" required>{field =>
          <Textarea {...field} minLength={3} maxLength={2000} value={remarks} onChange={event => setRemarks(event.target.value)} />}</Field>
        {item.version ? <Field id={`${id}-reason`} label="Correction reason" required>{field =>
          <Textarea {...field} minLength={3} maxLength={2000} value={correctionReason} onChange={event => setCorrectionReason(event.target.value)} />}</Field> : null}
        {result === "fail" && findingOwners.length ? <>
          <label className="lc-checkbox"><input type="checkbox" checked={addFinding} onChange={event => setAddFinding(event.target.checked)} />Add corrective finding</label>
          {addFinding ? <>
            <Field id={`${id}-owner`} label="Responsible person" required>{field =>
              <Select {...field} value={ownerId} onChange={event => setOwnerId(event.target.value)}>
                <option value="">Choose an assigned person</option>
                {findingOwners.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
              </Select>}</Field>
            <Field id={`${id}-due`} label="Corrective action due" required>{field =>
              <Input {...field} type="datetime-local" value={dueAt} onChange={event => setDueAt(event.target.value)} />}</Field>
          </> : null}
        </> : null}
        <EvidenceField {...props} entityId={item.id} purpose="material_verification" value={evidenceIds} onChange={setEvidenceIds}
          disabled={props.disabled || command.isPending} />
        <Button type="submit" busy={command.isPending}>Save verification result</Button>
      </fieldset>
      <MutationNotice error={command.error} />
    </form>
  </Dialog>;
}
