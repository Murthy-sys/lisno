import type { MaterialQualitySnapshot } from "../domain/material-demand.js";
import type { DesignSignoffView } from "./design-signoff.js";

/** Public lifecycle data. Amounts are integer paise; dates are ISO strings. */
export type LifecycleTab = "vendors" | "payments" | "progress" | "handover" | "signoff";
export interface LifecycleBlocker { code: string; message: string; tab: LifecycleTab; entityId?: string; }
export interface LifecycleCommand { expectedVersion: number; sourceDigest: string; idempotencyKey: string; }
export interface LifecycleHistory { id: string; action: string; actorId: string; actorName: string; at: string; reason: string | null; }
export interface LifecyclePage<T> { items: T[]; total: number; limit: number; offset: number; }
export interface LifecycleReadiness { ready: boolean; sourceDigest: string; blockers: LifecycleBlocker[]; references: Record<string, string | string[]>; }
export interface LifecyclePolicy { timezone: string; reviewIntervalDays: number; inspectionCount: 2 | 3; }
export interface LifecycleItem {
  /** Current approved occurrence only when immutable order-line lineage matches exactly. */
  scopeId?: string;
  id: string; assignmentId: string | null; sourceLineItemKey: string; mainLineId: string | null;
  basketId: string; itemName: string; roomName: string; roomId: string | null;
  orderId: string; orderRevisionId: string; lineId: string; vendorId: string; vendorName: string;
  scopeType: "supply" | "execution" | "supply_and_execution"; targetDate: string | null;
  priority: "P1" | "P2" | "P3" | null; priorityRevisionId: string | null;
  vendorProgress: number | null; vendorNote: string | null; vendorStatus: string | null;
  materialQuality?: Array<{ materialItemId: string; description: string; requirements: MaterialQualitySnapshot }>;
}
export interface LifecycleOrder {
  id: string; revisionId: string; revision: number; vendorId: string; vendorName: string;
  orderNumber: string; awardId: string | null; issuedAt: string | null; totalPaise: number;
}
/** One occurrence in the immutable approved source, independent of order/assignment IDs. */
export interface LifecycleItemScope {
  id: string; projectId: string; estimateId: string; estimateVersion: number;
  estimateReviewRoundId: string | null; sourceLineItemKey: string;
  mainLineId: string | null; basketId: string; itemName: string;
  roomId: string | null; roomName: string;
}
export interface LifecycleSource {
  digest: string; available: boolean; estimateId: string | null; estimateVersion: number | null;
  items: LifecycleItem[]; orders: LifecycleOrder[]; blockers: LifecycleBlocker[];
  itemScopes?: LifecycleItemScope[];
}
export interface LifecycleState {
  projectId: string; version: number; activatedAt: string; activatedById: string;
  policy: LifecyclePolicy; adoption: "new" | "existing"; sourceDigest: string;
}
export interface LifecycleSummary {
  designSignoff?: DesignSignoffView;
  projectId: string; projectName: string; projectStatus: string; serverNow: string;
  version: number; sourceDigest: string; availability: "available" | "setup_required" | "source_unavailable" | "legacy_completed";
  state: LifecycleState | null; source: LifecycleSource; blockers: LifecycleBlocker[]; allowedActions: string[];
  findingOwners: Array<{ id: string; name: string; role: string }>;
  materialVerificationAccess?: { mayRecord: boolean };
  attention: { overduePayments: number | null; progressActions: number | null; handoverActions: number | null; signoffBlockers: number | null };
}
export interface LifecycleEvidence { id: string; entityId: string; purpose: "payment" | "inspection" | "handover" | "material_verification"; name: string; mimeType: string; kind: "image" | "video" | "document"; }
