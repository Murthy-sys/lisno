import { VendorExecutionIcon } from "./VendorExecutionIcon";
import { VendorPaymentChecks } from "./VendorPaymentChecks";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { PageState } from "../../components/ui/PageState";
import { VendorExecutionWorkspace } from "../execution/ExecutionWorkspace";
import { Navigate, useSearchParams } from "react-router-dom";
import "./vendorWork.css";

export function VendorWorkPage() {
  const auth = useAuth();
  const [params] = useSearchParams();
  const canReadPayments = hasFrontendPermission(auth.authorization, "vendor.payments.read");
  const canRead = hasFrontendPermission(auth.authorization, "procurement.vendor_work.read");
  const legacyProject = params.get("pm");
  if (canRead && auth.user?.role === "vendor" && params.has("pm") && !params.get("assignment")) {
    return <Navigate replace to={legacyProject && legacyProject !== "1" ? `/vendor/projects/${encodeURIComponent(legacyProject)}` : "/vendor/projects"} />;
  }
  return <section className="vendor-work" aria-label="Execution & Work Summary">
    {canRead ? <VendorExecutionWorkspace /> : <PageState state="error" message="You do not have permission to view vendor work." />}
    {canReadPayments ? <details className="vendor-work__secondary vendor-payments-disclosure"><summary><VendorExecutionIcon name="chevron" className="vendor-payments-disclosure__chevron" /><span className="vendor-payments-disclosure__icon"><VendorExecutionIcon name="payment" /></span><span>Payments</span><VendorExecutionIcon name="chevron" className="vendor-payments-disclosure__end" /></summary><VendorPaymentChecks /></details> : null}
  </section>;
}
