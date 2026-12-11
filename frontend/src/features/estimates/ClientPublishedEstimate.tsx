import { useMilestoneFeedback } from "../../components/feedback/FeedbackProvider";
import { isFurnitureVisitFeeLine } from "../../../../shared/projects/furnitureVisitFee";
import { pmcQuotationLineAmount, savedEstimateLinePayablePaise, clientEstimateMoney, clientEstimateTotal, PmcPaymentSummary, PmcPaymentLine } from "./estimatePmcPaymentPresentation";
export { clientEstimateMoney } from "./estimatePmcPaymentPresentation";
import { ESTIMATE_COMPONENT_PRICING_BASIS, readEstimateComponentPricing } from "../../../../shared/estimation/estimateComponentPricing";
import { EstimateComponentBreakdown } from "../leads/EstimateComponentBreakdown";
import { hasGovernedInHousePrice, hasRecordedCustomUnitRate, lineAggregatePrice } from "./estimateAggregatePresentation";
import { KNOWLEDGE_MODE_TIER_LABELS } from "../../../../shared/knowledge/knowledgeModeTiers";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ReactNode, type RefObject } from "react";

import { ApiError } from "../../api/client";
import type { EstimateClientReviewSnapshot } from "../../api/types";
import { ClientSubmittedQuotationPdf } from "../client/ClientSubmittedQuotationPdf";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { DownloadButton } from "../../components/ui/DownloadButton";
import { Textarea } from "../../components/ui/Field";
import { clientKeys } from "../client/clientApi";
import { estimateRequirementsKeys } from "../client/estimateRequirementsApi";
import { refreshEstimateCollaboration } from "../leads/estimateCollaborationQueries";
import { estimateBuilderSections } from "../leads/estimateBuilderCatalogue";
import { estimateDesignKeys } from "../leads/estimateDesignApi";
import { projectWorkflowKeys } from "../workflow/projectWorkflowApi";
import { decideEstimateAsClient, downloadClientEstimatePdf, estimateWorkflowKeys, type EstimateQueueItem } from "./estimateWorkflowApi";
import { quotationApprovalNeedsClient } from "./quotationApproval";

type SubmittedEstimateLine = EstimateClientReviewSnapshot["lineItems"][number];
const legacyCatalogue = new Map<string, { description: string; sectionId: string }>(estimateBuilderSections.flatMap(section =>
  section.rows.map(row => [row.id, { description: row.description, sectionId: section.id }] as const)));

function submittedItemName(item: SubmittedEstimateLine) {
  if (item.source === "configuration") return item.mainLineName ?? (item.itemType === "temporary" ? "Temporary item" : "Main Line");
  return isFurnitureVisitFeeLine(item) ? item.specification : legacyCatalogue.get(item.catalogueId)?.description ?? item.catalogueId;
}

export function ClientPublishedEstimate({ estimate, decisionBlocked = false, onPdfVerificationError, summaryLayout = false }: { summaryLayout?: boolean; estimate: EstimateQueueItem; decisionBlocked?: boolean; onPdfVerificationError?: () => void }) {
  const reviewSectionRef = useRef<HTMLElement>(null);
  const review = estimate.publishedReview;
  const quotationWorkflow = (review?.workflowVersion ?? estimate.workflowVersion) === 3;

  if (!review || estimate.reviewSourceIssue) return <div className="client-commercial-state" role="status">
    <strong>Submitted estimate unavailable</strong>
    <p>The submitted version could not be verified. Please ask your Sales team to submit the estimate again.</p>
  </div>;

  const furnitureQuote = estimate.currentFurnitureVisitQuote;
  const renderAdjustedReview = review.status === "approved" && furnitureQuote?.sourceReviewRoundId === review.id;
  const snapshot = renderAdjustedReview ? furnitureQuote.snapshot : review.snapshot;
  const displayedItemCount = snapshot.lineItems.filter(item => item.included && item.clientVisible !== false).length;
  const lifecycle = estimate.estimation;
  const correctRound = lifecycle?.pendingReviewRoundId === review.id && estimate.version === review.estimateVersion &&
    lifecycle.phase === review.phase && lifecycle.status === "sent_to_client" && !lifecycle.editClosedAt &&
    (review.requirementsVersion === undefined || review.requirementsVersion === lifecycle.requirementsVersion);
  const revisionDecisionCurrent = !quotationWorkflow || correctRound && (
    review.phase === "post" ? estimate.quotationApprovalState === "revision_pending_client" && quotationApprovalNeedsClient(estimate)
      : lifecycle.salesApproval?.estimateVersion === review.estimateVersion && lifecycle.salesApproval?.pricedRevision === lifecycle.pricedRevision
  );
  const approvalBlocked = !revisionDecisionCurrent || (review.phase === "post" && (!estimate.preApprovedReview || !estimate.changesFromPre));
  const requestedChange = review.requestedItemChange;
  const requestedMatches = quotationWorkflow && review.phase === "post" && review.status === "pending" &&
    review.canDecide && estimate.status === "sent_to_client" && !approvalBlocked &&
    requestedChange?.lineId && (requestedChange.kind === "add" || requestedChange.kind === "edit")
    ? snapshot.lineItems.filter(item => item.id === requestedChange.lineId)
    : [];
  const [requestedItem] = requestedMatches;
  const highlightedChange = requestedMatches.length === 1 && requestedChange && requestedItem?.included &&
    requestedItem.clientVisible !== false && !isFurnitureVisitFeeLine(requestedItem)
    ? { lineId: requestedChange.lineId, label: requestedChange.kind === "add" ? "Added for approval" : "Edited for approval", item: requestedItem }
    : undefined;
  const metadata = <div className="client-commercial-review__metadata">
    {review.phase ? <strong>{quotationWorkflow ? review.phase === "post" ? "Post-design approval: Designer-revised quotation" : "Pre-design approval" : review.phase === "post" ? "Final post-estimate" : "Pre-estimate"}</strong> : null}
    <span>Version {review.estimateVersion} · Submission {review.sendGeneration}</span>
    <span>Submitted {formatDate(review.submittedAt)}</span>
    <span className="client-commercial-status" data-status={review.status}>{review.status === "pending" && !revisionDecisionCurrent ? "Review status unavailable" : review.status === "approved" ? "Approved" : review.status === "changes_requested" ? "Changes requested" : review.status === "superseded" ? "Review withdrawn" : "Awaiting your review"}</span>
  </div>;
  return <section className={summaryLayout ? "client-commercial-review client-commercial-review--summary" : "client-commercial-review"} aria-label="Submitted estimate" ref={reviewSectionRef} tabIndex={-1}>
    {furnitureQuote && !renderAdjustedReview ? <CurrentFurnitureVisitQuote estimate={estimate} summaryLayout={summaryLayout} /> : null}
    <ClientEstimateDecision key={`${review.id}:${review.version}`} estimate={estimate} review={review} decisionBlocked={decisionBlocked} approvalBlocked={approvalBlocked} fallbackRef={reviewSectionRef}
      actionContext={summaryLayout ? metadata : undefined} pdfAction={<ClientSubmittedQuotationPdf estimate={estimate} primary={summaryLayout} label="View quotation" currentFurnitureQuote={renderAdjustedReview} onVerificationError={onPdfVerificationError} />}>
      {!summaryLayout && metadata}
      {highlightedChange ? <div className="client-commercial-review__requested-item" role="note" aria-label="Item awaiting your approval">
        <strong>{highlightedChange.label}</strong>
        <span>{submittedItemName(highlightedChange.item)} · {highlightedChange.item.roomName}</span>
      </div> : null}
      <p className="client-commercial-review__title">{[review.snapshot.clientName, review.snapshot.location].filter(Boolean).join(" · ")}</p>
      <p className="client-commercial-review__hint">{displayedItemCount ? `${displayedItemCount} ${displayedItemCount === 1 ? "item" : "items"} shown · ` : ""}GST included</p>
      {review.phase === "post" ? <PreEstimateComparison estimate={estimate} /> : null}
      {renderAdjustedReview ? <p>Includes your confirmed Lisno furniture measurement visit.</p> : null}
      <PublishedEstimateDetails snapshot={snapshot} summaryLayout={summaryLayout} highlightedChange={highlightedChange} />
      {renderAdjustedReview ? <ClientSubmittedQuotationPdf estimate={estimate} label="View original approved quotation" /> : null}
    </ClientEstimateDecision>
  </section>;
}

/** Keep the current fee-adjusted quote separate from a Designer submission awaiting review. */
export function CurrentFurnitureVisitQuote({ estimate, summaryLayout = false }: { estimate: EstimateQueueItem; summaryLayout?: boolean }) {
  const quote = estimate.currentFurnitureVisitQuote;
  if (!quote) return null;
  return <section className="client-commercial-state" aria-label="Current estimate including furniture visit">
    <strong>Current estimate including furniture visit</strong>
    <ClientSubmittedQuotationPdf estimate={estimate} label="View current quotation" currentFurnitureQuote />
    <PublishedEstimateDetails snapshot={quote.snapshot} summaryLayout={summaryLayout} />
    {estimate.publishedReview?.id !== quote.sourceReviewRoundId ? <DownloadButton label="Download original approved quotation"
      loadingLabel="Preparing quotation…" errorMessage="The original approved quotation could not be downloaded."
      fallbackFilename="approved-quotation.pdf" getFile={() => downloadClientEstimatePdf(estimate.id, quote.sourceReviewRoundId)} /> : null}
  </section>;
}

export function PreEstimateComparison({ estimate }: { estimate: EstimateQueueItem }) {
  const before = estimate.preApprovedReview;
  const after = estimate.publishedReview;
  const changes = estimate.changesFromPre;
  const quotationWorkflow = (after?.workflowVersion ?? estimate.workflowVersion) === 3;
  if (!before || !after || !changes) return <p role="status">The comparison with your approved pre-estimate is unavailable. Ask your team to verify it before approving.</p>;
  const describe = (line: EstimateClientReviewSnapshot["lineItems"][number] | undefined) => line
    ? `${line.mainLineName ?? line.specification ?? "Estimate item"} · ${line.roomName} · ${line.quantity} ${line.uomName ?? line.unit}${line.dimensions ? ` · Dimensions ${line.dimensions.length} × ${line.dimensions.width} × ${line.dimensions.height}${line.dimensionRule ? ` ${line.dimensionRule.inputUnit}` : ""} (L × W × H)` : ""}`
    : "Item details unavailable";
  const row = (snapshot: EstimateClientReviewSnapshot, id: string) => snapshot.lineItems.find((line) => line.id === id);
  return <div className="client-commercial-state" aria-label="Changes from pre-estimate">
    <strong>{quotationWorkflow ? changes.noChanges ? "No changes from pre-design approval" : "Changes from your pre-design approval" : changes.noChanges ? "No changes from pre-estimate" : "Changes from your approved pre-estimate"}</strong>
    <p>{quotationWorkflow ? "Pre-design approved quotation" : "Pre-estimate"} {clientEstimateMoney(clientEstimateTotal(before.snapshot))} · {quotationWorkflow ? "Designer-revised quotation" : "Final submitted estimate"} {clientEstimateMoney(clientEstimateTotal(after.snapshot))}</p>
    {changes.scopeChanged ? <p>Room or scope details have changed. Review the submitted scope before approving.</p> : null}
    {!changes.noChanges ? <ul>
      {changes.addedLineIds.map((id) => <li key={`added-${id}`}>Added: {describe(row(after.snapshot, id))}</li>)}
      {changes.removedLineIds.map((id) => <li key={`removed-${id}`}>Removed: {describe(row(before.snapshot, id))}</li>)}
      {changes.changedLineIds.map((id) => <li key={`changed-${id}`}>Updated: {describe(row(after.snapshot, id))}. Previously: {describe(row(before.snapshot, id))}.</li>)}
    </ul> : null}
    <details className="ui-expansion-panel"><summary className="ui-expansion-trigger">View approved pre-estimate · Version {before.estimateVersion}</summary>
      <PublishedEstimateDetails snapshot={before.snapshot} />
      <DownloadButton label="Download approved pre-estimate" loadingLabel="Preparing pre-estimate…" errorMessage="The approved pre-estimate could not be downloaded. Please try again."
        fallbackFilename="approved-pre-estimate.pdf" getFile={() => downloadClientEstimatePdf(estimate.id, before.reviewRoundId)} />
    </details>
  </div>;
}

function PublishedEstimateDetails({ snapshot, summaryLayout = false, highlightedChange }: {
  snapshot: EstimateClientReviewSnapshot; summaryLayout?: boolean; highlightedChange?: { lineId: string; label: string };
}) {
  const included = snapshot.lineItems.filter((item) => item.included && item.clientVisible !== false);
  const configuredDetails = (item: typeof included[number]) => item.itemType === "temporary"
    ? `${item.subBasketId === null ? item.mainBasketName ?? "Configured items" : item.subBasketName ?? "Sub Basket"} · Temporary item · ${item.roomName}`
    : `${item.subBasketName ?? "Sub Basket"}${item.customizationType === "custom" ? " · Custom item" : ""} · ${item.roomName}`;
  const groups: Array<{ id: string; label: string; items: typeof included }> = [];
  for (const item of included) {
    const legacySection = item.source === "configuration" ? undefined : legacyCatalogue.get(item.catalogueId)?.sectionId;
    const visitFee = isFurnitureVisitFeeLine(item);
    const id = item.source === "configuration" ? `configured:${item.mainBasketId}` : visitFee ? "services" : legacySection ?? "other";
    let group = groups.find((entry) => entry.id === id);
    if (!group) {
      group = {
        id,
        label: item.source === "configuration"
          ? item.mainBasketName ?? "Configured items"
          : visitFee ? "Services" : estimateBuilderSections.find((section) => section.id === legacySection)?.label ?? "Other items",
        items: []
      };
      groups.push(group);
    }
    group.items.push(item);
  }
  const pricing = (item: typeof included[number]) => !hasGovernedInHousePrice(item) && item.pricingBasis === ESTIMATE_COMPONENT_PRICING_BASIS && item.pricingMode === "in_house" && (item.rateSource === "configuration" || item.rateSource === "designer_approved" && item.customCostApproval) && readEstimateComponentPricing(item.componentPricing)?.totalPaise === item.amountPaise ? readEstimateComponentPricing(item.componentPricing) : null;
  const usesAggregatePrice = (item: typeof included[number]) => hasGovernedInHousePrice(item) && !hasRecordedCustomUnitRate(item);
  const allocated = included.some(item => item.taxInclusiveAmountPaise !== undefined);
  const amountPaise = (item: typeof included[number]) => {
    if (allocated) return savedEstimateLinePayablePaise(item);
    if (item.pmcPaymentSplit !== undefined) return pmcQuotationLineAmount(item.pmcPaymentSplit, false);
    return item.amountPaise === undefined ? item.amount === null ? null : Math.round(item.amount * 100) : item.amountPaise;
  };
  const groupAmount = (items: typeof included) => {
    const amounts = items.map(amountPaise);
    if (amounts.some(value => value === null)) return null;
    const total = amounts.reduce<number>((sum, value) => sum + value!, 0);
    return Number.isSafeInteger(total) ? total / 100 : null;
  };
  return <details className="ui-expansion-panel client-commercial-details" open>
    <summary className="ui-expansion-trigger">Review section-wise estimate</summary>
    <div className="client-commercial-details__sections">
      {included.length ? <p>{allocated ? "Item amounts and section subtotals include GST." : "Item amounts and section subtotals are before GST."}</p> : null}
      {groups.map((group) => <details className="ui-expansion-panel client-commercial-section" key={group.id} open>
        <summary className="ui-expansion-trigger"><span>{group.label}</span><strong>{clientEstimateMoney(groupAmount(group.items))}</strong></summary>
        <div className="client-commercial-lines">
          {group.items.map((item, index) => {
            const highlight = highlightedChange && item.id === highlightedChange.lineId ? highlightedChange : undefined;
            return <div className={highlight ? "client-commercial-line client-commercial-line--requested" : "client-commercial-line"} key={`${item.catalogueId}:${item.roomName}:${index}`}>
              <div><strong>{submittedItemName(item)}</strong>{highlight ? <span className="client-commercial-line__requested-label">{highlight.label}</span> : null}<span>{item.source === "configuration" ? configuredDetails(item) : item.roomName}</span>{item.source === "configuration" ? <span>Configuration tier: {summaryLayout ? <span className="client-commercial-line__tier">{KNOWLEDGE_MODE_TIER_LABELS[item.modeTier ?? "signature"]}</span> : KNOWLEDGE_MODE_TIER_LABELS[item.modeTier ?? "signature"]}</span> : null}{item.dimensions ? <span>Dimensions: {item.dimensions.length} × {item.dimensions.width} × {item.dimensions.height}{item.dimensionRule ? ` ${item.dimensionRule.inputUnit}` : ""} (L × W × H){item.dimensionsMandatory ? " · Quantity = L × W" : " · Recorded measurements"}</span> : null}{item.specification && !isFurnitureVisitFeeLine(item) ? <span>{item.specification}</span> : null}{item.estimateNotes?.map((note, noteIndex) => <span key={noteIndex}>{note}</span>)}</div>
              <div className="client-commercial-line__quantity"><span>{usesAggregatePrice(item) ? "Price including margin" : item.taxInclusiveRatePaise !== undefined ? item.pmcPaymentSplit?.version === 2 ? "Quantity / Lisno fee rate incl. GST" : "Quantity / rate incl. GST" : item.pmcPaymentSplit?.version === 2 ? "Quantity / Lisno fee rate before GST" : item.pmcPaymentSplit !== undefined ? "Quantity / vendor rate before GST" : "Quantity / rate"}</span><span>{item.quantity} {item.source === "configuration" ? item.uomName ?? item.unit : item.unit}{usesAggregatePrice(item)
                ? lineAggregatePrice(item, item) ? ` · ${clientEstimateMoney(lineAggregatePrice(item, item)!.totalPaise / 100)}` : " · Price unavailable"
                : <> × {pricing(item) ? "Calculated from components" : item.taxInclusiveRatePaise !== undefined ? item.taxInclusiveRatePaise === null ? "Rate unavailable" : clientEstimateMoney(item.taxInclusiveRatePaise / 100) : item.rate === null ? "Rate unavailable" : clientEstimateMoney(item.ratePaise === undefined || item.ratePaise === null ? item.rate : item.ratePaise / 100)}</>}</span></div>
              <strong className="client-commercial-line__amount">{amountPaise(item) === null ? "Amount unavailable" : clientEstimateMoney(amountPaise(item)! / 100)}</strong>
              <PmcPaymentLine value={item.pmcPaymentSplit} />
              {pricing(item) ? <EstimateComponentBreakdown pricing={pricing(item)!} label={item.mainLineName ?? "Main Line"} /> : null}
            </div>;
          })}
        </div>
      </details>)}
      {!included.length ? <p>No item details are available for this quotation.</p> : null}
      <PmcPaymentSummary value={snapshot.pmcPaymentSummary} />
      <dl className="client-commercial-totals" aria-label={summaryLayout ? "Quotation totals" : undefined}>
        {snapshot.pmcPaymentSummary?.version !== 1 ? <><div><dt>Subtotal</dt><dd>{clientEstimateMoney(snapshot.subtotalPaise === undefined ? snapshot.subtotal : snapshot.subtotalPaise / 100)}</dd></div>
        <div><dt>GST</dt><dd>{clientEstimateMoney(snapshot.gstPaise === undefined ? snapshot.gst : snapshot.gstPaise / 100)}</dd></div>
        {snapshot.roundOffPaise !== undefined && snapshot.roundOffPaise !== 0 ? <div><dt>Round off</dt><dd>{snapshot.roundOffPaise < 0 ? "−" : "+"}{clientEstimateMoney(Math.abs(snapshot.roundOffPaise) / 100)}</dd></div> : null}
        </> : null}
        <div><dt>Total including GST</dt><dd>{clientEstimateMoney(clientEstimateTotal(snapshot))}</dd></div>
      </dl>
    </div>
  </details>;
}

export function ClientEstimateDecision({ estimate, review, decisionBlocked, approvalBlocked = false, fallbackRef, approvalLabel, children, pdfAction, actionContext }: { actionContext?: ReactNode; children?: ReactNode; pdfAction?: ReactNode; estimate: EstimateQueueItem; review: NonNullable<EstimateQueueItem["publishedReview"]>; decisionBlocked: boolean; approvalBlocked?: boolean; fallbackRef: RefObject<HTMLElement | null>; approvalLabel?: string }) {
  const queryClient = useQueryClient();
  const celebrate = useMilestoneFeedback();
  const [refreshWarning, setRefreshWarning] = useState("");
  const [dialog, setDialog] = useState<"approve" | "request_changes" | null>(null);
  const [note, setNote] = useState("");
  const [validation, setValidation] = useState("");
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [completed, setCompleted] = useState<"approve" | "request_changes" | null>(null);
  const decisionSubmitted = useRef(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const quotationWorkflow = (review.workflowVersion ?? estimate.workflowVersion) === 3;
  const request = estimate.changeRequest;
  const revisionOwner = request?.recipientRole === "designer" ? "Designer" : "Sales";
  const phaseName = quotationWorkflow ? review.phase === "post" ? "designer-revised quotation" : "pre-design quotation" : review.phase === "post" ? "final post-estimate" : review.phase === "pre" ? "pre-estimate" : "estimate";
  const refresh = async () => {
    setRefreshing(true);
    await queryClient.invalidateQueries({ queryKey: estimateWorkflowKeys.client });
    setRefreshing(false);
    setNeedsRefresh(false);
    action.reset();
    decisionSubmitted.current = false;
  };
  const action = useMutation({
    mutationFn: (decision: "approve" | "request_changes") => decideEstimateAsClient(estimate.id, decision, note.trim(), { id: review.id, version: review.version }),
    onMutate: () => ({ celebrate, eventKey: `${estimate.id}:${review.id}:${review.version}` }),
    onSuccess: async (_, decision, submitted) => {
      if (decision === "approve" && submitted) submitted.celebrate({ kind: "estimate_approved", eventKey: submitted.eventKey });
      setCompleted(decision);
      setDialog(null);
      await Promise.all([
        refreshEstimateCollaboration(queryClient),
        queryClient.invalidateQueries({ queryKey: estimateWorkflowKeys.client }),
        queryClient.invalidateQueries({ queryKey: clientKeys.projects }),
        queryClient.invalidateQueries({ queryKey: projectWorkflowKeys.all }),
        queryClient.invalidateQueries({ queryKey: estimateDesignKeys.clientWorkspace(estimate.id) }),
        queryClient.invalidateQueries({ queryKey: estimateDesignKeys.clientPlanWorkspace(estimate.id) }),
        queryClient.invalidateQueries({ queryKey: ["leads"] }),
        queryClient.invalidateQueries({ queryKey: estimateRequirementsKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["estimate-collaboration"] })
      ]).catch(() => setRefreshWarning("Your decision was saved, but the latest project details could not be refreshed. Refresh the page to check them."));
      decisionSubmitted.current = false;
    },
    onError: async (error) => {
      setNeedsRefresh(true);
      setDialog(null);
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
        queryClient.setQueriesData({ queryKey: estimateWorkflowKeys.client }, []);
        await queryClient.invalidateQueries({ queryKey: estimateWorkflowKeys.client });
      }
    }
  });
  const canApprove = !approvalBlocked && review.canDecide && review.status === "pending" && estimate.status === "sent_to_client" && !completed && !decisionBlocked && clientEstimateTotal(review.snapshot) !== null;
  const requestRecorded = completed === "request_changes" || review.status === "changes_requested" ||
    request?.status === "sent" || request?.status === "awaiting_designer";
  const requestStateMissing = Boolean(pdfAction) && !requestRecorded && !request;
  const verifyingApproval = completed === "approve" && review.status !== "approved";
  const canRequest = request?.status === "available" && !requestRecorded && !decisionBlocked && !verifyingApproval && !needsRefresh;
  const formAvailable = dialog === "approve" ? canApprove : canRequest;
  const openDialog = (decision: "approve" | "request_changes", trigger: HTMLButtonElement) => {
    triggerRef.current = trigger;
    setValidation("");
    setNote("");
    setDialog(decision);
  };
  const requestButton = !requestRecorded && <Button variant="secondary" disabled={!canRequest || action.isPending || refreshing}
    aria-haspopup="dialog" onClick={(event) => openDialog("request_changes", event.currentTarget)}>Request changes</Button>;
  return <>
    {pdfAction && <div className="client-commercial-review__action-row">
      {actionContext}
      <div role="group" aria-label="Quotation actions" className="client-quotation-actions">
        {requestButton}
        {pdfAction}
      </div>
    </div>}
    {requestStateMissing && <div className="client-commercial-state">
      <p role="status">Change request availability could not be verified. Refresh the estimate to check again.</p>
      {(!decisionBlocked || refreshing) && <div><Button variant="secondary" busy={refreshing} onClick={() => void refresh()}>Refresh estimate</Button></div>}
    </div>}
    {children}
    <div className="client-commercial-decision">
      {refreshWarning ? <p role="status">{refreshWarning}</p> : null}
      {review.status === "approved" || completed === "approve" ? <div className="client-commercial-state" role="status"><strong>{quotationWorkflow ? review.phase === "post" ? "Post-design quotation approved" : "Pre-design approval recorded" : review.phase === "post" ? "Final post-estimate approved" : review.phase === "pre" ? "Pre-estimate approved" : "Estimate approved"}</strong><p>{quotationWorkflow ? review.phase === "post" ? "Your revised quotation approval is recorded. Design work can continue." : "Your approval remains current while the quotation is unchanged. Design work can begin; if the Designer revises the quotation, you will review that revision before work continues." : review.phase === "post" ? "Your final approval is recorded for this estimate version. Work orders can be issued after design approval and the required procurement checks. Initial payment confirmation is optional for release." : review.phase === "pre" ? "Your pre-estimate approval is recorded. Design and procurement preparation can continue while your team prepares the final estimate." : "Your approved estimate is recorded. Follow the project workflow below, or review the design plan when it is submitted."}</p></div> : null}
      {request?.status === "awaiting_designer" || request?.status === "sent" || review.status === "changes_requested" ? <div className="client-commercial-state" role="status"><strong>{request?.status === "awaiting_designer" ? "Change request awaiting Designer assignment" : request ? `Change request sent to ${revisionOwner}` : "Changes requested"}</strong>{(request?.note || review.decisionNote) ? <blockquote><span>Your requested changes</span><p>{request?.note || review.decisionNote}</p></blockquote> : null}</div> : null}
      {review.status === "superseded" ? <div className="client-commercial-state" role="status"><strong>{quotationWorkflow ? "This quotation has been superseded" : "This submitted review was withdrawn"}</strong><p>{quotationWorkflow ? "A newer quotation is being prepared. You can approve it after your team submits it." : "Your team is revising the estimate. This submission remains available as history; review the next submission when it is ready."}</p></div> : null}
      {review.status === "pending" && !canApprove && !completed ? <p role="status">{decisionBlocked ? "The current quotation approval could not be verified. Refresh before deciding." : `This estimate is not currently available for a decision. ${revisionOwner} will share the next version when it is ready.`}</p> : null}
      {action.isError ? <div className="client-commercial-state" role="alert"><strong>{action.error instanceof ApiError && action.error.status === 409 ? "This estimate has changed" : "Your decision could not be saved"}</strong><p>{action.error instanceof ApiError ? action.error.message : "Refresh the submitted estimate and try again."}</p></div> : null}
      {needsRefresh && !requestStateMissing ? <Button variant="secondary" busy={refreshing} disabled={decisionBlocked || refreshing} onClick={() => void refresh()}>Refresh estimate</Button> : null}
      {!needsRefresh && (canApprove || (!pdfAction && !requestRecorded)) ? <div className="client-commercial-decision__actions">
        {!pdfAction && requestButton}
        {canApprove ? <Button disabled={action.isPending} onClick={(event) => openDialog("approve", event.currentTarget)}>{approvalLabel ?? `Approve ${phaseName}`}</Button> : null}
      </div> : null}
      {dialog && formAvailable && !needsRefresh ? <Dialog title={dialog === "approve" ? `Approve this ${phaseName}?` : "Request estimate changes"} eyebrow="Estimate review" onClose={() => setDialog(null)} busy={action.isPending} showCloseButton={false} initialFocusRef={dialog === "request_changes" ? noteRef : cancelRef} returnFocusRef={triggerRef} fallbackFocusRef={fallbackRef}>
        <form className="client-estimate-decision-form ui-dialog__form" aria-label={dialog === "approve" ? "Confirm estimate approval" : "Request estimate changes"} onSubmit={(event) => {
          event.preventDefault();
          if (!formAvailable || needsRefresh || action.isPending || decisionSubmitted.current) return;
          if (dialog === "request_changes" && (!note.trim() || note.trim().length > 1000)) { setValidation("Describe the changes you need in 1 to 1,000 characters."); noteRef.current?.focus(); return; }
          decisionSubmitted.current = true;
          action.mutate(dialog);
        }}>
          <div className="ui-dialog__body">
            <div className="client-estimate-decision-form__summary"><strong>{review.snapshot.projectName}</strong><span>Version {review.estimateVersion} · Submission {review.sendGeneration}</span><span>Total including GST</span><strong>{clientEstimateMoney(clientEstimateTotal(review.snapshot))}</strong></div>
            <PmcPaymentSummary value={review.snapshot.pmcPaymentSummary} />
            {dialog === "approve" && review.phase === "post" ? <p>{quotationWorkflow ? "Approval makes this revised quotation current so design work can continue. You will review the uploaded design separately before procurement." : "Final approval records this estimate version. Work orders require design approval and the required procurement checks. Initial payment confirmation is optional for release."}</p> : null}
            {dialog === "approve" ? <p>Confirm that you have reviewed the submitted scope and total. Your approval will be recorded for this version.</p> : <label htmlFor={`estimate-change-note-${estimate.id}`}><span>Changes needed <span aria-hidden="true">*</span></span><Textarea ref={noteRef} id={`estimate-change-note-${estimate.id}`} value={note} maxLength={1000} aria-required="true" aria-invalid={Boolean(validation)} aria-describedby={`estimate-note-hint-${estimate.id}`} disabled={action.isPending} onChange={(event) => { setNote(event.target.value); setValidation(""); }} /><span id={`estimate-note-hint-${estimate.id}`} className="client-commercial-review__hint">Your request will go to {revisionOwner}. Describe the changes you need. {note.length}/1,000 characters.</span></label>}
            {validation ? <p role="alert">{validation}</p> : null}
          </div>
          <div className="client-estimate-decision-form__actions ui-dialog__actions"><Button ref={cancelRef} variant="secondary" disabled={action.isPending} onClick={() => setDialog(null)}>Cancel</Button><Button type="submit" busy={action.isPending} busyLabel="Saving decision…">{dialog === "approve" ? "Confirm approval" : "Send change request"}</Button></div>
        </form>
      </Dialog> : null}
    </div>
  </>;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) ? date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "Date unavailable";
}
