export type ProcurementPipelineStage = "estimation" | "estimation_approval" | "design_approval" | "initial_payment";

export type ProcurementDashboardStage = ProcurementPipelineStage | "procurement_ready" | "procurement_in_progress" |
  "procurement_complete" | "purchase_order" | "completed" | "needs_review" | "other";

export interface ProcurementDashboardSummary {
  totalProjects: number;
  procurementReady: number;
  /** Projects currently at the purchase-order stage, not a count of order documents. */
  purchaseOrders: number;
  preProcurement: number;
  completed: number;
}

export interface ProcurementDashboardStageBucket {
  stageKey: ProcurementDashboardStage;
  label: string;
  projectIds: string[];
}

export interface ProcurementDashboardProject {
  id: string;
  projectNumber: string | null;
  name: string;
  status: string;
  stageKey: ProcurementDashboardStage;
  latestActivityAt: string | null;
  canOpen: boolean;
}

export interface ProcurementDashboardBucket {
  startsOn: string;
  endsOn: string;
  projectIds: string[];
}

export interface ProcurementDashboard {
  serverNow: string;
  timezone: string;
  projects: ProcurementDashboardProject[];
  summary: ProcurementDashboardSummary;
  stageDistribution: ProcurementDashboardStageBucket[];
  weeks: ProcurementDashboardBucket[];
  pipeline: { stage: ProcurementPipelineStage; projectIds: string[] }[];
  needsReviewProjectIds: string[];
}
