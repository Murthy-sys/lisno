import { useEffect, useRef, useState, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { Drawer } from "../../components/ui/Drawer";
import type { CustomCostingDecisionContext, CustomCostingHistoryItem, CustomCostingHistoryQuery, CustomCostingHistoryRevision } from "../../../../shared/estimation/estimateCustomCosting";
import { customCostingActor, customCostingKeys, customCostingPageSize, getCustomCostingHistory } from "../leads/customCostingApi";
import "../leads/customCosting.css";

const money = (paise: number | null | undefined, missing = "Not recorded") => paise == null ? missing : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
const modeNames = { sub_vendor: "Sub-Vendor", pmc: "PMC", in_house: "In-house" } as const;
type ActionFilter = NonNullable<CustomCostingHistoryQuery["action"]> | "";
const historyAccessDenied = (error: unknown) => error instanceof ApiError && [401, 403].includes(error.status);

function lineAmountLabel(context: CustomCostingDecisionContext | null) {
  if (!context?.pricingMode) return "Recorded line amount before GST";
  return context.pricingMode === "pmc" ? "Vendor payable before GST" : "Client line amount before GST";
}

export function DesignerCostApprovalHistoryPage() {
  const auth = useAuth();
  if (auth.user?.role !== "designer" || !hasFrontendPermission(auth.authorization ?? null, "design.custom_costing.read")) {
    return <section className="custom-costing custom-costing-page"><h1>Cost approval history</h1><p>Your current access does not allow Cost approval history.</p></section>;
  }
  const actor = customCostingActor(auth);
  return <CostApprovalHistory key={actor} actor={actor} />;
}

function CostApprovalHistory({ actor }: { actor: string }) {
  const [action, setAction] = useState<ActionFilter>("");
  const [offset, setOffset] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedTrigger = useRef<HTMLButtonElement>(null);
  const history = useQuery({ queryKey: customCostingKeys.history(actor, offset, action), queryFn: () => getCustomCostingHistory(offset, action || undefined), retry: false });
  const denied = historyAccessDenied(history.error);
  const data = denied ? undefined : history.data;
  const selected = selectedId ? data?.items.find(item => item.id === selectedId) ?? null : null;
  useEffect(() => {
    if (data && selectedId && !selected) setSelectedId(null);
  }, [data, selected, selectedId]);
  return <section className="custom-costing custom-costing-page cost-approval-history" aria-labelledby="cost-approval-history-title">
    <h1 id="cost-approval-history-title">Cost approval history</h1>
    <p>Your recorded Custom item decisions and prices before GST.</p>
    {denied ? <p role="alert">Your current access does not allow Cost approval history.</p> : <>
      <label className="cost-approval-history__filter">Show items<select value={action} onChange={event => { setSelectedId(null); setAction(event.target.value as ActionFilter); setOffset(0); }}>
        <option value="">All items</option><option value="approved">Latest approved</option><option value="changes_requested">Latest changes requested</option>
      </select></label>
      {history.isPending ? <p role="status">Loading cost approval history…</p> : null}
      {history.isError ? <div role="alert"><p>Cost approval history could not be refreshed.{data ? " Previously loaded decisions are shown." : ""}</p><Button variant="secondary" disabled={history.isFetching} onClick={() => void history.refetch()}>Retry cost approval history</Button></div> : null}
      {data ? <>
        <p role="status">{data.pagination.total === 0 ? "No Custom items in this view." : `${data.pagination.total} Custom ${data.pagination.total === 1 ? "item" : "items"}`}</p>
        {data.items.length ? <HistoryTable items={data.items} onSelect={(itemId, trigger) => { selectedTrigger.current = trigger; setSelectedId(itemId); }} /> : null}
        {offset > 0 || data.pagination.hasMore ? <nav className="custom-costing__actions" aria-label="Cost approval history pages">
          <Button variant="secondary" disabled={history.isFetching || offset === 0} onClick={() => { setSelectedId(null); setOffset(Math.max(0, offset - customCostingPageSize)); }}>Previous items</Button>
          <Button variant="secondary" disabled={history.isFetching || !data.pagination.hasMore} onClick={() => { setSelectedId(null); setOffset(offset + customCostingPageSize); }}>Next items</Button>
        </nav> : null}
      </> : null}
    </>}
    {selected ? <HistoryPanel item={selected} triggerRef={selectedTrigger} onClose={() => setSelectedId(null)} /> : null}
  </section>;
}

function itemName(item: CustomCostingHistoryItem) { return item.context?.itemName ?? "Item name not recorded"; }
function itemLocation(item: CustomCostingHistoryItem) { return `${item.context?.projectName ?? "Project name not recorded"} · ${item.context?.roomName ?? "Room not recorded"}`; }
function newestRevisions(item: CustomCostingHistoryItem) { return [...item.revisions].sort((left, right) => Date.parse(right.occurredAt) - Date.parse(left.occurredAt)); }
function latestApproved(item: CustomCostingHistoryItem) { return newestRevisions(item).find(revision => revision.action === "approved") ?? null; }

function HistoryTable({ items, onSelect }: { items: CustomCostingHistoryItem[]; onSelect: (itemId: string, trigger: HTMLButtonElement) => void }) {
  return <div className="cost-approval-history__table-region" role="region" aria-label="Custom item cost approval history" tabIndex={0}>
    <table className="cost-approval-history__table">
      <thead><tr><th scope="col">Item</th><th scope="col">Project / room</th><th scope="col">Latest status</th><th scope="col">Latest activity</th><th scope="col">Latest approved amount</th></tr></thead>
      <tbody>{items.map(item => {
        const context = item.context;
        const approved = latestApproved(item);
        const label = itemName(item);
        return <tr key={item.id}>
          <th scope="row"><button type="button" className="cost-approval-history__row-button" aria-label={`View cost history for ${label}`} onClick={event => onSelect(item.id, event.currentTarget)}>
            <span>{label}</span>{context?.itemNameProvenance === "recovered_current" ? <small>Current item name</small> : null}
          </button></th>
          <td><span>{context?.projectName ?? "Project name not recorded"}</span><small>{context?.roomName ?? "Room not recorded"}{context?.roomNameProvenance === "recovered_current" ? " · current room name" : ""}</small></td>
          <td>{item.latestDecision.action === "approved" ? "Approved" : "Changes requested"}</td>
          <td><time dateTime={item.latestDecision.occurredAt}>{new Date(item.latestDecision.occurredAt).toLocaleString()}</time></td>
          <td>{approved ? money(approved.selling?.amountPaise) : "Not approved"}</td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

function HistoryPanel({ item, triggerRef, onClose }: { item: CustomCostingHistoryItem; triggerRef: RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const approved = latestApproved(item);
  const remaining = newestRevisions(item).filter(revision => revision.id !== approved?.id);
  return <Drawer id={`cost-history-${item.id}`} open variant="contextual" side="right" width="wide" className="cost-approval-history-panel"
    eyebrow="Custom item cost history" title={itemName(item)} description={itemLocation(item)} returnFocusRef={triggerRef} onClose={onClose}>
    <section className="cost-approval-history-panel__latest" aria-labelledby={`cost-history-${item.id}-approved`}>
      <h3 id={`cost-history-${item.id}-approved`}>Latest approved cost</h3>
      {approved ? <>
        <p className="cost-approval-history-panel__decision-meta"><strong>Approved</strong><time dateTime={approved.occurredAt}>{new Date(approved.occurredAt).toLocaleString()}</time></p>
        <RevisionEvidence revision={approved} />
      </> : <p>No approved cost recorded.</p>}
    </section>
    <section className="cost-approval-history-panel__history" aria-labelledby={`cost-history-${item.id}-revisions`}>
      <h3 id={`cost-history-${item.id}-revisions`}>Revision history</h3>
      {remaining.length ? <ol className="cost-approval-history__revisions">{remaining.map(revision => <li key={revision.id}><RevisionDecision revision={revision} /></li>)}</ol> : <p>No other revisions.</p>}
    </section>
  </Drawer>;
}

function RevisionDecision({ revision }: { revision: CustomCostingHistoryRevision }) {
  const label = revision.action === "approved" ? "Approved" : "Changes requested";
  return <details className="ui-expansion-panel cost-approval-history__revision">
    <summary className="ui-expansion-trigger"><span><strong>{label}</strong>{revision.repeatedApproval ? <span>Repeated approval</span> : null}{revision.note ? <span>{revision.note}</span> : null}</span><time dateTime={revision.occurredAt}>{new Date(revision.occurredAt).toLocaleString()}</time></summary>
    <RevisionEvidence revision={revision} showNote={false} />
  </details>;
}

function RevisionEvidence({ revision, showNote = true }: { revision: CustomCostingHistoryRevision; showNote?: boolean }) {
  const context = revision.context;
  const missingAmount = revision.action === "changes_requested" ? "Not approved" : "Not recorded";
  const unitLabel = context?.unit ? `per ${context.unit}, before GST` : "before GST; unit not recorded";
  return <div className="cost-approval-history__evidence">
    <dl>
      <div><dt>Quantity</dt><dd>{context?.quantity ?? "Not recorded"}</dd></div>
      <div><dt>Unit</dt><dd>{context?.unit ?? "Not recorded"}</dd></div>
      <div><dt>Pricing mode</dt><dd>{context?.pricingMode ? modeNames[context.pricingMode] : "Not recorded"}</dd></div>
      <div><dt>Tier</dt><dd>{context?.modeTier ?? "Not recorded"}</dd></div>
      <div><dt>Designer</dt><dd>{revision.designer.name}</dd></div>
    </dl>
    {showNote && revision.note ? <p><strong>Review note:</strong> {revision.note}</p> : null}
    <h4>Recorded base costs</h4>
    {revision.costs?.kind === "unit" ? <dl><div><dt>Base cost ({unitLabel})</dt><dd>{money(revision.costs.baseCostPaise)}</dd></div></dl> : revision.costs?.kind === "components" ? <ul className="cost-approval-history__components">{revision.costs.components.map(component => <li key={component.componentId}>
      <h5>{context?.components.find(row => row.id === component.componentId)?.name ?? "Component name not recorded"}</h5>
      <dl><div><dt>Labour base cost ({unitLabel})</dt><dd>{money(component.laborCostPaise)}</dd></div><div><dt>Material base cost ({unitLabel})</dt><dd>{money(component.materialCostPaise)}</dd></div></dl>
    </li>)}</ul> : <p>Base costs not recorded.</p>}
    <h4>Recorded amounts before GST</h4>
    <dl>
      {context?.pricingMode !== "in_house" ? <div><dt>{context?.pricingMode === "pmc" ? "Vendor unit rate before GST" : context?.pricingMode ? "Client unit selling rate before GST" : "Recorded unit amount before GST"}</dt><dd>{money(revision.selling?.ratePaise, missingAmount)}</dd></div> : null}
      <div><dt>{lineAmountLabel(context)}</dt><dd>{money(revision.selling?.amountPaise, missingAmount)}</dd></div>
      {context?.pricingMode === "pmc" || revision.selling?.pmcMarginAmountPaise != null ? <div><dt>Lisno PMC charge before GST</dt><dd>{money(revision.selling?.pmcMarginAmountPaise, missingAmount)}</dd></div> : null}
    </dl>
    {revision.selling?.components.length ? <ul className="cost-approval-history__components">{revision.selling.components.map(component => <li key={component.id}>
      <h5>{component.name ?? context?.components.find(row => row.id === component.id)?.name ?? "Component name not recorded"}</h5>
      <dl><div><dt>Labour selling amount</dt><dd>{money(component.laborSellingPaise)}</dd></div><div><dt>Material selling amount</dt><dd>{money(component.materialSellingPaise)}</dd></div><div><dt>Component selling amount</dt><dd>{money(component.totalPaise)}</dd></div></dl>
    </li>)}</ul> : null}
  </div>;
}
