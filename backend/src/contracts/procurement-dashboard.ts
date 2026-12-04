export type ProcurementPipelineStage = "estimation" | "estimation_approval" | "design_approval" | "initial_payment";

export interface ProcurementDashboardProject {
  id: string;
  projectNumber: string | null;
  name: string;
  status: string;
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
  weeks: ProcurementDashboardBucket[];
  pipeline: { stage: ProcurementPipelineStage; projectIds: string[] }[];
  needsReviewProjectIds: string[];
}
