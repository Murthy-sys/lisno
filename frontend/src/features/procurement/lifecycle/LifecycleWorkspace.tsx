import { useProcurementMainLine, useLifecycleDraftReset } from "../ProcurementMainLineContext";
import { SidebarIcon } from "../../../components/layout/SidebarIcon";
import { DesignSignoffNotice, designSignoffAllowed } from "../../workflow/DesignSignoffSection";
import { useEffect, useRef, useState, type ReactNode, type KeyboardEvent } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { lifecycleApi, type LifecycleTab } from "./lifecycleApi";
import { lifecycleDenied, lifecycleTabLabels, ReadState, useLifecycleQuery, type LifecyclePanelProps } from "./LifecycleShared";
import { PaymentsPanel } from "./PaymentsPanel";
import { ProgressPanel } from "./ProgressPanel";
import { InspectionsPanel } from "./InspectionsPanel";
import { HandoverPanel } from "./HandoverPanel";
import { SignoffPanel } from "./SignoffPanel";
import "./lifecycle.css";

const adminTabs: LifecycleTab[] = ["vendors", "payments", "progress", "handover", "signoff"];
const procurementTabs: LifecycleTab[] = ["vendors", "payments", "handover"];

export function LifecycleDisclosure({ title, subtitle, initialOpen = false, revealKey, defer = false, className, icon, children }: {
  title: string; subtitle?: string; initialOpen?: boolean; revealKey?: string; defer?: boolean; className?: string; icon?: ReactNode; children: ReactNode;
}) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const [opened, setOpened] = useState(initialOpen || Boolean(revealKey));
  useEffect(() => {
    if (revealKey && disclosure.current) {
      disclosure.current.open = true;
      setOpened(true);
    }
  }, [revealKey]);
  return <details ref={disclosure} className={["ui-expansion-panel lc-stage-disclosure", className].filter(Boolean).join(" ")} open={initialOpen}
    onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
    <summary className="ui-expansion-trigger">{icon ? <span className="procurement-section-icon" aria-hidden="true">{icon}</span> : null}{subtitle ? <span className="procurement-disclosure-heading"><span>{title}</span><span className="procurement-disclosure-subtitle">{subtitle}</span></span> : title}</summary>
    {!defer || opened ? <div className="lc-disclosure__content">{children}</div> : null}
  </details>;
}

export function LifecycleWorkspace({ children, induction, pmcPayments, scheduleDisabled, ...props }: LifecyclePanelProps & {
  children?: ReactNode; induction?: ReactNode; pmcPayments?: ReactNode; scheduleDisabled?: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const mainLine = useProcurementMainLine();
  const resetVersion = useLifecycleDraftReset();
  const scope = mainLine?.selected;
  const itemReady = !mainLine || Boolean(scope);
  const itemLabel = scope ? `${scope.itemName} · ${scope.roomName}` : undefined;
  const itemKey = `${scope?.id ?? "project"}:${resetVersion}`;
  const location = useLocation();
  const admin = props.audience === "admin";
  const tabs = admin ? adminTabs : procurementTabs;
  const requested = params.get("tab") ?? (location.hash === "#pmc-payments" ? "payments" : null);
  const progressLink = !admin && requested === "progress";
  const signoffLink = !admin && requested === "signoff";
  const active = progressLink ? "vendors" : signoffLink ? "handover" :
    tabs.find(tab => tab === requested) ?? "vendors";
  const visited = useRef(new Set<LifecycleTab>(["vendors"])); visited.current.add(active);
  const query = useLifecycleQuery(props, "summary", () => lifecycleApi(props.projectId, props.audience).summary());
  const visibleSummary = lifecycleDenied(query.error) ? undefined : query.data;
  const strip = useRef<HTMLElement>(null);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  useEffect(() => {
    const viewport = strip.current;
    const selected = buttons.current[tabs.indexOf(active)];
    if (!viewport || !selected) return;
    function revealSelectedTab() {
      if (!viewport || !selected) return;
      const bounds = viewport.getBoundingClientRect();
      const tabBounds = selected.getBoundingClientRect();
      if (tabBounds.left < bounds.left) viewport.scrollLeft += tabBounds.left - bounds.left;
      else if (tabBounds.right > bounds.right) viewport.scrollLeft += tabBounds.right - bounds.right;
    }
    revealSelectedTab();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(revealSelectedTab);
    observer.observe(viewport);
    if (viewport.firstElementChild) observer.observe(viewport.firstElementChild);
    return () => observer.disconnect();
  }, [active, tabs]);
  function choose(tab: LifecycleTab) { setParams(current => { const next = new URLSearchParams(current); next.set("tab", tab); next.delete("entity"); return next; }, { state: { preserveFocus: true } }); }
  function keydown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : null;
    if (next === null) return; event.preventDefault(); choose(tabs[next]!); buttons.current[next]?.focus();
  }
  return <div className="lc-workspace"><nav ref={strip} className="lc-tab-scroll" aria-label="Project procurement stages"><div className="lc-tabs" role="tablist" aria-label="Project procurement lifecycle">{tabs.map((tab, index) => {
    const attention = visibleSummary?.attention;
    const vendorBlockers = visibleSummary?.blockers.filter(blocker => blocker.tab === "vendors").length ?? 0;
    const count = tab === "payments" ? attention?.overduePayments : tab === "progress" ? attention?.progressActions : tab === "handover" ? (attention?.handoverActions ?? 0) + (admin ? 0 : attention?.signoffBlockers ?? 0) : tab === "signoff" ? attention?.signoffBlockers : vendorBlockers + (admin ? 0 : attention?.progressActions ?? 0);
    const label = !admin && tab === "handover" ? "Quality, Delivery, Handover & Project Sign-off" :
      !admin && tab === "vendors" ? "Bids & Vendor Appointments" : lifecycleTabLabels[tab];
    return <button key={tab} ref={element => { buttons.current[index] = element; }} id={`lc-tab-${tab}`} role="tab" type="button" aria-selected={active === tab} aria-controls={`lc-panel-${tab}`} tabIndex={active === tab ? 0 : -1} onClick={() => choose(tab)} onKeyDown={event => keydown(event, index)}>{!admin ? <span className="procurement-tab-icon"><SidebarIcon destination="" name={tab === "vendors" ? "procurement-vendors" : tab === "payments" ? "finance" : "access"} /></span> : null}{label}{count != null && count > 0 ? <span className="lc-tab-count" aria-label={tab === "payments" ? `${count} overdue payment${count === 1 ? "" : "s"}` : `${count} action${count === 1 ? "" : "s"} needed`}>{count}</span> : null}</button>;
  })}</div></nav>
    {visibleSummary ? <DesignSignoffNotice projectId={props.projectId} view={visibleSummary.designSignoff} /> : null}
    {visibleSummary?.availability === "legacy_completed" ? <p className="lc-message">This project was completed before lifecycle tracking. Its original closeout is retained; earlier inspections and payments have not been invented.</p> : null}
    {tabs.map(tab => <section key={tab} id={`lc-panel-${tab}`} role="tabpanel" aria-labelledby={`lc-tab-${tab}`} hidden={active !== tab} tabIndex={0}>
      {tab === "payments" && visited.current.has(tab) && !admin ? pmcPayments : null}
      {tab === "vendors" ? admin ? children : <LifecycleDisclosure title="Bidding & awards" subtitle="Review approved scope, invite vendors, compare bids and award work." className="procurement-bidding-panel" icon={<SidebarIcon destination="" name="procurement-vendors" />} initialOpen revealKey={progressLink ? location.key : undefined}>
        {children}
        <LifecycleDisclosure title="Vendor induction" subtitle={itemLabel} className="procurement-bidding-disclosure" icon={<SidebarIcon destination="" name="people" />}>{induction ?? <p>Vendor induction is checked before work-order release.</p>}</LifecycleDisclosure>
        <ReadState query={query}>{(summary, stale) => {
          const panelProps = { ...props, scopeId: scope?.id, disabled: props.disabled || stale || mainLine?.stale || !designSignoffAllowed(summary.designSignoff, props.projectId) };
          const itemSummary = scope ? { ...summary, source: { ...summary.source, items: summary.source.items.filter(item => item.scopeId === scope.id), orders: summary.source.orders.filter(order => summary.source.items.some(item => item.scopeId === scope.id && item.orderId === order.id)) } } : summary;
          return <>
            <LifecycleDisclosure title="Inspection schedule and visits" subtitle={itemLabel} className="procurement-bidding-disclosure" icon={<SidebarIcon destination="" name="access" />} defer revealKey={progressLink && active === tab ? location.key : undefined}>
              {itemReady ? <InspectionsPanel key={itemKey} {...panelProps} summary={itemSummary} scheduleDisabled={scheduleDisabled || stale || mainLine?.stale} /> : <p>Select a Main Line item to view its inspection schedule and visits.</p>}
            </LifecycleDisclosure>
            <LifecycleDisclosure title="Work updates" subtitle={itemLabel} className="procurement-bidding-disclosure" icon={<SidebarIcon destination="" name="projects" />} defer revealKey={progressLink && active === tab ? location.key : undefined}>
              {itemReady ? <ProgressPanel key={itemKey} {...panelProps} summary={itemSummary} workOnly /> : <p>Select a Main Line item to view its work updates.</p>}
            </LifecycleDisclosure>
            {mainLine ? <LifecycleDisclosure title="Project controls and legacy history" subtitle="Whole-project review policy, inspection plan and legacy schedules" defer>
              <ProgressPanel key={`project:${resetVersion}`} {...props} summary={summary} disabled={panelProps.disabled} />
              <LifecycleDisclosure title="Project inspection schedules and history" subtitle="Legacy project schedule and saved visits across Main Lines, including archived scopes" defer><InspectionsPanel key={`legacy:${resetVersion}`} {...props} summary={summary} scheduleDisabled={scheduleDisabled || stale} /></LifecycleDisclosure>
            </LifecycleDisclosure> : null}
          </>;
        }}</ReadState>
      </LifecycleDisclosure> : visited.current.has(tab) ? <ReadState query={query}>{(summary, stale) => {
        const panelProps = { ...props, scopeId: scope?.id, disabled: props.disabled || stale || mainLine?.stale || !designSignoffAllowed(summary.designSignoff, props.projectId) };
          const itemSummary = scope ? { ...summary, source: { ...summary.source, items: summary.source.items.filter(item => item.scopeId === scope.id), orders: summary.source.orders.filter(order => summary.source.items.some(item => item.scopeId === scope.id && item.orderId === order.id)) } } : summary;
        if (tab === "payments") {
          const payments = <PaymentsPanel key={`project:${resetVersion}`} projectId={props.projectId} actorId={props.actorId} audience={props.audience ?? "procurement"} disabled={panelProps.disabled} />;
          return admin ? payments : <LifecycleDisclosure title="Vendor payment records" subtitle="Project and order-level payments" initialOpen>{payments}</LifecycleDisclosure>;
        }
        if (tab === "progress" && admin && params.get("inspectionScope")) {
          const inspectionScope = summary.source.itemScopes?.find(item => item.id === params.get("inspectionScope"));
          if (!inspectionScope) return <p role="alert">This Main Line inspection is no longer available. Open the project history to review archived work.</p>;
          const inspectionSummary = { ...summary, source: { ...summary.source, itemScopes: [inspectionScope], items: summary.source.items.filter(item => item.scopeId === inspectionScope.id), orders: [] } };
          return <><h3>{inspectionScope.itemName} · {inspectionScope.roomName}</h3><InspectionsPanel key={inspectionScope.id} {...panelProps} scopeId={inspectionScope.id} summary={inspectionSummary} scheduleDisabled /></>;
        }
        if (tab === "progress") return <ProgressPanel {...panelProps} summary={summary} />;
        if (tab === "handover") return admin ? <HandoverPanel {...panelProps} summary={summary} /> : <div className="lc-disclosures">
          <LifecycleDisclosure title="Quality, delivery & handover" subtitle={itemLabel} initialOpen={!signoffLink}>{itemReady ? <HandoverPanel key={itemKey} {...panelProps} summary={itemSummary} /> : <p>Select a Main Line item to view its quality and delivery records.</p>}</LifecycleDisclosure>
          {mainLine ? <LifecycleDisclosure title="Project handover controls" subtitle="Whole-project checklist submission and reconciliation" defer><HandoverPanel key={`project:${resetVersion}`} {...props} summary={summary} disabled={panelProps.disabled} /></LifecycleDisclosure> : null}
          <LifecycleDisclosure title="Project sign-off" revealKey={signoffLink && active === tab ? location.key : undefined}><SignoffPanel key={`project:${resetVersion}`} {...props} disabled={panelProps.disabled} /></LifecycleDisclosure>
        </div>;
        return <SignoffPanel key={`project:${resetVersion}`} {...props} disabled={panelProps.disabled} />;
      }}</ReadState> : null}
    </section>)}
  </div>;
}
