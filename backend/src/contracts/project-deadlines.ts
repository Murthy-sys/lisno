/** Explicit evidence for a separately entered commitment, never an estimated duration. */
export interface ProjectCommitmentProvenance {
  source: "manual";
  date: string;
  recordedAt: string;
  recordedById: string;
}
export interface ProjectCommitment {
  status: "verified" | "unverified" | "none";
  date: string | null;
  source: "manual" | "unknown" | "none";
}
export interface ProjectDeadlineSource {
  plannedEndAt?: unknown;
  plannedEndProvenance?: unknown;
  actualStartAt?: unknown;
  executionTiming?: unknown;
}
