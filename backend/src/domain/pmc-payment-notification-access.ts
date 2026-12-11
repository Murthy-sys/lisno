/** Shared read predicate for notification adapters; adapters also validate the actor. */
export function canReadPmcPaymentNotification(input: {
  actor: { id: string; role: string; vendorId?: string | null };
  notification: { projectId: string; pmcPayment?: { requestId: string; vendorId: string; recipientRole: string } };
  request: { id: string; projectId: string; clientId: string; vendorId: string } | null;
  projectClientId: string | null;
  procurementOwnerIds: string[];
  vendorActive: boolean;
}): boolean {
  const { actor, notification, request } = input;
  const context = notification.pmcPayment;
  if (!context || !request || context.recipientRole !== actor.role || context.requestId !== request.id ||
    context.vendorId !== request.vendorId || notification.projectId !== request.projectId) return false;
  if (actor.role === "client") return request.clientId === actor.id && input.projectClientId === actor.id;
  if (actor.role === "vendor") return actor.vendorId === request.vendorId && input.vendorActive;
  return actor.role === "procurement" && input.procurementOwnerIds.length === 1 && input.procurementOwnerIds[0] === actor.id;
}

/** Award alerts require both current project ownership and the frozen Client route. */
export function canReadPmcAwardNotification(input: {
  actor: { id: string; role: string };
  notification: { projectId: string; pmcAward?: { awardId: string; proposalRevisionId: string; clientId: string; recipientRole: string } };
  award: { id: string; projectId: string } | null;
  proposal: { id: string; awardId: string; approvalRoute: string; clientId: string } | null;
  projectClientId: string | null;
  procurementOwnerIds: string[];
}): boolean {
  const { actor, notification, award, proposal } = input;
  const context = notification.pmcAward;
  if (!context || !award || !proposal || context.recipientRole !== actor.role ||
    context.awardId !== award.id || award.projectId !== notification.projectId ||
    context.proposalRevisionId !== proposal.id || proposal.awardId !== award.id ||
    proposal.approvalRoute !== "client" || proposal.clientId !== context.clientId ||
    input.projectClientId !== context.clientId) return false;
  if (actor.role === "client") return actor.id === context.clientId;
  return actor.role === "procurement" && input.procurementOwnerIds.length === 1 && input.procurementOwnerIds[0] === actor.id;
}

export function canReadVendorPaymentNotification(input: {
  actor: { id: string; role: string; vendorId?: string | null };
  notification: { projectId: string; vendorPayment?: { requestId: string; vendorId: string; recipientRole: string } };
  request: { id: string; projectId: string; vendorId: string } | null;
  financeOwnerIds: string[]; vendorActive: boolean;
}): boolean {
  const { actor, notification, request } = input;
  const context = notification.vendorPayment;
  if (!context || !request || context.requestId !== request.id || context.recipientRole !== actor.role || context.vendorId !== request.vendorId || notification.projectId !== request.projectId) return false;
  if (actor.role === "vendor") return input.vendorActive && actor.vendorId === request.vendorId;
  return actor.role === "finance_head" && input.financeOwnerIds.length === 1 && input.financeOwnerIds[0] === actor.id;
}
