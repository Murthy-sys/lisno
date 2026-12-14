import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { formatPaise } from "../finance/financeFormat";
import { paymentError } from "./lifecycle/paymentValues";
import { getMilestoneRequests, milestoneRequestKeys, milestoneRequestStatus, type ProcurementMilestonePaymentRequest } from "./milestonePaymentRequestsApi";
import { PurchaseRequestReviewPanel } from "./PurchaseRequestReviewPanel";
import "./purchaseRequestList.css";

export function SuperAdminMilestonePaymentRequests({ actorId, canManage, audience = "admin", projectId }: { actorId: string; canManage: boolean; audience?: "admin" | "finance"; projectId?: string }) {
  const [offset, setOffset] = useState(0); const [limit, setLimit] = useState(10);
  const [searchInput, setSearchInput] = useState(""); const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ProcurementMilestonePaymentRequest["status"] | "">("");
  const [selected, setSelected] = useState<{ projectId: string; requestId: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null); const opener = useRef<HTMLElement | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const filters = { limit, search: search || undefined, status: status || undefined };
  const query = useQuery({ queryKey: milestoneRequestKeys(actorId, audience, projectId, undefined, offset, filters), queryFn: () => getMilestoneRequests(audience, projectId, undefined, offset, filters), retry: false, refetchInterval: 60000 });
  useEffect(() => { debounce.current = setTimeout(() => { setSearch(searchInput.trim()); setOffset(0); }, 300); return () => { if (debounce.current) clearTimeout(debounce.current); }; }, [searchInput]);
  const commitSearch = () => { if (debounce.current) clearTimeout(debounce.current); setSearch(searchInput.trim()); setOffset(0); };
  const reset = () => { if (debounce.current) clearTimeout(debounce.current); setSearchInput(""); setSearch(""); setStatus(""); setOffset(0); };
  const open = (request: ProcurementMilestonePaymentRequest, target: HTMLElement) => {
    if (selected) return; // The modal must be closed through its dirty/busy guard before switching requests.
    opener.current = target; setSelected({ projectId: request.projectId, requestId: request.id });
  };
  const denied = query.error instanceof ApiError && [401,403,404].includes(query.error.status);
  const page = denied ? undefined : query.data;
  return <section className="purchase-request-directory" aria-label={audience === "admin" ? "Super Admin milestone payment approvals" : "Finance purchase requests"}>
    <header className="purchase-request-directory__heading"><div><p className="purchase-request-directory__eyebrow">Procurement</p><h2 ref={heading} tabIndex={-1}>Purchase requests</h2><p>Procurement submits; Super Admin or Finance approves and records payment; vendor acknowledges.</p></div><Button variant="secondary" disabled={query.isFetching} onClick={() => void query.refetch()}>Refresh payment approvals</Button></header>
    <form className="purchase-request-directory__filters" role="search" onSubmit={event => { event.preventDefault(); commitSearch(); }}>
      <label>Search requests<input type="search" maxLength={200} placeholder="Project, vendor or PO number" value={searchInput} onChange={event => setSearchInput(event.target.value)} /></label>
      <label>Status<select value={status} onChange={event => { setStatus(event.target.value as typeof status); setOffset(0); }}><option value="">All statuses</option>{Object.entries(milestoneRequestStatus).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <Button type="button" variant="secondary" onClick={reset}>Reset</Button>
    </form>
    {query.isError ? <div role="alert">{denied ? "Purchase requests are no longer available to your account." : paymentError(query.error)}<Button variant="secondary" onClick={() => void query.refetch()}>Retry purchase requests</Button></div> : null}
    {!page && !query.isError ? <p role="status">Loading purchase requests…</p> : null}
    {page ? <>
      <div className="purchase-request-directory__count" aria-live="polite">{page.total} {page.total === 1 ? "request" : "requests"}{query.isFetching ? " · Refreshing…" : ""}</div>
      {page.items.length ? <div className="purchase-request-directory__table"><table><caption className="payment-visually-hidden">Purchase requests</caption><thead><tr><th scope="col">Project / PO</th><th scope="col">Vendor</th><th scope="col">Milestone</th><th scope="col">Requested</th><th scope="col">Planned date</th><th scope="col">Status</th><th scope="col"><span className="payment-visually-hidden">Details</span></th></tr></thead><tbody>{page.items.map(request => <tr key={request.id} onClick={event => { if (query.isError || query.isFetching || (event.target as HTMLElement).closest("button,a,input,select")) return; const button = event.currentTarget.querySelector<HTMLButtonElement>("button"); if (button) open(request, button); }}>
        <th scope="row" data-label="Project / PO"><strong>{request.projectName}</strong><span>{request.orderNumber}</span></th>
        <td data-label="Vendor">{request.vendorName}</td><td data-label="Milestone"><strong>{request.milestoneName}</strong><span>{request.basisPoints == null ? "Share not recorded" : `${request.basisPoints / 100}%`}</span></td>
        <td data-label="Requested" className="purchase-request-directory__amount">{formatPaise(request.amountPaise)}</td><td data-label="Planned date">{request.dueDate || "Not scheduled"}</td>
        <td data-label="Status"><span className="purchase-request-directory__status">{milestoneRequestStatus[request.status]}</span></td>
        <td className="purchase-request-directory__open"><Button variant="quiet" disabled={query.isError || query.isFetching} aria-label={`Open details for ${request.vendorName}, ${request.projectName}, ${request.milestoneName}, ${request.orderNumber}`} onClick={event => open(request, event.currentTarget)}>Open details</Button></td>
      </tr>)}</tbody></table></div> : <p>{search || status ? "No purchase requests match these filters. Adjust the filters or reset your search." : "No purchase requests are available."}</p>}
      <nav className="purchase-request-directory__pagination" aria-label="Milestone approval pages"><label>Rows per page<select value={limit} onChange={event => { setLimit(Number(event.target.value)); setOffset(0); }}>{[10,25,50].map(size => <option key={size} value={size}>{size}</option>)}</select></label><span>{page.items.length ? `${offset + 1}–${offset + page.items.length}` : "0"} of {page.total}</span><Button variant="secondary" disabled={!offset || query.isFetching} onClick={() => setOffset(Math.max(0, offset-limit))}>Previous approvals</Button><Button variant="secondary" disabled={offset + page.items.length >= page.total || query.isFetching} onClick={() => setOffset(offset+limit)}>Next approvals</Button></nav>
    </> : null}
    {selected ? <PurchaseRequestReviewPanel key={`${actorId}:${selected.projectId}:${selected.requestId}`} actorId={actorId} audience={audience} canManage={canManage && !denied} accessDenied={denied} projectId={selected.projectId} requestId={selected.requestId} onClose={() => setSelected(null)} returnFocusRef={opener} fallbackFocusRef={heading} /> : null}
  </section>;
}
