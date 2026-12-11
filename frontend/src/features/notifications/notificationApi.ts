import { apiClient, ApiError, type Pagination } from "../../api/client";

export interface ProjectNotification {
  id: string;
  type: "chat.mention" | "chat.mention.oversight" | "chat.assistant.route" | "estimate.change.requested" | "material.signoff.updated" | "pmc.payment.updated" | "pmc.award.updated" | "vendor.payment.updated";
  routing?: { priority: "important" | "critical"; messageVersion: number; lastAlertAt: string };
  estimateChange?: { requestId: string; changeKind: "add" | "edit"; approverRole: "estimator_sales" | "super_admin"; actionable: boolean };
  pmcAward?: { awardId: string; proposalRevisionId: string; clientId: string; recipientRole: "client" | "procurement" };
  vendorPayment?: { requestId: string; vendorId: string; recipientRole: "finance_head" | "vendor" };
  pmcPayment?: { requestId: string; vendorId: string; recipientRole: "client" | "vendor" | "procurement" };
  materialSignoffRole?: "designer" | "procurement";
  projectId: string;
  projectName: string;
  messageId: string;
  actor: { id: string; name: string };
  excerpt: string;
  createdAt: string;
  readAt: string | null;
}
export interface NotificationPage {
  items: ProjectNotification[];
  unreadCount: number;
  pagination: Pagination;
}
export const notificationKeys = {
  root: (scope: string) => ["notifications", scope] as const,
  page: (scope: string, offset = 0) => ["notifications", scope, offset] as const
};
export const notificationApi = {
  list: (offset = 0, signal?: AbortSignal) => apiClient.get<NotificationPage>(`/notifications?limit=20&offset=${offset}`, { signal, showGlobalLoader: false }),
  read: (id: string, routingMessageVersion?: number, signal?: AbortSignal) => apiClient.put<ProjectNotification>(`/notifications/${encodeURIComponent(id)}/read`, routingMessageVersion === undefined ? {} : { routingMessageVersion }, { signal, showGlobalLoader: false })
};
export const notificationDenied = (error: unknown) => error instanceof ApiError && [401, 403].includes(error.status);
export function notificationPath(item: ProjectNotification) {
  if (item.type === "vendor.payment.updated") {
    if (item.vendorPayment?.recipientRole === "vendor") return "/vendor";
    if (item.vendorPayment?.recipientRole === "finance_head") return `/finance/projects/${encodeURIComponent(item.projectId)}`;
    return undefined;
  }
  if (item.type === "pmc.award.updated") {
    return item.pmcAward?.recipientRole === "client"
      ? `/client/projects/${encodeURIComponent(item.projectId)}#pmc-awards`
      : `/procurement/projects/${encodeURIComponent(item.projectId)}`;
  }
  if (item.type === "pmc.payment.updated") {
    if (item.pmcPayment?.recipientRole === "vendor") return "/vendor#pmc-payments";
    if (item.pmcPayment?.recipientRole === "client") return `/client/projects/${encodeURIComponent(item.projectId)}#pmc-payments`;
    if (item.pmcPayment?.recipientRole === "procurement") return `/procurement/projects/${encodeURIComponent(item.projectId)}#pmc-payments`;
    return undefined;
  }
  if (item.type === "material.signoff.updated") return item.materialSignoffRole === "designer"
    ? `/designer/design-plans?projectId=${encodeURIComponent(item.projectId)}`
    : `/procurement/projects/${encodeURIComponent(item.projectId)}#material-signoff`;
  if (item.type !== "estimate.change.requested") {
    return `/projects/${encodeURIComponent(item.projectId)}/messages?message=${encodeURIComponent(item.messageId)}`;
  }
  const change = item.estimateChange;
  if (!change?.actionable) return undefined;
  const dashboard = change.approverRole === "super_admin" ? "/admin/dashboard" : "/estimator-sales";
  return `${dashboard}?estimateRevision=${encodeURIComponent(change.requestId)}`;
}

export function notificationTitle(item: ProjectNotification) {
  if (item.type === "vendor.payment.updated") return `Vendor payment request in ${item.projectName}`;
  if (item.type === "pmc.award.updated") return `PMC vendor award in ${item.projectName}`;
  if (item.type === "pmc.payment.updated") return `Client-to-vendor payment in ${item.projectName}`;
  if (item.type === "material.signoff.updated") return `Handover checklist in ${item.projectName}`;
  if (item.type === "estimate.change.requested") {
    return `Estimate item ${item.estimateChange?.changeKind === "add" ? "addition" : "edit"} in ${item.projectName}`;
  }
  return item.type === "chat.assistant.route" || item.routing
    ? `Client ${item.routing?.priority ?? "priority"} request in ${item.projectName}`
    : `${item.actor.name} mentioned ${item.type === "chat.mention.oversight" ? "someone" : "you"} in ${item.projectName}`;
}
