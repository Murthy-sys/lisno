import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { SuperAdminMilestonePaymentRequests } from "../procurement/SuperAdminMilestonePaymentRequests";
import { PaymentsPanel } from "../procurement/lifecycle/PaymentsPanel";
import "../procurement/lifecycle/lifecycle.css";

export function ProcurementPaymentControls({ projectId }: { projectId: string }) {
  const auth = useAuth();
  const user = auth.user;
  const audience = user?.role === "super_admin" ? "admin" : user?.role === "finance_head" ? "finance" : null;
  if (!user || !audience || !hasFrontendPermission(auth.authorization, audience === "admin" ? "procurement.lifecycle.oversight" : "finance.procurement_payments.manage")) return null;
  const canManage = hasFrontendPermission(auth.authorization, audience === "admin" ? "procurement.lifecycle.admin_manage" : "finance.procurement_payments.manage");
  return <section id="vendor-payments" aria-label="Finance vendor payment controls" className="lc-workspace">
    <SuperAdminMilestonePaymentRequests actorId={user.id} audience={audience} projectId={projectId} canManage={canManage} />
    <PaymentsPanel key={`${user.id}:${projectId}:${audience}`} projectId={projectId} actorId={user.id} audience={audience} disabled={!canManage} />
  </section>;
}
