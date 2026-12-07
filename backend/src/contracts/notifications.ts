import type { ChatActor } from "./project-chat.js";
import type { EstimateRevisionApprover } from "../domain/estimate-existing-item-revision.js";

export interface EstimateChangeNotification {
  requestId: string;
  changeKind: "add" | "edit";
  approverRole: EstimateRevisionApprover;
  actionable: boolean;
}

export interface ChatNotification {
  id: string;
  type: "chat.mention" | "chat.mention.oversight" | "chat.assistant.route" | "estimate.change.requested" | "material.signoff.updated";
  projectId: string;
  projectName: string;
  messageId: string;
  actor: { id: string; name: string };
  excerpt: string;
  createdAt: string;
  readAt: string | null;
  routing?: {priority: "important" | "critical"; messageVersion: number; lastAlertAt: string};
  estimateChange?: EstimateChangeNotification;
  materialSignoffRole?: "designer" | "procurement";
}
export interface NotificationPage {
  items: ChatNotification[];
  unreadCount: number;
  pagination: { limit: number; offset: number; total: number; hasMore: boolean };
}
export interface NotificationService {
  list(actor: ChatActor, query: unknown): Promise<NotificationPage>;
  read(actor: ChatActor, id: string, input?: {routingMessageVersion?: number}): Promise<ChatNotification>;
  /** Enqueues a fresh authorized snapshot only after its transaction successfully commits. */
  deliver(actor: ChatActor, enqueue: (page: NotificationPage) => void): Promise<void>;
}
