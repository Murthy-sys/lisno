import type { ReactNode } from "react";
import { useId, useRef, useState, type FormEvent } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Field, Input, Radio, Textarea } from "../../components/ui/Field";
import { PageState } from "../../components/ui/PageState";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { refreshEstimateCollaboration } from "../leads/estimateCollaborationQueries";
import { refreshProcurementLifecycle } from "../procurement/procurementLifecycleQueries";
import "../workflow/clientKickoffChecklist.css";
import { submittedDesignerGroups } from "./designerChecklist";
import { initialMaterialAnswers, MaterialAnswerList, materialMoney, MaterialQuestionFields, visibleMaterialAnswers } from "./MaterialQuestionFields";
import { materialSignoffKeys, readMaterialSignoff, readMaterialItemHistory, submitMaterialCommand, type Answers, type MaterialAction, type MaterialCommand, type MaterialDecision, type MaterialItem, type MaterialOptions, type MaterialSignoffView, type MaterialStage, type MaterialStatus } from "./materialSignoffApi";
import "./materialSignoff.css";

export const materialStatusLabels: Record<MaterialStatus, string> = {
  draft: "Draft", pending_designer_signoff: "Pending Designer sign-off", pending_procurement_review: "Pending Procurement review",
  procurement_clarification_required: "Procurement clarification required", pending_designer_approval: "Pending Designer approval",
  returned_to_procurement: "Returned to Procurement", approved_for_procurement: "Approved for Procurement", rejected: "Rejected", cancelled: "Cancelled"
};
const stageLabels: Record<MaterialStage, string> = { designer: "Designer requirements", procurement: "Procurement review", approval: "Designer decision" };
const dateLabel = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
export function formatMaterialDate(raw: string) {
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : dateLabel.format(date);
}
function specification(value: MaterialItem["specification"]) {
  return Array.isArray(value) ? value.map(entry => [entry.label, entry.value, entry.unit].filter(Boolean).join(" ")).join(", ") : value;
}
function optionsFor(item: MaterialItem, options: MaterialOptions): MaterialOptions {
  return { brands: options.brands?.filter(option => !option.itemKeys || option.itemKeys.includes(item.key)),
    materials: options.materials?.filter(option => !option.itemKeys || option.itemKeys.includes(item.key)),
    vendors: options.vendors?.filter(option => !option.itemKeys || option.itemKeys.includes(item.key)) };
}
const actionLabel = { submit_requirements: "Submit material clarification", request_clarification: "Request clarification", submit_review: "Submit Procurement review", decide: "Review proposal", withdraw: "Withdraw material" };
type MaterialReviewAction = keyof typeof actionLabel;
const isMaterialReviewAction = (action: MaterialAction): action is MaterialReviewAction => Object.hasOwn(actionLabel, action);
const isAccessDenied = (error: unknown) => error instanceof ApiError && [401, 403, 404].includes(error.status);

export function useMaterialSignoff(projectId: string, enabled = true, approvalKey?: string) {
  const { user, authorization, reviewSession } = useAuth();
  const allowed = !!user && hasFrontendPermission(authorization, "material_signoff.read");
  const key = [...materialSignoffKeys.detail(projectId), user?.id, user?.role, reviewSession?.id, approvalKey];
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => readMaterialSignoff(projectId, signal), enabled: enabled && allowed && !!projectId, retry: false,
    refetchInterval: query => {
      const handover = query.state.data;
      return handover?.source.status === "available" && (handover.ready === false || handover.manualReviewsPending ||
        handover.handoverRequired && !handover.handover?.acknowledgedAt) ? 30_000 : false;
    } });
  const data = allowed && !isAccessDenied(query.error) && query.data?.projectId === projectId ? query.data : undefined;
  return { key, query, data, allowed, role: user?.role, canManage: allowed && hasFrontendPermission(authorization, "material_signoff.manage") };
}

export function MaterialSignoffSection({ projectId, icon }: { projectId: string; icon?: ReactNode }) {
  const resource = useMaterialSignoff(projectId);
  return <MaterialSignoffContent resource={resource} icon={icon} />;
}

export function MaterialSignoffContent({ resource, embedded = false, icon }: { resource: ReturnType<typeof useMaterialSignoff>; embedded?: boolean; icon?: ReactNode }) {
  const titleId = useId();
  const title = embedded ? "Designer handover" : "Handover checklist";
  const label = title.toLowerCase();
  const client = useQueryClient();
  const { query, data, allowed, canManage, key, role } = resource;
  const designer = role === "designer";
  const [formRevision, setFormRevision] = useState(0);
  const [notice, setNotice] = useState("");
  const last = useRef<{ signature: string; key: string }>(null);
  const saving = useRef(false);
  const mutation = useMutation({
    mutationFn: ({ projectId, command }: { projectId: string; command: MaterialCommand }) => submitMaterialCommand(projectId, command),
    onSuccess: async (saved, { projectId, command }) => {
      if (saved?.projectId === projectId) client.setQueryData(key, saved);
      last.current = null;
      setNotice(command.action === "submit_checklist" ? "Checklist submitted." :
        command.action === "acknowledge_checklist" ? "Checklist acknowledged." :
          command.action === "submit_requirements" ? "Material clarification submitted." : "Checklist updated.");
      setFormRevision(value => value + 1);
      await Promise.allSettled([
        client.invalidateQueries({ queryKey: materialSignoffKeys.detail(projectId) }),
        client.invalidateQueries({ queryKey: materialSignoffKeys.queue }),
        refreshEstimateCollaboration(client), refreshProcurementLifecycle(client)
      ]);
    },
    onError: async (error) => {
      if (error instanceof ApiError) {
        last.current = null;
        if ([401, 403, 404, 409].includes(error.status)) await query.refetch();
      }
    },
    onSettled: () => { saving.current = false; }
  });

  const source = data?.source;
  const receipt = data?.handover;
  const formKey = `${data?.projectId}:${source?.digest}:${formRevision}`;
  const itemMutation = mutation.variables && isMaterialReviewAction(mutation.variables.command.action);
  const locked = !canManage || !source?.digest || query.isFetching || query.isError || mutation.isPending;
  function perform(fields: Omit<MaterialCommand, "sourceDigest" | "expectedVersion" | "idempotencyKey">, expectedVersion: number) {
    if (!data || !source?.digest || !canManage || query.isError || query.isFetching || saving.current) return;
    const command = { ...fields, expectedVersion, sourceDigest: source.digest };
    const signature = JSON.stringify(command);
    if (last.current?.signature !== signature) last.current = { signature, key: crypto.randomUUID() };
    saving.current = true;
    setNotice("");
    mutation.mutate({ projectId: data.projectId, command: { ...command, idempotencyKey: last.current.key } });
  }

  const content = !allowed || isAccessDenied(query.error)
    ? <PageState state="error" message={`You do not have permission to review ${label} for this project.`} />
    : query.isPending ? <PageState state="loading" message={`Loading ${label}…`} />
      : !data ? <PageState state="error" message={`${title} could not be loaded.`} action={{ label: `Retry ${label}`, onAction: () => void query.refetch() }} />
        : <>
            {query.isError ? <PageState state="error" message={`The latest ${label} could not be loaded. Saved information is shown.`} action={{ label: `Retry ${label}`, onAction: () => void query.refetch() }} /> : null}
            {source?.reason && !data.projectChecklist?.canEdit ? <p role="status">{source.reason}</p> : null}
            {receipt ? <div className="material-signoff__item">
              <p>Checklist version {receipt.submittedVersion} submitted by {receipt.submittedBy} on <time dateTime={receipt.submittedAt}>{formatMaterialDate(receipt.submittedAt)}</time>.</p>
              {receipt.acknowledgedAt ? <p>Acknowledged by {receipt.acknowledgedBy} on <time dateTime={receipt.acknowledgedAt}>{formatMaterialDate(receipt.acknowledgedAt)}</time>.</p>
                : <p role="status">Awaiting Procurement acknowledgment.</p>}
            </div> : role === "procurement" && source?.status === "available" ? <p role="status">
              {data.handoverRequired === false ? "No checklist is required for this project." : "Awaiting Designer submission."}
            </p> : null}
            {designer && !receipt && !source?.reason && !data.projectChecklist?.canEdit ? <p role="status">The checklist is currently unavailable.</p> : null}
            <ProjectChecklist key={formKey} data={data} designer={designer} disabled={locked}
              perform={perform} reload={() => { mutation.reset(); setFormRevision(value => value + 1); }} />
            {role === "procurement" && receipt && !receipt.acknowledgedAt && data.canAcknowledge ? <div className="material-signoff__row">
              <Button type="button" disabled={locked} busy={mutation.isPending}
                onClick={() => perform({ action: "acknowledge_checklist", submittedVersion: receipt.submittedVersion }, data.batch?.version ?? 0)}>Acknowledge checklist</Button>
            </div> : null}
            {mutation.error && !itemMutation ? <p role="alert">{mutation.error.message}</p> : null}
            {notice ? <p role="status">{notice}</p> : null}
          </>;

  const reviews = data ? <MaterialReviews key={formKey} data={data} designer={designer} disabled={locked} busy={mutation.isPending}
    perform={perform} error={itemMutation ? mutation.error : null} /> : null;
  return embedded
    ? <div className="material-signoff">
        <section id="material-signoff" aria-labelledby={titleId} tabIndex={-1}>
          <details className="client-kickoff-checklist ui-expansion-panel">
            <summary id={titleId} className="ui-expansion-trigger">{icon ? <span className="procurement-section-icon">{icon}</span> : null}{title}</summary>
            <div className="client-kickoff-checklist__form">{content}</div>
          </details>
        </section>
        {reviews}
      </div>
    : <section id="material-signoff" className="material-signoff" aria-labelledby={titleId}>
        <details className="ui-expansion-panel">
          <summary id={titleId} className="ui-expansion-trigger">{icon ? <span className="procurement-section-icon">{icon}</span> : null}{title}</summary>
          <div className="material-signoff__item">
            {content}
            {reviews}
          </div>
        </details>
      </section>;
}

type Perform = (fields: Omit<MaterialCommand, "sourceDigest" | "expectedVersion" | "idempotencyKey">, version: number) => void;

function ProjectChecklist({ data, designer, disabled, perform, reload }: {
  data: MaterialSignoffView; designer: boolean; disabled: boolean; perform: Perform; reload: () => void;
}) {
  const checklist = data.projectChecklist;
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<{ version: number; answers: Answers }>();
  const [filesBusy, setFilesBusy] = useState(0);
  const version = data.batch?.version ?? 0;
  const stale = draft !== undefined && draft.version !== version;
  const canEdit = designer && checklist?.canEdit;
  const showEditor = canEdit && (editing || checklist.hasDraft || !data.handover);
  const options = data.options ?? {};

  if (showEditor) {
    const answers = draft?.answers ?? initialMaterialAnswers(checklist.template, "designer", checklist.answers);
    const locked = disabled || stale || filesBusy > 0;
    function send(action: "save_checklist" | "submit_checklist") {
      if (!locked && checklist) perform({ action, answers: visibleMaterialAnswers(checklist.template, "designer", answers) }, draft?.version ?? version);
    }
    return <>
      <div className="client-kickoff-checklist__section">
        <h4 id={id}>Designer requirements</h4>
        <fieldset className="material-signoff__checklist" disabled={locked} aria-labelledby={id}>
          <div className="client-kickoff-checklist__scroll" role="region" aria-label="Designer checklist fields" tabIndex={0}>
            <MaterialQuestionFields projectId={data.projectId} template={checklist.template} stage="designer" answers={answers}
              checklistLayout options={options} onChange={value => setDraft(current => ({ version: current?.version ?? version, answers: value }))}
              onFileBusy={change => setFilesBusy(count => count + change)} />
          </div>
        </fieldset>
      </div>
      {stale ? <p role="alert">The checklist changed. <Button type="button" variant="quiet" onClick={reload}>Load latest checklist</Button></p> : null}
      <div className="client-kickoff-checklist__actions material-signoff__checklist-actions">
        <Button type="button" variant="secondary" disabled={locked} onClick={() => send("save_checklist")}>Save draft</Button>
        <Button type="button" disabled={locked} onClick={() => send("submit_checklist")}>Submit checklist</Button>
      </div>
    </>;
  }

  const submitted = checklist?.submitted;
  // Older receipts keep their submitted item evidence even though new checklists are project-wide.
  const legacyItems = data.items.map(item => {
    if (!designer || !item.hasDraft) return item;
    const saved = item.history?.find(event => event.action === "submit_requirements" && event.batchVersion !== undefined &&
      event.batchVersion <= (data.handover?.submittedVersion ?? 0));
    return { ...item, answers: { ...item.answers, designer: saved?.answers }, templates: { ...item.templates, designer: saved?.template } };
  });
  const legacyGroups = submitted ? [] : submittedDesignerGroups(legacyItems, data.handover?.itemKeys ?? []);
  if (!submitted && !legacyGroups.length && !canEdit) return null;
  return <>
    {submitted || legacyGroups.length ? <section className="client-kickoff-checklist__section" aria-label="Submitted Designer requirements">
      <h4>Submitted Designer requirements</h4>
      <div className="client-kickoff-checklist__scroll" role="region" aria-label="Submitted Designer checklist fields" tabIndex={0}>
        {submitted ? <MaterialAnswerList projectId={data.projectId} {...submitted} stage="designer" options={options} checklistLayout />
          : legacyGroups.map(group => <div key={group.key}>
            {!designer || legacyGroups.length > 1 ? <p className="material-signoff__checklist-context">{group.items.map(item => item.description).join(", ")}</p> : null}
            <MaterialAnswerList projectId={data.projectId} template={group.template} stage="designer" answers={group.answers} options={options} checklistLayout />
          </div>)}
      </div>
    </section> : null}
    {canEdit ? <div className="client-kickoff-checklist__actions">
      <Button type="button" variant="secondary" disabled={disabled} onClick={() => setEditing(true)}>Edit checklist</Button>
    </div> : null}
  </>;
}

function MaterialReviews({ data, designer, disabled, busy, perform, error }: {
  data: MaterialSignoffView; designer: boolean; disabled: boolean; busy: boolean; perform: Perform; error: Error | null;
}) {
  const [detail, setDetail] = useState<{ key: string; action: MaterialReviewAction; version: number } | null>(null);
  const [detailsItem, setDetailsItem] = useState<MaterialItem>();
  const detailsTrigger = useRef<HTMLButtonElement>(null);
  const version = data.batch?.version ?? 0;
  const blocked = new Set(data.projectChecklist?.blockingMaterialKeys ?? []);
  const decisions = designer ? data.items.filter(item => item.allowedActions?.includes("decide")) : [];
  const clarifications = designer ? data.items.filter(item => blocked.has(item.key) &&
    (item.allowedActions?.includes("submit_requirements") || item.followUpReason && item.allowedActions?.includes("withdraw"))) : [];
  const items = designer ? [...decisions, ...clarifications] : data.items;
  const item = items.find(item => item.key === detail?.key);
  const options = data.options ?? {};
  const stale = !!detail && detail.version !== version;
  const action = detail && item?.allowedActions?.includes(detail.action) ? detail.action : undefined;
  const legacyReceiptKeys = new Set(data.projectChecklist?.submitted ? [] : data.handover?.itemKeys ?? []);
  if (!items.length && !detail) return null;
  return <>
    {designer ? <>{decisions.length ? <div className="material-signoff__row">{decisions.map(item =>
      <Button key={item.key} type="button" variant="secondary" disabled={disabled}
        onClick={() => setDetail({ key: item.key, action: "decide", version })}>Review proposal for {item.description}</Button>
    )}</div> : null}
    {clarifications.length ? <details className="ui-expansion-panel">
      <summary className="ui-expansion-trigger">Material clarifications</summary>
      <div className="material-signoff__item">{clarifications.map(item => {
        const action = item.allowedActions?.includes("submit_requirements") ? "submit_requirements" : "withdraw";
        return <div key={item.key} className="material-signoff__row">
          <Button type="button" variant="secondary" disabled={disabled}
            onClick={() => setDetail({ key: item.key, action, version })}>{action === "withdraw" ? "Withdraw" : "Clarify"} {item.description}</Button>
          {item.followUpReason ? <p>{item.followUpReason}</p> : null}
        </div>;
      })}</div>
    </details> : null}</> : <div className="material-signoff__items">{items.map(item =>
      <details className="ui-expansion-panel" key={item.key}>
        <summary className="ui-expansion-trigger"><span><strong>{item.description}</strong>{item.brandName ? <small>{item.brandName}</small> : null}</span><StatusBadge label={materialStatusLabels[item.status]} tone={item.status === "approved_for_procurement" ? "success" : "neutral"} /></summary>
        <div className="material-signoff__item">
          <p>{[item.basketName, item.subBasketName, item.mainLineName].filter(Boolean).join(" / ")}</p>
          {specification(item.specification) ? <p>{specification(item.specification)}</p> : null}
          {item.requiredQuantity ? <div><Button type="button" variant="secondary" onClick={event => {
            detailsTrigger.current = event.currentTarget;
            setDetailsItem(item);
          }}>View material details</Button></div> : null}
          {item.proposal ? <MaterialComparison item={item} /> : null}
          {(["designer", "procurement", "approval"] as const).map(stage => {
            const saved = item.answers?.[stage]; const template = item.templates?.[stage];
            return saved && template && !(stage === "designer" && legacyReceiptKeys.has(item.key)) ? <details key={stage}><summary>{stageLabels[stage]}</summary><MaterialAnswerList projectId={data.projectId} template={template} stage={stage} answers={saved} options={options} /></details> : null;
          })}
          {item.history?.length ? <MaterialItemHistory projectId={data.projectId} item={item} options={options} /> : null}
          <div className="material-signoff__row">{item.allowedActions?.filter(isMaterialReviewAction).map(action =>
            <Button key={action} type="button" variant="secondary" disabled={disabled} onClick={() => setDetail({ key: item.key, action, version })}>{actionLabel[action]}</Button>)}</div>
        </div>
      </details>)}</div>}
    {stale || detail && !action ? <p role="alert">The material review changed. <Button type="button" variant="quiet" onClick={() => setDetail(null)}>Review latest details</Button></p> : null}
    {item && action && detail ? <ItemAction key={`${item.key}:${action}`} projectId={data.projectId} item={item} options={optionsFor(item, options)} action={action} disabled={disabled || stale}
      busy={busy} error={stale ? "The material review changed. Reopen it to load the latest details." : error?.message ?? ""}
      close={() => setDetail(null)} onSubmit={fields => perform(fields, detail.version)} /> : null}
    {error && !detail ? <p role="alert">{error.message}</p> : null}
    {detailsItem ? <ContextPanel title="Material details" eyebrow={detailsItem.description} returnFocusRef={detailsTrigger} onClose={() => setDetailsItem(undefined)}>
      <dl className="material-signoff__answers">
        <div><dt>Material quantity</dt><dd>{detailsItem.requiredQuantity || "Unavailable"}</dd></div>
        <div><dt>Material unit</dt><dd>{detailsItem.unit || "Unavailable"}</dd></div>
      </dl>
    </ContextPanel> : null}
  </>;
}

function MaterialItemHistory({ projectId, item, options }: { projectId: string; item: MaterialItem; options: MaterialOptions }) {
  const { user, reviewSession } = useAuth();
  const [open, setOpen] = useState(false);
  const history = useInfiniteQuery({
    queryKey: [...materialSignoffKeys.detail(projectId), "history", item.key, user?.id, reviewSession?.id],
    queryFn: ({ signal, pageParam }) => readMaterialItemHistory(projectId, item.key, pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: page => page.nextBefore,
    retry: false,
    enabled: open
  });
  const rows = isAccessDenied(history.error) ? [] : history.data?.pages.flatMap(page => page.items) ?? item.history ?? [];
  return <details onToggle={event => setOpen(event.currentTarget.open)}><summary>Sign-off history</summary>
    {open ? <>
      {history.isError ? <p role="alert">The material history could not be refreshed. <Button variant="quiet" onClick={() => void history.refetch()}>Retry history</Button></p> : null}
      <ol className="material-signoff__history">{rows.map(event => <li key={`${event.version}:${event.batchVersion}:${event.action}`}>
        <p><strong>{materialStatusLabels[event.status]}</strong> · {event.actorName ?? (event.actorRole === "designer" ? "Designer" : "Procurement")} · {formatMaterialDate(event.at)} · Version {event.version}</p>
        {event.remarks ? <p>{event.remarks}</p> : null}
        {event.answers && event.stage && event.template ? <MaterialAnswerList projectId={projectId} template={event.template} stage={event.stage} answers={event.answers} options={options} /> : null}
      </li>)}</ol>
      {history.hasNextPage ? <Button variant="secondary" disabled={history.isFetchingNextPage} onClick={() => void history.fetchNextPage()}>Load earlier versions</Button> : null}
    </> : null}
  </details>;
}

function MaterialComparison({ item }: { item: MaterialItem }) {
  const proposal = item.proposal!;
  const originalSpecification = specification(item.specification);
  const proposedSpecification = specification(proposal.specification);
  const rows = [
    { label: "Material", original: item.description, proposed: proposal.description, changed: proposal.materialChanged },
    { label: "Brand", original: item.brandName, proposed: proposal.brandName, changed: proposal.brandChanged },
    { label: "Specification", original: originalSpecification, proposed: proposedSpecification, changed: proposal.specificationChanged },
    { label: "Quantity", original: `${item.requiredQuantity} ${item.unit}`, proposed: `${proposal.quantity} ${proposal.unit ?? item.unit}`, changed: String(item.requiredQuantity) !== String(proposal.quantity) || (proposal.unit ?? item.unit) !== item.unit },
    { label: "Unit price", original: materialMoney(item.approvedUnitPricePaise), proposed: materialMoney(proposal.unitPricePaise), changed: proposal.priceReviewRequired },
    { label: "Estimated total", original: materialMoney(item.approvedTotalPaise), proposed: materialMoney(proposal.totalPaise), changed: proposal.priceReviewRequired }
  ];
  return <section aria-label="Original requirements and Procurement proposal">
    <div className="vendor-directory__table-wrap" role="region" aria-label="Material comparison" tabIndex={0}>
      <table className="vendor-directory__table"><thead><tr><th scope="col">Material details</th><th scope="col">Original requirements</th><th scope="col">Procurement proposal</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.label} data-changed={row.changed || undefined}><th scope="row">{row.label}</th><td>{row.original ?? "Unavailable"}</td><td>{row.changed ? <strong>{row.proposed ?? "Unavailable"}</strong> : row.proposed ?? "Unavailable"}</td></tr>)}</tbody></table>
    </div>
    <p>Vendor {proposal.vendorName} · Expected delivery {formatMaterialDate(proposal.deliveryDate)}</p>
    {proposal.variationPaise == null ? <p>Approved material price comparison is unavailable.</p> : <p><strong>Price difference {materialMoney(proposal.variationPaise)}{proposal.variationBps == null ? "" : ` (${proposal.variationBps / 100}%)`}</strong></p>}
  </section>;
}

function ItemAction({ projectId, item, options, action, disabled, busy, error, close, onSubmit }: {
  projectId: string; item: MaterialItem; options: MaterialOptions; action: MaterialReviewAction; disabled: boolean; busy: boolean; error: string;
  close: () => void; onSubmit: (fields: Omit<MaterialCommand, "sourceDigest" | "expectedVersion" | "idempotencyKey">) => void;
}) {
  const id = useId();
  const stage: MaterialStage | undefined = action === "submit_requirements" ? "designer" : action === "submit_review" ? "procurement" : action === "decide" ? "approval" : undefined;
  const template = stage ? item.templates?.[stage] : undefined;
  const [answers, setAnswers] = useState<Answers>(() => stage ? initialMaterialAnswers(template, stage, item.answers?.[stage]) : {});
  const [remarks, setRemarks] = useState("");
  const [decision, setDecision] = useState<MaterialDecision | "">("");
  const [filesBusy, setFilesBusy] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [validation, setValidation] = useState("");
  const proposal = item.proposal;
  const context: Answers = { "$sampleRequired": item.answers?.designer?.D09 === true,
    "$materialChanged": Boolean(proposal?.materialChanged), "$brandChanged": Boolean(proposal?.brandChanged),
    "$specificationChanged": Boolean(proposal?.specificationChanged), "$priceReviewRequired": Boolean(proposal?.priceReviewRequired), "$decision": decision };
  const locked = disabled || filesBusy > 0;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (locked) return;
    if (action === "decide" && !decision) { setValidation("Choose a decision."); return; }
    if ((!stage || action === "decide" && decision !== "approve") && !remarks.trim() && !answers.A06) {
      setValidation("Enter remarks to explain this decision."); return;
    }
    if (decision === "approve" && proposal?.brandExceptionReasonRequired && (typeof answers.A06 !== "string" || !answers.A06.trim())) {
      setValidation("Explain the exception to the original brand requirements in Designer remarks."); return;
    }
    if (stage && !template) { setValidation("The current questions could not be loaded. Refresh and try again."); return; }
    setValidation("");
    if (action === "submit_requirements" && template) {
      onSubmit({ action, items: [{ key: item.key, answers: visibleMaterialAnswers(template, "designer", answers) }] });
      return;
    }
    onSubmit({ itemKey: item.key, action, ...(decision ? { decision } : {}), ...(remarks.trim() ? { remarks: remarks.trim() } : {}),
      ...(stage && template ? { answers: visibleMaterialAnswers(template, stage, answers, context) } : {}) });
  }
  return <ContextPanel title={actionLabel[action]} eyebrow={item.description} width="wide" dirty={dirty} busy={busy || filesBusy > 0} onClose={close}>
    <form aria-label={actionLabel[action]} noValidate onSubmit={submit} className="material-signoff__form">
      {action === "submit_review" ? <dl className="material-signoff__answers">
        <div><dt>Required quantity</dt><dd>{item.requiredQuantity} {item.unit}</dd></div>
        {item.brandName ? <div><dt>Brand</dt><dd>{item.brandName}</dd></div> : null}
        {specification(item.specification) ? <div><dt>Specification</dt><dd>{specification(item.specification)}</dd></div> : null}
        <div><dt>Approved material unit price</dt><dd>{materialMoney(item.approvedUnitPricePaise)}</dd></div>
      </dl> : null}
      {proposal && action === "decide" ? <MaterialComparison item={item} /> : null}
      {proposal?.brandExceptionReasonRequired && action === "decide" ? <p>Approval requires remarks explaining the exception to the original brand requirements.</p> : null}
      <fieldset disabled={locked}>
        {action === "decide" ? <fieldset className="material-signoff__choice"><legend>Decision</legend>{([
          ["approve", "Approve"], ["reject", "Reject proposal"], ["clarify", "Request clarification"]
        ] as const).map(([value, label]) => <label key={value}><Radio name={`${id}-decision`} checked={decision === value}
          onChange={() => { setDecision(value); setDirty(true); setValidation(""); }} /> {label}</label>)}</fieldset> : null}
        {stage && template && (action !== "decide" || decision) ? <MaterialQuestionFields projectId={projectId} template={template} stage={stage}
          answers={answers} context={context} options={options} onChange={value => { setAnswers(value); setDirty(true); setValidation(""); }} onFileBusy={change => setFilesBusy(count => count + change)} /> : null}
        {!stage ? <Field id={`${id}-remarks`} label="Remarks" required>{props => <Textarea {...props} rows={3} maxLength={2000}
          value={remarks} onChange={event => { setRemarks(event.target.value); setDirty(true); setValidation(""); }} />}</Field> : null}
        <Button type="submit" disabled={locked || Boolean(stage && !template)} busy={busy}>{action === "decide" ? "Submit decision" : actionLabel[action]}</Button>
      </fieldset>
      {validation || error ? <p role="alert">{validation || error}</p> : null}
    </form>
  </ContextPanel>;
}
