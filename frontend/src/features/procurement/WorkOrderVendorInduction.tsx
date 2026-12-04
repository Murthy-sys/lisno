import { Link } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import type { WorkOrderVendorInductionState } from "./workOrderVendorInductionApi";
import { ReadState, useLifecycleQuery } from "./lifecycle/LifecycleShared";
import { lifecycleApi } from "./lifecycle/lifecycleApi";

const labels: Record<WorkOrderVendorInductionState["status"], string> = {
  awaiting_vendor: "Awaiting vendor acknowledgement",
  submitted: "Submitted for review",
  approved: "Approved",
  reopened: "Reopened",
  changes_requested: "Changes requested",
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

export function ProjectVendorInduction({ projectId, actorId }: { projectId: string; actorId: string }) {
  const { canRead, canReadDirectory, basePath } = useVendorInductionDestination();
  const summary = useLifecycleQuery({ projectId, actorId }, "summary", () => lifecycleApi(projectId).summary());
  return <div className="lc-panel">
    <p>Review induction against each award in Bidding &amp; awards before issuing its work order.</p>
    <ReadState query={summary}>{data => {
      if (data.projectId !== projectId) return <p role="alert">The project vendor records do not match this project.</p>;
      const appointed = [...new Map(data.source.orders.map(order => [order.vendorId, order.vendorName])).entries()];
      return canRead && appointed.length ? <ul className="lc-history" aria-label="Induction links for issued vendors">
        {appointed.map(([vendorId, vendorName]) => <li key={vendorId}><VendorInductionLink basePath={basePath} vendorId={vendorId} vendorName={vendorName} /></li>)}
      </ul> : null;
    }}</ReadState>
    {canReadDirectory ? <p><Link to={basePath}>Open vendor directory</Link></p> : null}
  </div>;
}
