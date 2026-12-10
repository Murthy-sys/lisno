import { useId, useState, type ReactNode } from "react";
import { Button } from "../../components/ui/Button";
import { Field, Select } from "../../components/ui/Field";
import type { MainLinePaymentGroup, MainLinePaymentSource, ReceiptAllocation, SignoffPayments, SignoffReceipt } from "./designSignoffEvidenceApi";

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const validMoney = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const money = (value: number | null) => validMoney(value) ? currency.format(value / 100) : "Unavailable";
const attributedMoney = (value: number | null) => value === null ? "Not allocated" : money(value);
const allocationKey = (value: ReceiptAllocation) => JSON.stringify([value.estimateId, value.estimateVersion, value.estimateReviewRoundId, value.sourceLineItemKey]);
const validAllocation = (value: ReceiptAllocation) => value && typeof value.estimateId === "string" && Boolean(value.estimateId.trim()) &&
  Number.isSafeInteger(value.estimateVersion) && value.estimateVersion > 0 && typeof value.estimateReviewRoundId === "string" &&
  Boolean(value.estimateReviewRoundId.trim()) && typeof value.sourceLineItemKey === "string" && Boolean(value.sourceLineItemKey.trim());
const validGroup = (group: MainLinePaymentGroup) => group && typeof group.key === "string" && typeof group.mainLineName === "string" &&
  [group.totalPaise, group.allocatedPaidPaise, group.pendingPaise, group.nextPaymentPaise].every(validMoney) &&
  (group.paidPaise === null || validMoney(group.paidPaise)) && (group.balancePaise === null || validMoney(group.balancePaise)) &&
  ["complete", "unallocated"].includes(group.attribution) && Array.isArray(group.sources) && group.sources.every(source =>
    source && validAllocation(source.allocation) && typeof source.roomName === "string" && Array.isArray(source.orders) &&
    [source.totalPaise, source.allocatedPaidPaise, source.pendingPaise, source.eligiblePaise, source.nextPaymentPaise].every(validMoney));

type Renderers = {
  renderForm: (source: MainLinePaymentSource, onError: (message: string) => void) => ReactNode;
  renderReceipt: (receipt: SignoffReceipt) => ReactNode;
};

export function ClientMainLinePayments({ payments, disabled, canSubmit, agreement, renderForm, renderReceipt, amountDetails, onRetry }: {
  payments: SignoffPayments; disabled: boolean; canSubmit: boolean; agreement: ReactNode; amountDetails: ReactNode; onRetry: () => void;
} & Renderers) {
  const projection = payments.mainLinePayments;
  const available = projection?.state === "available" && Array.isArray(projection.groups) && projection.groups.every(validGroup) &&
    validMoney(projection.unallocatedPaidPaise) && validMoney(projection.unallocatedPendingPaise);
  const groups = available ? projection.groups : [];
  const matchedKeys = new Set(groups.flatMap(group => group.sources.map(source => allocationKey(source.allocation))));
  const earlier = payments.items.filter(receipt => !receipt.allocation || !matchedKeys.has(allocationKey(receipt.allocation)));
  const eligibility = payments.eligibility;
  const projectCapacityValid = eligibility?.state === "eligible" && validMoney(eligibility.availableToSubmitPaise) &&
    validMoney(eligibility.awardedEligiblePaise) && eligibility.availableToSubmitPaise <= eligibility.awardedEligiblePaise;
  const awaitingAward = eligibility?.state === "awaiting_award" && eligibility.awardedEligiblePaise === 0 && eligibility.availableToSubmitPaise === 0;
  const unavailable = !available || (!projectCapacityValid && !awaitingAward);
  const unavailableMessage = !available ? "Main Line payment details are unavailable. Retry to load the current payment information."
    : eligibility?.reason || "Awarded payment eligibility is unavailable. Retry to load the current payment information.";
  return <section className="signoff-evidence client-main-line-payments" aria-label="Payment details">
    <dl className="client-main-line-payments__summary">
      <div><dt>Total to Lisno</dt><dd>{money(payments.totalPaise)}</dd></div>
      <div><dt>Balance to Lisno</dt><dd>{money(payments.outstandingPaise)}</dd></div>
    </dl>
    {payments.pendingPaise > 0 ? <p>Awaiting verification: <strong>{money(payments.pendingPaise)}</strong></p> : null}
    {unavailable ? <div className="client-main-line-payments__status" role="status">
      <p>{unavailableMessage}</p>
      <Button variant="secondary" size="compact" disabled={disabled} onClick={onRetry}>Retry payment details</Button>
    </div> : awaitingAward ? <p role="status">Payments become available after a work order is awarded.</p> : null}
    {available && projection.unallocatedPaidPaise > 0 ? <p className="client-main-line-payments__note">Earlier project payments are not allocated to Main Lines. Their paid and balance amounts cannot be confirmed; the project balance remains accurate.</p> : null}
    {!unavailable && eligibility?.reason && projectCapacityValid ? <p className="client-main-line-payments__note">{eligibility.reason}</p> : null}
    {!unavailable ? agreement : null}
    {groups.map(group => <MainLinePanel key={group.key} group={group} receipts={payments.items} disabled={disabled}
      canSubmit={canSubmit && projectCapacityValid} showSourceAwardStatus={!unavailable && projectCapacityValid} renderForm={renderForm} renderReceipt={renderReceipt} />)}
    {earlier.length > 0 ? <details className="client-main-line-payments__history client-execution-disclosure client-execution-disclosure--secondary">
      <summary>Earlier project payments <span>({earlier.length})</span></summary>
      <ul className="signoff-evidence__transactions">{earlier.map(renderReceipt)}</ul>
    </details> : null}
    {amountDetails ? <details className="client-main-line-payments__amount-details client-execution-disclosure client-execution-disclosure--secondary">
      <summary>Amount details</summary>
      {amountDetails}
      {Boolean(payments.paymentBreakdown?.roundOffPaise || payments.paymentBreakdown?.additionalLisnoPayablePaise) ?
        <p className="client-main-line-payments__note">Project adjustments are shown separately. Amounts without Main Line allocation are not available through these payment forms.</p> : null}
    </details> : null}
  </section>;
}

function MainLinePanel({ group, receipts, disabled, canSubmit, showSourceAwardStatus, renderForm, renderReceipt }: {
  group: MainLinePaymentGroup; receipts: SignoffReceipt[]; disabled: boolean; canSubmit: boolean; showSourceAwardStatus: boolean;
} & Renderers) {
  const sourceId = useId();
  const [selectedKey, setSelectedKey] = useState("");
  const [submissionError, setSubmissionError] = useState("");
  const sources = group.sources;
  const selected = sources.length === 1 ? sources[0] : sources.find(source => allocationKey(source.allocation) === selectedKey);
  const keys = new Set(sources.map(source => allocationKey(source.allocation)));
  const history = receipts.filter(receipt => receipt.allocation && keys.has(allocationKey(receipt.allocation)));
  const ready = selected && validAllocation(selected.allocation) && validMoney(selected.nextPaymentPaise) && selected.nextPaymentPaise > 0;
  return <details className="client-main-line-payments__line client-execution-disclosure">
    <summary><strong>{group.mainLineName}</strong><span>Total <b>{money(group.totalPaise)}</b></span><span>Balance <b>{attributedMoney(group.balancePaise)}</b></span></summary>
    <div className="client-main-line-payments__body">
      <dl className="client-main-line-payments__metrics">
        <div><dt>Total amount</dt><dd>{money(group.totalPaise)}</dd></div>
        <div><dt>Paid</dt><dd>{attributedMoney(group.paidPaise)}</dd></div>
        <div><dt>Balance</dt><dd>{attributedMoney(group.balancePaise)}</dd></div>
        <div><dt>Next payment amount</dt><dd>{money(group.nextPaymentPaise)}</dd></div>
      </dl>
      {group.attribution === "unallocated" && group.allocatedPaidPaise > 0 ? <p>Confirmed allocated payments: {money(group.allocatedPaidPaise)}</p> : null}
      {group.pendingPaise > 0 ? <p>Awaiting verification: {money(group.pendingPaise)}</p> : null}
      {sources.length > 1 ? <Field id={sourceId} label="Room / scope">
        {control => <Select {...control} value={selectedKey} disabled={disabled} onChange={event => { setSelectedKey(event.target.value); setSubmissionError(""); }}>
          <option value="">Select room / scope</option>
          {sources.map(source => <option key={allocationKey(source.allocation)} value={allocationKey(source.allocation)}>{source.roomName}</option>)}
        </Select>}
      </Field> : null}
      {selected ? <div className="client-main-line-payments__scope">
        <p>{selected.roomName} · Available now: <strong>{money(selected.nextPaymentPaise)}</strong></p>
        {selected.orders.length > 0 ? <p>Work order: {selected.orders.map(order => order.orderNumber).join(", ")}</p> : null}
      </div> : null}
      {submissionError ? <p role="alert">{submissionError}</p> : null}
      {canSubmit && ready ? renderForm(selected, setSubmissionError) : showSourceAwardStatus && selected && selected.eligiblePaise === 0 ? <p>Payment is available after this work is awarded.</p> : null}
      {history.length > 0 ? <div className="client-main-line-payments__receipts"><h4>Payment history</h4><ul className="signoff-evidence__transactions">{history.map(renderReceipt)}</ul></div> : null}
    </div>
  </details>;
}
