import { useId } from "react";
import type { VendorPaymentWorkspace } from "./vendorPaymentRequestsApi";
import { VendorExecutionIcon, type VendorExecutionIconName } from "./VendorExecutionIcon";
import { PaymentAmount } from "./VendorAwardPaymentHierarchy";
import { distinctPaymentOrders, paymentPercentages, paymentSummaryCoverage } from "./vendorAwardPaymentPresentation";

function PaymentRing({ value, label }: { value: number; label: string }) {
  return <span className="vendor-award-payments__ring">
    <svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><circle className="vendor-award-payments__ring-track" cx="20" cy="20" r="17" /><circle className="vendor-award-payments__ring-value" cx="20" cy="20" r="17" pathLength="100" strokeDasharray={`${value} 100`} /></svg>
    <span aria-label={`${value}% ${label}`}>{value}%</span>
  </span>;
}

export function VendorAwardPaymentSummary({ data, coverageDescriptionId }: { data: VendorPaymentWorkspace; coverageDescriptionId?: string }) {
  const balanceDescriptionId = useId();
  const orderCount = distinctPaymentOrders(data.orders).length;
  const coverage = paymentSummaryCoverage(data.summary, orderCount);
  const provisional = data.summary.balancePaise === null ? coverage?.balanceAfterKnownPaymentsPaise : null;
  const percentages = paymentPercentages(data.summary);
  const metrics: { key: string; label: string; value: number | null; icon: VendorExecutionIconName; percentage?: number; descriptionId?: string; note?: string }[] = [
    { key: "awarded", label: "Total awarded", value: data.summary.approvedTotalPaise, icon: "layers" },
    { key: "paid", label: coverage ? "Paid (confirmed)" : "Total paid", value: coverage?.knownPaidPaise ?? data.summary.paidPaise, icon: "payment", percentage: percentages?.paid, descriptionId: coverage ? coverageDescriptionId : undefined },
    { key: "balance", label: provisional != null ? "Balance (provisional)" : "Total balance", value: provisional ?? data.summary.balancePaise, icon: "clock", percentage: percentages?.balance,
      descriptionId: provisional != null ? balanceDescriptionId : undefined,
      note: provisional == null ? undefined : provisional < 0 ? "Confirmed payments exceed awarded total; reconciliation required." : "Based on confirmed payments; pending review." },
    { key: "orders", label: "Work orders", value: orderCount, icon: "package" }
  ];
  return <dl className="vendor-award-payments__totals" aria-label="Awarded payment summary">
    {metrics.map(metric => <div key={metric.key} className={`vendor-award-payments__metric vendor-award-payments__metric--${metric.key}${metric.percentage != null ? " vendor-award-payments__metric--percentage" : ""}`}>
      <dt><span className="vendor-award-payments__metric-icon"><VendorExecutionIcon name={metric.icon} /></span>{metric.label}</dt>
      <dd aria-describedby={metric.descriptionId}>{metric.key === "orders" ? metric.value : <PaymentAmount value={metric.value} />}{metric.percentage != null ? <PaymentRing value={metric.percentage} label={metric.key === "paid" ? "paid" : "balance"} /> : null}{metric.note ? <span id={metric.descriptionId} className="vendor-award-payments__metric-note">{metric.note}</span> : null}</dd>
    </div>)}
  </dl>;
}
