import { useState } from "react";
import { useIsMutating, useMutation } from "@tanstack/react-query";
import type { EstimateProposalMetadata } from "../../../../shared/estimation/estimateProposal";
import { proposalPayments } from "../../../../shared/estimation/estimateProposalPayments";
import {
  PROPOSAL_WORK_CATEGORIES, currentProposalScope, proposalScopeFingerprint,
  type ProposalScopeConfirmation, type ProposalWorkCategory
} from "../../../../shared/estimation/estimateProposalScope";
import { apiClient } from "../../api/client";
import { Button } from "../../components/ui/Button";
import type { EstimateDraft } from "./leadsApi";
import "./estimateProposalTerms.css";

export const proposalScopeKey = (estimateId: string) => ["estimate-proposal-scope", estimateId] as const;
export type SavedScope = { confirmation: ProposalScopeConfirmation; version: number };

interface Props {
  estimate: EstimateDraft;
  editable: boolean;
  needsSave: boolean;
  pricesPending?: boolean;
  onSaved: (before: number, result: SavedScope) => void;
}

const calendar = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const money = (paise: number) => currency.format(paise / 100);
const days = (value: number | null) => value == null ? "To be confirmed after scope review" : `${value} working day${value === 1 ? "" : "s"}`;
const categoryLabels: Record<ProposalWorkCategory, string> = {
  carpentry: "Carpentry", ceiling: "Ceiling", electrical: "Electrical", painting: "Painting", civil: "Civil work",
  plumbing: "Plumbing", design: "Design", furniture: "Furniture", other: "Other work"
};

function ScopeForm({ estimate, onSaved }: Pick<Props, "estimate" | "onSaved">) {
  const current = currentProposalScope(estimate.lineItems, estimate.proposalScope);
  const [categories, setCategories] = useState<ProposalWorkCategory[]>(current?.categories ?? []);
  const [design, setDesign] = useState(String(current?.designWorkingDays ?? ""));
  const [execution, setExecution] = useState(String(current?.executionWorkingDays ?? ""));
  const designApplies = categories.includes("design");
  const executionApplies = categories.some(category => category !== "design");
  const mutationKey = proposalScopeKey(estimate.id);
  const saving = useIsMutating({ mutationKey }) > 0;
  const save = useMutation({
    mutationKey,
    mutationFn: (confirmation: ProposalScopeConfirmation) => apiClient.put<SavedScope>(
      `/estimates/${encodeURIComponent(estimate.id)}/proposal-scope`,
      { expectedVersion: estimate.version, confirmation }, { showGlobalLoader: false }),
    onSuccess: result => { if (estimate.version !== undefined) return onSaved(estimate.version, result); }
  });
  const validDays = (text: string) => !text || Number.isInteger(Number(text)) && Number(text) >= 1 && Number(text) <= 1000;
  const invalid = designApplies && !validDays(design) || executionApplies && !validDays(execution);
  const disabled = !categories.length || invalid || saving || save.isSuccess;
  return <form className="proposal-terms__scope" aria-label="Confirm proposal scope" onSubmit={event => {
    event.preventDefault();
    if (disabled) return;
    save.mutate({
      scopeFingerprint: proposalScopeFingerprint(estimate.lineItems), categories,
      designWorkingDays: designApplies && design ? Number(design) : null,
      executionWorkingDays: executionApplies && execution ? Number(execution) : null
    });
  }}>
    <fieldset disabled={saving || save.isSuccess}>
      <legend>Work included in this quotation</legend>
      <p>Select only the agreed work. Leave the duration blank if the schedule is unknown.</p>
      <div className="proposal-terms__categories">
        {PROPOSAL_WORK_CATEGORIES.map(category => <label key={category}>
          <input type="checkbox" checked={categories.includes(category)} onChange={event => setCategories(
            event.target.checked ? [...categories, category] : categories.filter(existing => existing !== category))} />
          {categoryLabels[category]}
        </label>)}
      </div>
      <div className="proposal-terms__days">
        {designApplies && <label>Design working days<input type="number" inputMode="numeric" min={1} max={1000} step={1}
          value={design} onChange={event => setDesign(event.target.value)} /></label>}
        {executionApplies && <label>Execution working days<input type="number" inputMode="numeric" min={1} max={1000} step={1}
          value={execution} onChange={event => setExecution(event.target.value)} /></label>}
        <Button type="submit" size="compact" disabled={disabled} busy={saving}>Confirm scope and schedule</Button>
      </div>
      {invalid && <p role="alert">Use whole working days from 1 to 1,000 or leave the duration blank.</p>}
      {save.error && <p role="alert">{save.error.message}</p>}
      {save.isSuccess && <p role="status">Scope confirmed. Refreshing proposal terms…</p>}
    </fieldset>
  </form>;
}

function PaymentSchedule({ estimate, preview }: { estimate: EstimateDraft; preview: EstimateProposalMetadata }) {
  const pmc = estimate.pmcPaymentSummary;
  const included = estimate.lineItems.filter(line => line.included);
  const vendorOnly = !pmc && included.length > 0 && included.every(line => line.source === "configuration" && line.pmcVendorPayable);
  const basis = pmc?.nonPmcMilestoneBasisPaise ?? estimate.totalPaise;
  if (basis == null || !Number.isSafeInteger(basis) || basis < 0) return <p>Payment amounts are unavailable for this estimate.</p>;
  if (vendorOnly) return <p>Payable directly to the vendor · {money(basis)}</p>;
  const stages = basis > 0 ? proposalPayments(basis, preview.terms.paymentStages) : [];
  return <>
    {pmc && <dl>
      <div><dt>{pmc.version === 2 ? "Lisno PMC fees incl. GST" : "PMC payable to Lisno"}</dt><dd>{money(pmc.lisnoPayablePaise)}</dd></div>
      <div><dt>{pmc.version === 2 ? "Tentative vendor price (no GST)" : "PMC payable to vendors"}</dt><dd>{money(pmc.vendorPayablePaise)}</dd></div>
    </dl>}
    {stages.length > 0 && <details>
      <summary>{pmc ? "Non-PMC payment stages" : "Payment stages"} · {money(basis)}</summary>
      <ol>{stages.map(stage => <li key={stage.id}>
        <strong>{stage.title} · {stage.basisPoints / 100}% · {money(stage.amountPaise)}</strong>
        <p>{stage.trigger} · {stage.description}</p>
      </li>)}</ol>
      <p>Payment due within {days(preview.terms.paymentDueWorkingDays)} of each milestone.</p>
    </details>}
  </>;
}

export function EstimateProposalTerms({ estimate, editable, needsSave, pricesPending, onSaved }: Props) {
  const preview = estimate.proposalPreview;
  const terms = preview?.terms;
  const issued = ["sent_to_client", "client_approved"].includes(estimate.status);
  if (needsSave && !issued) return <p className="estimate-terms">Save the current estimate to review its scope, schedule and validity.</p>;
  const canConfirm = editable && !issued && Boolean(estimate.version) && estimate.lineItems.some(line =>
    line.included && (line.source !== "configuration" || line.clientVisible !== false));
  if (!preview && !canConfirm) return null;
  return <section className="proposal-terms" aria-label="Proposal terms">
    <h3>Scope and schedule</h3>
    {canConfirm && <ScopeForm key={`${estimate.id}:${estimate.version}`} estimate={estimate} onSaved={onSaved} />}
    {terms && preview && <>
      <h4>{issued ? "Issued terms" : "Saved draft terms"}</h4>
      <p>{issued ? "Issued" : "Provisional issue date"} {calendar.format(new Date(preview.issuedAt))} · Valid until {calendar.format(new Date(preview.validUntil))} ({terms.validityDays} calendar days)</p>
      {terms.categories?.length ? <p>Confirmed work · {terms.categories.map(category => categoryLabels[category]).join(", ")}</p> : null}
      <dl>
        {terms.designApplicable !== false && <div><dt>Design</dt><dd>{days(terms.designWorkingDays)}</dd></div>}
        {terms.executionApplicable !== false && <div><dt>Execution</dt><dd>{days(terms.executionWorkingDays)}</dd></div>}
      </dl>
      {pricesPending ? <p>Payment amounts are incomplete until the selected prices are confirmed.</p>
        : <PaymentSchedule estimate={estimate} preview={preview} />}
      {terms.materials.length > 0 && <details><summary>Materials</summary><dl>
        {terms.materials.map(material => <div key={material.area}><dt>{material.area}</dt><dd>{material.specification}</dd></div>)}
      </dl></details>}
      {terms.exclusions.length > 0 && <details><summary>Exclusions</summary>
        {terms.exclusions.map(item => <p key={item.id}><strong>{item.title}</strong> · {item.body}</p>)}
      </details>}
      <details><summary>Work sequence and terms</summary>
        <ol>{terms.workflow.map(step => <li key={step.id}><strong>{step.title} · {step.timing}</strong><p>{step.steps.join(" ")}</p></li>)}</ol>
        {terms.clauses.map(clause => <p key={clause.id}><strong>{clause.title}</strong> · {clause.body}</p>)}
      </details>
    </>}
  </section>;
}
