export interface VendorPaymentCheck {
  id: string;
  source: "pmc" | "lisno";
  payer: "client" | "lisno";
  projectId: string;
  projectName: string;
  orderId: string;
  orderNumber: string;
  vendorId: string;
  amountPaise: number;
  paidAt: string;
  recordedAt: string;
  method: string;
  reference: string;
  mainLineScope?: Array<{ orderLineId: string; mainLineId: string | null; mainLineName: string | null; itemName: string }>;
  milestones: Array<{ id: string; name: string; amountPaise: number }>;
  status: "pending" | "acknowledged" | "reversed" | "unavailable";
  acknowledgedAt: string | null;
  canAcknowledge: boolean;
  blockers: Array<{ code: string; message: string }>;
  evidence: Array<{ id: string; fileName: string; mimeType: string }>;
  pmc: { requestId: string; expectedVersion: number; expectedRequestVersion: number } | null;
}
export interface VendorPaymentChecksSummary {
  totalAmountPaise: number;
  acknowledged: number;
  pending: number;
}
export interface VendorPaymentChecksPage {
  summary?: VendorPaymentChecksSummary;
  items: VendorPaymentCheck[];
  total: number;
  limit: number;
  offset: number;
}
