import type { MATERIAL_VERIFICATION_STAGES, MaterialVerificationRole } from "../domain/material-verification.js";
import type { LifecyclePage, LifecycleItemScope } from "./procurement-lifecycle.js";

export type MaterialVerificationStage = (typeof MATERIAL_VERIFICATION_STAGES)[number];

export interface IssuedMaterialVerification {
  id: string;
  stage: MaterialVerificationStage;
  orderId: string;
  orderRevisionId: string;
  orderNumber: string;
  lineId: string;
  materialItemId: string;
  materialRevisionId: string;
  description: string;
  brandName: string | null;
  roomName: string;
  issuedAt: string;
  targetDate: string | null;
  eligibleRoles: readonly MaterialVerificationRole[];
}

export interface MaterialVerificationResult {
  id: string;
  check: IssuedMaterialVerification;
  version: number;
  actorId: string;
  actorName: string;
  actorRole: MaterialVerificationRole;
  performedAt: string;
  recordedAt: string;
  result: "pass" | "fail";
  remarks: string;
  evidenceIds: string[];
  deliveryRecordedAt: string | null;
  late: boolean;
  findingId: string | null;
  correctionOf: string | null;
  correctionReason: string | null;
}

export interface MaterialVerificationItem extends IssuedMaterialVerification {
  deliveryRecordedAt: string | null;
  version: number;
  status: "owners_required" | "awaiting_delivery" | "pending" | "passed" | "failed" | "historical";
  late: boolean;
  canRecord: boolean;
  results: MaterialVerificationResult[];
}

export interface MaterialVerificationPage extends LifecyclePage<MaterialVerificationItem> {
  scope?: LifecycleItemScope;
  projectId: string;
  sourceDigest: string;
  findingOwners: Array<{ id: string; name: string; role: string }>;
}
