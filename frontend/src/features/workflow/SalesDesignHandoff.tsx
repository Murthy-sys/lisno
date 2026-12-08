import { useEffect, useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  SALES_DESIGN_HANDOFF_SECTIONS,
  SALES_DESIGN_HANDOFF_STATEMENTS,
  type SalesDesignHandoffField,
  type SalesDesignHandoffSection
} from "../../../../shared/projects/salesDesignHandoffFields";
import { ApiError, apiClient } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/ui/Button";
import { projectReadDenied } from "../projects/projectReadQueries";
import { projectWorkflowKeys } from "./projectWorkflowApi";
import "./salesDesignHandoff.css";

type Answer = string | boolean | string[];
type Answers = Record<string, Answer>;
type Acknowledgement = { actorId: string; at: string; version: number };

const salesSectionGroups: Record<string, readonly { title: string; keys: readonly string[]; compact?: boolean }[]> = {
  persona_remarks: [
    { title: "Family & Members", keys: ["family_type", "members_count", "has_kids", "has_elderly"] },
    { title: "Decision Makers", keys: ["profession", "decision_maker"] },
    { title: "Influencer & Channels", keys: ["key_influencer", "pref_channel", "pref_contact_time"] },
    { title: "Pets", keys: ["has_pets"], compact: true },
    { title: "Communication Style", keys: ["comm_style"], compact: true },
    { title: "Client Nature", keys: ["client_nature"], compact: true },
    { title: "Past Bad Interior Experience", keys: ["past_bad_experience"], compact: true }
  ],
  brief_remarks: [
    { title: "Property & Timing", keys: ["property_type", "configuration", "possession_status", "move_in_deadline"] },
    { title: "Room Scope", keys: ["rooms_in_scope", "room_reqs_captured"] },
    { title: "Design Preferences & Commitments", keys: ["design_style", "colour_palette", "refs_shared", "vastu", "promises_documented"] }
  ],
  site_remarks: [
    { title: "Site Evidence", keys: ["site_photos", "society_rules_known"] },
    { title: "Property Documents", keys: ["floor_plan", "mep_layout"] }
  ],
  handover_remarks: [
    { title: "Intro Call", keys: ["intro_call_done"] },
    { title: "Messaging Status", keys: ["groups_created"] }
  ]
};

function salesGroups(section: SalesDesignHandoffSection) {
  const configured = salesSectionGroups[section.remarksKey] ?? [];
  const remaining = section.fields.filter(field => !configured.some(group => group.keys.includes(field.key)));
  const groups = configured.map(group => ({
    ...group,
    fields: group.keys.flatMap(key => section.fields.filter(field => field.key === key))
  }));
  if (remaining.length) {
    groups.push({ title: section.title + " details", keys: [], fields: remaining });
  }
  return groups;
}


interface Handoff {
  version: number;
  answers: Answers;
  groupsCreated: boolean | null;
  header: {
    projectId: string | null;
    leadId: string;
    clientName: string | null;
    salesOwner: string | null;
    designer: string | null;
    createdAt: string;
  };
  salesAcknowledgement: Acknowledgement | null;
  designerAcknowledgement: Acknowledgement | null;
  canEdit: boolean;
  canAcknowledge: boolean;
}

type PanelCallbacks = {
  initiallyOpen?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
  onSaved?: () => void;
};

type HandoffProps = PanelCallbacks & (
  | { projectId: string | null; estimateId: string; leadId: string; audience: "sales" }
  | { projectId: string; audience: "designer" });

export function SalesDesignHandoff(props: HandoffProps) {
  const { user, reviewSession } = useAuth();
  const identity = JSON.stringify([user?.id, user?.role, reviewSession?.id, props.projectId, props.audience === "sales" ? props.estimateId : null, props.audience === "sales" ? props.leadId : null, props.audience]);
  return <HandoffPanel key={identity} {...props} identity={identity} />;
}

function HandoffPanel(props: HandoffProps & { identity: string }) {
  const { audience, projectId, identity } = props;
  const [opened, setOpened] = useState(props.initiallyOpen ?? false);
  const queryClient = useQueryClient();
  const queryKey = ["sales-design-handoff", projectId, identity] as const;
  const path = audience === "sales"
    ? `/estimates/${encodeURIComponent(props.estimateId)}/sales-design-handoff`
    : `/projects/${encodeURIComponent(projectId)}/sales-design-handoff`;
  const query = useQuery({
    queryKey,
    enabled: opened,
    retry: false,
    queryFn: async ({ signal }) => {
      try {
        const handoff = await apiClient.get<Handoff>(path, { signal });
        if (handoff.header.projectId !== projectId || props.audience === "sales" && handoff.header.leadId !== props.leadId) throw new ApiError(502, "HANDOFF_ID_MISMATCH", "The handoff did not match this project.");
        return handoff;
      } catch (error) {
        if (!signal.aborted && projectReadDenied(error)) queryClient.setQueryData(queryKey, null);
        throw error;
      }
    }
  });
  const handoff = projectReadDenied(query.error) ? null : query.data;

  return <details open={props.initiallyOpen || undefined} className={`sales-design-handoff ui-expansion-panel sales-design-handoff--${audience}`} onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
    <summary className="ui-expansion-trigger">Sales to Design handoff</summary>
    {opened ? <div className="sales-design-handoff__body">
      {query.isPending ? <p role="status">Loading handoff…</p> : null}
      {query.isError ? <div role="alert">
        <p>{projectReadDenied(query.error) ? "This handoff is unavailable." : "The handoff could not be refreshed."}</p>
        <Button variant="secondary" size="compact" onClick={() => void query.refetch()}>Refresh handoff</Button>
      </div> : null}
      {handoff ? <HandoffForm
        audience={audience}
        onDirtyChange={props.onDirtyChange}
        onBusyChange={props.onBusyChange}
        handoff={handoff}
        unavailable={query.isError || query.isFetching}
        path={path}
        onSaved={updated => {
          queryClient.setQueryData(queryKey, updated);
          props.onSaved?.();
          if (projectId) void queryClient.invalidateQueries({ queryKey: projectWorkflowKeys.designWorkflow(projectId) });
          void queryClient.invalidateQueries({ queryKey: ["sales-design-handoff", projectId], predicate: entry => entry.queryKey[2] !== identity });
        }}
        onRefresh={() => query.refetch()}
      /> : null}
    </div> : null}
  </details>;
}

function formatDate(value: string) {
  return new Date(value).toLocaleString();
}

function answerText(value: Answer | undefined) {
  if (Array.isArray(value)) return value.join(", ") || "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return value || "—";
}

function HandoffForm({ audience, handoff, unavailable, path, onSaved, onRefresh, onDirtyChange, onBusyChange }: Omit<PanelCallbacks, "onSaved"> & {
  audience: HandoffProps["audience"];
  handoff: Handoff;
  unavailable: boolean;
  path: string;
  onSaved: (item: Handoff) => void;
  onRefresh: () => Promise<unknown>;
}) {
  const id = useId();
  const [draft, setDraft] = useState<{ version: number; answers: Answers }>();
  const [confirmedVersion, setConfirmedVersion] = useState<number>();
  const confirmed = confirmedVersion === handoff.version;
  const [message, setMessage] = useState("");
  const canEdit = audience === "sales" && handoff.canEdit;
  const answers = canEdit ? draft?.answers ?? handoff.answers : handoff.answers;
  const changed = canEdit && Boolean(draft);
  const stale = changed && draft?.version !== handoff.version;
  const mutation = useMutation({
    mutationFn: async ({ acknowledge }: { acknowledge: boolean }) => {
      const result = audience === "sales"
        ? await apiClient.put<Handoff>(path, { expectedVersion: draft?.version ?? handoff.version, answers, acknowledge })
        : await apiClient.post<Handoff>(path, { expectedVersion: handoff.version });
      if (result.header.projectId !== handoff.header.projectId || result.header.leadId !== handoff.header.leadId) throw new ApiError(502, "HANDOFF_ID_MISMATCH", "The handoff did not match this project.");
      return result;
    },
    onSuccess: (updated, { acknowledge }) => {
      setDraft(undefined);
      setConfirmedVersion(undefined);
      setMessage(acknowledge ? "Acknowledgement recorded." : "Handoff draft saved.");
      onSaved(updated);
    },
    onError: error => {
      if (projectReadDenied(error) || error instanceof ApiError && error.status === 409) void onRefresh();
    }
  });
  useEffect(() => {
    onDirtyChange?.(changed);
    return () => onDirtyChange?.(false);
  }, [changed, onDirtyChange]);
  useEffect(() => {
    onBusyChange?.(mutation.isPending);
    return () => onBusyChange?.(false);
  }, [mutation.isPending, onBusyChange]);
  const blocked = unavailable || Boolean(stale) || mutation.isPending;
  const missing = SALES_DESIGN_HANDOFF_SECTIONS.flatMap(section => section.fields.filter(field => {
    if (field.kind === "messaging") return false;
    const answer = answers[field.key];
    return field.mustBeYes ? answer !== true : answer === undefined || answer === "" || Array.isArray(answer) && answer.length === 0;
  }).map(field => field.label));
  const showAnswers = audience === "sales" || Boolean(handoff.salesAcknowledgement);
  const { header } = handoff;
  function change(key: string, value: Answer) {
    onDirtyChange?.(true);
    setMessage("");
    setConfirmedVersion(undefined);
    const next = { ...answers, [key]: value };
    if (value === "" || Array.isArray(value) && value.length === 0) delete next[key];
    setDraft({ version: draft?.version ?? handoff.version, answers: next });
  }
  const renderField = (field: SalesDesignHandoffField) => canEdit && field.kind !== "messaging"
          ? <HandoffField key={field.key} field={field} value={answers[field.key]} disabled={blocked} onChange={value => change(field.key, value)} />
          : <dl key={field.key}><dt>{field.label}</dt><dd>{field.kind === "messaging" ? (handoff.groupsCreated === null ? "Evidence unavailable in Messaging" : handoff.groupsCreated ? "Confirmed in Messaging" : "Unconfirmed in Messaging") : answerText(answers[field.key])}</dd></dl>;
  const acknowledgementError = mutation.error instanceof ApiError && mutation.error.status < 500
    ? mutation.error.message : "The handoff could not be saved. Try again.";

  return <>
    <dl className="sales-design-handoff__facts">
      <div><dt>Project ID</dt><dd>{header.projectId ?? "Awaiting project creation"}</dd></div>
      <div><dt>Lead ID</dt><dd>{header.leadId}</dd></div>
      <div><dt>Client</dt><dd>{header.clientName ?? "Unavailable"}</dd></div>
      <div><dt>Sales owner</dt><dd>{header.salesOwner ?? "Unavailable"}</dd></div>
      <div><dt>Designer</dt><dd>{header.designer ?? "Awaiting assignment"}</dd></div>
      <div><dt>Created</dt><dd>{formatDate(header.createdAt)}</dd></div>
    </dl>
    {handoff.salesAcknowledgement
      ? <p>Sales acknowledged {formatDate(handoff.salesAcknowledgement.at)} · Version {handoff.salesAcknowledgement.version}</p>
      : audience === "designer" ? <p role="status">Awaiting Sales acknowledgement.</p> : null}
    {handoff.designerAcknowledgement ? <p>Designer acknowledged {formatDate(handoff.designerAcknowledgement.at)} · Version {handoff.designerAcknowledgement.version}</p> : null}
    {showAnswers ? SALES_DESIGN_HANDOFF_SECTIONS.map((section, index) => <section key={section.title} aria-labelledby={`${id}-section-${index}`}>
      <h3 id={`${id}-section-${index}`}>{section.title}</h3>
      {audience === "sales" ? <div className="sales-design-handoff__groups" data-section={section.remarksKey}>
        {salesGroups(section).map(group => <div className={`sales-design-handoff__group${group.compact ? " sales-design-handoff__group--compact" : ""}`} key={group.title}>
          <h4>{group.title}</h4>
          <div className="sales-design-handoff__fields">{group.fields.map(renderField)}</div>
        </div>)}
        {canEdit || answers[section.remarksKey] ? <div className="sales-design-handoff__group sales-design-handoff__group--remarks">
          <h4 id={`${id}-remarks-${index}`}>{section.title} remarks (optional)</h4>
          {canEdit ? <textarea aria-labelledby={`${id}-remarks-${index}`} maxLength={2000} value={String(answers[section.remarksKey] ?? "")}
            disabled={blocked} rows={2} onChange={event => change(section.remarksKey, event.target.value)} />
            : <p>{answerText(answers[section.remarksKey])}</p>}
        </div> : null}
      </div> : <div className="sales-design-handoff__fields">
        {section.fields.map(renderField)}
        {answers[section.remarksKey] ? <dl className="sales-design-handoff__wide"><dt>Remarks</dt><dd>{answerText(answers[section.remarksKey])}</dd></dl> : null}
      </div>}
    </section>) : null}
    {stale ? <div role="alert">
      <p>A newer version is available. Reload it before saving your changes.</p>
      <Button size="compact" variant="secondary" onClick={() => { setDraft(undefined); setConfirmedVersion(undefined); mutation.reset(); }}>Load latest version</Button>
    </div> : null}
    {canEdit && missing.length ? <details className="sales-design-handoff__missing ui-expansion-panel">
      <summary className="ui-expansion-trigger">{missing.length} required {missing.length === 1 ? "answer needs" : "answers need"} attention before acknowledgement</summary>
      <ul>{missing.map(label => <li key={label}>{label}</li>)}</ul>
    </details> : null}
    {handoff.canAcknowledge ? <label className="sales-design-handoff__confirmation">
      <input type="checkbox" checked={confirmed} disabled={blocked} onChange={event => setConfirmedVersion(event.target.checked ? handoff.version : undefined)} />
      {SALES_DESIGN_HANDOFF_STATEMENTS[audience]}
    </label> : null}
    {canEdit || handoff.canAcknowledge ? <div className="sales-design-handoff__actions">
      {canEdit ? <Button size="compact" variant="secondary" disabled={blocked || !changed} onClick={() => mutation.mutate({ acknowledge: false })}>Save handoff draft</Button> : null}
      {handoff.canAcknowledge ? <Button size="compact" disabled={blocked || !confirmed || audience === "sales" && missing.length > 0}
        onClick={() => mutation.mutate({ acknowledge: true })}>{audience === "sales" ? "Acknowledge as Sales" : "Acknowledge as Designer"}</Button> : null}
    </div> : null}
    {message ? <p role="status">{message}</p> : null}
    {mutation.isError ? <p role="alert">{acknowledgementError}</p> : null}
  </>;
}

function HandoffField({ field, value, disabled, onChange }: {
  field: SalesDesignHandoffField;
  value: Answer | undefined;
  disabled: boolean;
  onChange: (value: Answer) => void;
}) {
  const name = useId();
  if (field.kind === "select") return <label><span id={name}>{field.label}</span><span className="sales-design-handoff__required" aria-hidden="true">*</span>
    <select aria-labelledby={name} required disabled={disabled} value={typeof value === "string" ? value : ""} onChange={event => onChange(event.target.value)}>
      <option value="">Select an option</option>
      {field.options?.map(option => <option key={option}>{option}</option>)}
    </select>
  </label>;
  const multi = field.kind === "multi";
  const selected = Array.isArray(value) ? value : [];
  const options = field.kind === "boolean" ? ["Yes", "No"] : field.options ?? [];
  return <fieldset disabled={disabled} className={multi ? "sales-design-handoff__wide" : undefined}>
    <legend>{field.label}{field.mustBeYes ? " (Yes required)" : ""} <span className="sales-design-handoff__required" aria-hidden="true">*</span></legend>
    <div className="sales-design-handoff__options">
      {options.map(option => {
        const optionValue = field.kind === "boolean" ? option === "Yes" : option;
        return <label key={option}><input type={multi ? "checkbox" : "radio"} name={name}
          checked={multi ? selected.includes(option) : value === optionValue}
          onChange={event => onChange(multi ? event.target.checked ? [...selected, option] : selected.filter(entry => entry !== option) : optionValue)} />
          {option}
        </label>;
      })}
    </div>
  </fieldset>;
}
