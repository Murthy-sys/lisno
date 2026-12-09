import { useProcurementMainLine } from "./ProcurementMainLineContext";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { VendorInductionStaffDetail } from "../../../../shared/knowledge/vendorInduction";
import { getVendorInduction, vendorInductionKeys } from "./vendorInductionApi";
import { procurementError } from "./procurementPresentation";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import type { WorkOrderVendorInductionState } from "./workOrderVendorInductionApi";

const labels: Record<WorkOrderVendorInductionState["status"], string> = {
  awaiting_vendor: "Awaiting vendor acknowledgement",
  submitted: "Submitted for review",
  approved: "Approved",
  reopened: "Reopened",
  changes_requested: "Changes requested",
  rejected: "Rejected",
  unavailable: "Induction status unavailable"
};
const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

function InductionTime({ value, label }: { value: string | null; label: string }) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return <small>{label} <time dateTime={value}>{dateTime.format(date)}</time></small>;
}

function useVendorInductionDestination() {
  const { user, authorization } = useAuth();
  const canRead = (user?.role === "procurement" || user?.role === "super_admin")
    && hasFrontendPermission(authorization, "procurement.vendor_induction.read")
    && hasFrontendPermission(authorization, "procurement.vendor_kpi.read");
  const basePath = user?.role === "super_admin" ? "/admin/procurement/vendors" : "/procurement/vendors";
  return { canRead, basePath, canReadDirectory: hasFrontendPermission(authorization, "procurement.vendor_directory.read") };
}

function VendorInductionLink({ basePath, vendorId, vendorName }: { basePath: string; vendorId: string; vendorName: string }) {
  return <Link to={`${basePath}/${encodeURIComponent(vendorId)}?section=induction`}>{`Open induction for ${vendorName}`}</Link>;
}

export function WorkOrderVendorInduction({ vendors }: { vendors: readonly WorkOrderVendorInductionState[] }) {
  const { canRead, basePath } = useVendorInductionDestination();
  return <section aria-label="Vendor induction for work-order release">
    <h4>Vendor induction</h4>
    <ul className="lc-history">
      {vendors.map(vendor => <li key={vendor.vendorId}>
        <strong>{vendor.vendorName}</strong>
        <span>{labels[vendor.status]}</span>
        <InductionTime value={vendor.submittedAt} label="Submitted" />
        <InductionTime value={vendor.reviewedAt} label="Reviewed" />
        {canRead ? <VendorInductionLink basePath={basePath} vendorId={vendor.vendorId} vendorName={vendor.vendorName} /> : null}
      </li>)}
    </ul>
  </section>;
}

interface BiddingInductionSelection {
  projectId: string;
  basketId: string;
  enquiryId: string;
  vendorId: string;
  vendorName: string;
}
const BiddingInductionContext = createContext<{
  selection: BiddingInductionSelection | null;
  setSelection: React.Dispatch<React.SetStateAction<BiddingInductionSelection | null>>;
} | null>(null);

export function BiddingInductionProvider({ children }: { children: ReactNode }) {
  const [selection, setSelection] = useState<BiddingInductionSelection | null>(null);
  return <BiddingInductionContext.Provider value={{ selection, setSelection }}>{children}</BiddingInductionContext.Provider>;
}

// Selection is owned by the mounted enquiry, rather than persisted across projects or baskets.
export function useBiddingInductionSelection(selection: BiddingInductionSelection | null) {
  const setSelection = useContext(BiddingInductionContext)?.setSelection;
  const { projectId, basketId, enquiryId, vendorId, vendorName } = selection ?? {};
  useEffect(() => {
    if (!setSelection) return;
    const current = projectId && basketId && enquiryId && vendorId && vendorName
      ? { projectId, basketId, enquiryId, vendorId, vendorName } : null;
    setSelection(current);
    return () => setSelection(previous => previous === current ? null : previous);
  }, [setSelection, projectId, basketId, enquiryId, vendorId, vendorName]);
}

function inductionLabel(detail: VendorInductionStaffDetail): string {
  if (detail.activation.gates.inductionApproved && detail.review?.decision === "approved"
    && detail.review.submissionId === detail.submission?.id
    && detail.submission.questionnaire.vendorType === detail.vendor.vendorType) return "Approved";
  if (detail.requestEligibility === "awaiting_review") return "Submitted for review";
  const requestAfterReview = detail.request && (!detail.review ||
    Date.parse(detail.request.requestedAt) > Date.parse(detail.review.reviewedAt));
  if (requestAfterReview || !detail.review) {
    if (detail.request?.status === "sent") return "Awaiting vendor acknowledgement";
    if (detail.request?.status === "pending") return "Sending induction request";
    if (detail.request?.status === "failed") return "Induction request delivery failed";
    if (detail.request?.status === "expired") return "Induction link expired";
  }
  if (detail.review?.decision === "reopened") return "Reopened";
  if (detail.review?.submissionId === detail.submission?.id) {
    if (detail.review?.decision === "changes_requested") return "Changes requested";
    if (detail.review?.decision === "rejected") return "Rejected";
  }
  return detail.request ? "Induction not approved" : "Induction not requested";
}

export function ProjectVendorInduction({ projectId, actorId }: { projectId: string; actorId: string }) {
  const context = useProcurementMainLine();
  const selection = useContext(BiddingInductionContext)?.selection;
  if (context) {
    if (!context.selected) return <p>Select a Main Line item to view its linked vendor induction.</p>;
    if (context.stale) return <p role="status">Refreshing vendor links for this Main Line…</p>;
    const linked = context.summary?.source.items.filter(item => item.scopeId === context.selected!.id) ?? [];
    const vendorIds = [...new Set(linked.map(item => item.vendorId))];
    if (!vendorIds.length) return <p>No issued vendor order is linked to this Main Line item yet.</p>;
    return <div>{vendorIds.map(vendorId => {
      const items = linked.filter(item => item.vendorId === vendorId);
      const orders = context.summary?.source.orders.filter(order => items.some(item => item.orderId === order.id)) ?? [];
      return <section key={`${context.selected!.id}:${vendorId}`}><p>Shared vendor induction · Linked orders: {orders.map(order => order.orderNumber).join(", ")}</p>
        <VendorInductionStatus actorId={actorId} vendorId={vendorId} vendorName={items[0]!.vendorName} />
      </section>;
    })}</div>;
  }
  const selected = selection?.projectId === projectId ? selection : null;
  return selected ? <VendorInductionStatus actorId={actorId} vendorId={selected.vendorId} vendorName={selected.vendorName} /> : <p>Select a vendor in Bidding &amp; awards to view their induction status.</p>;
}

function VendorInductionStatus({ actorId, vendorId, vendorName }: { actorId: string; vendorId: string; vendorName: string }) {
  const { canRead, basePath } = useVendorInductionDestination();
  const query = useQuery({ queryKey: vendorInductionKeys.detail(actorId, vendorId),
    queryFn: ({ signal }) => getVendorInduction(vendorId, signal), enabled: canRead && Boolean(vendorId && actorId),
    gcTime: 0, refetchOnMount: "always", refetchOnWindowFocus: "always" });
  if (!canRead) return <p>You do not have permission to view vendor induction.</p>;
  const detail = query.data?.vendor.id === vendorId ? query.data : null;
  return <div className="lc-panel" aria-label="Selected vendor induction" aria-busy={query.isFetching}>
    <div className="procurement-basket__section-head">
      <div><strong>{vendorName}</strong>
        {query.isFetching || query.isPending ? <p role="status">Loading induction status…</p>
          : query.isError ? <p role="alert">{procurementError(query.error, "Induction status could not be loaded.")}</p>
          : !detail ? <p role="alert">Induction records do not match the selected vendor.</p>
          : <p role="status">{inductionLabel(detail)}</p>}
      </div>
      <button type="button" disabled={query.isFetching} onClick={() => void query.refetch()}>Refresh induction status</button>
    </div>
    <VendorInductionLink basePath={basePath} vendorId={vendorId} vendorName={vendorName} />
  </div>;
}
