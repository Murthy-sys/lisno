import { apiClient, ApiError, type Pagination } from "../../api/client";

export interface ProjectNotification {
  id: string;
  type: "chat.mention" | "chat.mention.oversight" | "chat.assistant.route" | "estimate.change.requested" | "material.signoff.updated";
  routing?: { priority: "important" | "critical"; messageVersion: number; lastAlertAt: string };
  estimateChange?: { requestId: string; changeKind: "add" | "edit"; approverRole: "estimator_sales" | "super_admin"; actionable: boolean };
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
  if (item.type === "material.signoff.updated") return `Handover checklist in ${item.projectName}`;
  if (item.type === "estimate.change.requested") {
    return `Estimate item ${item.estimateChange?.changeKind === "add" ? "addition" : "edit"} in ${item.projectName}`;
  }
  return item.type === "chat.assistant.route" || item.routing
    ? `Client ${item.routing?.priority ?? "priority"} request in ${item.projectName}`
    : `${item.actor.name} mentioned ${item.type === "chat.mention.oversight" ? "someone" : "you"} in ${item.projectName}`;
}
