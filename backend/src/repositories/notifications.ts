import type { ChatNotification, EstimateChangeNotification, NotificationPage } from "../contracts/notifications.js";
import type { EstimateRevisionApprover } from "../domain/estimate-existing-item-revision.js";
export interface NotificationEmail {
  status: "pending" | "leased" | "sent" | "failed" | "disabled" | "suppressed";
  attempts: number;
  nextAttemptAt: string | null;
  leaseToken: string | null;
  leaseExpiresAt: string | null;
  deliveredAt: string | null;
  failureCode: string | null;
}
export interface NotificationRecord extends Omit<ChatNotification, "estimateChange"> {
  recipientId: string;
  email: NotificationEmail;
  estimateChangeRecipientRole?: EstimateRevisionApprover;
  estimateChange?: Omit<EstimateChangeNotification, "actionable">;
}
export interface EstimateChangeNotificationScope {
  projectIds: string[];
  recipientRole: EstimateRevisionApprover;
}
export interface NotificationTransactions {
  insertNotification(record: NotificationRecord): Promise<void>;
  /** Reuse mention identity and reset delivery only for a later genuine routing trigger. */
  routeNotification(record: NotificationRecord, resurface: boolean): Promise<void>;
  notification(id: string, recipientId: string): Promise<NotificationRecord | null>;
  notificationProjectIds(recipientId: string, estimateRecipientRole?: EstimateRevisionApprover, material?: boolean): Promise<string[]>;
  authorizedPmcNotificationIds(actor: import("../contracts/project-chat.js").ChatActor): Promise<string[]>;
  notificationPage(recipientId: string, projectIds: string[], limit: number, offset: number, estimateChanges?: EstimateChangeNotificationScope, materialProjectIds?: string[], pmcNotificationIds?: string[]):
    Promise<{items: NotificationRecord[]; total: number; unreadCount: number}>;
  actionableEstimateChangeNotifications(recipientId: string, role: EstimateRevisionApprover,
    records: NotificationRecord[]): Promise<Set<string>>;
  readNotification(id: string, recipientId: string, now: string): Promise<void>;
  claimNotificationEmail(now: string, leaseExpiresAt: string, token: string): Promise<NotificationRecord | null>;
  settleNotificationEmail(id: string, token: string, now: string, email: NotificationEmail): Promise<boolean>;
}
export function publicNotification(row: NotificationRecord, actionable = false): ChatNotification {
  const { id, type, projectId, projectName, messageId, actor, excerpt, createdAt, readAt } = row;
  return { id, type, projectId, projectName, messageId, actor, excerpt, createdAt, readAt,
    ...(row.vendorPayment ? { vendorPayment: row.vendorPayment } : {}),
    ...(row.pmcAward ? { pmcAward: row.pmcAward } : {}),
    ...(row.pmcPayment ? { pmcPayment: row.pmcPayment } : {}),
    ...(row.materialSignoffRole ? { materialSignoffRole: row.materialSignoffRole } : {}),
    ...(row.routing ? { routing: row.routing } : {}),
    ...(type === "estimate.change.requested" && row.estimateChange ? { estimateChange: { ...row.estimateChange, actionable } } : {}) };
}
export function notificationPage(rows: {items: NotificationRecord[]; total: number; unreadCount: number}, limit: number, offset: number,
  actionable: ReadonlySet<string> = new Set()): NotificationPage {
  return { items: rows.items.map(row => publicNotification(row, actionable.has(row.id))), unreadCount: rows.unreadCount,
    pagination: {limit, offset, total: rows.total, hasMore: offset + limit < rows.total} };
}
