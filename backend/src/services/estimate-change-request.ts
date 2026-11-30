type Row = Record<string, any>;

export function estimateChangeRecipient(estimate: Row, round: Row): "designer" | "estimator_sales" {
  const initiallyApproved = estimate.estimation?.preApproval || round.status === "approved" ||
    estimate.reviews?.some((entry: Row) => entry.action === "client_approved");
  return initiallyApproved ? "designer" : "estimator_sales";
}

export function recordedEstimateRequest(estimate: Row, round: Row): Row | undefined {
  const roundId = String(round._id ?? round.id);
  return estimate.reviews?.find((entry: Row) =>
    entry.action === "client_changes_requested" && entry.reviewRoundId === roundId);
}

export function clientEstimateRequestState(estimate: Row, round: Row, project?: Row | null) {
  const record = recordedEstimateRequest(estimate, round);
  const recipientRole = record?.recipientRole ?? estimateChangeRecipient(estimate, round);
  const note = record?.note ?? (round.status === "changes_requested" ? round.decisionNote : null);
  const designerAssigned = estimate.designPlanDesignerId &&
    (estimate.estimation?.workflowVersion !== 3 || project?.primaryDesignerId === estimate.designPlanDesignerId);
  return { recipientRole, note,
    status: note == null ? "available" : recipientRole === "designer" && !designerAssigned ? "awaiting_designer" : "sent" };
}
