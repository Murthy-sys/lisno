export interface ChatAvailability {
  readonly timezone: "Asia/Kolkata";
  readonly writable: boolean;
  readonly nextOpenAt: string | null;
  readonly nextChangeAt: string;
}

export type DailyCriticalTaskItem =
  | { readonly kind: "chat_action"; readonly id: string; readonly projectId: string; readonly projectName: string; readonly title: string; readonly dueDate: string; readonly messageId: string }
  | { readonly kind: "workflow_task"; readonly id: string; readonly projectId: string; readonly projectName: string; readonly title: string; readonly dueAt: string; readonly status: string }
  | { readonly kind: "design_requirement"; readonly id: string; readonly projectId: string; readonly projectName: string; readonly title: string; readonly dueAt: string | null; readonly status: string; readonly category: "selection" | "critical" | "stock" | "po_approval" }
  /** A Sales-chosen lead next action that is overdue. `id` is the lead ID; `projectId` is null until the lead has a project. */
  | { readonly kind: "lead_next_action"; readonly id: string; readonly leadId: string; readonly projectId: string | null; readonly projectName: string; readonly title: string; readonly dueAt: string }
  /** A lead whose stored health band is Red, for a Super Admin. `id` is the lead ID; `redSince` is when it entered the Red band. */
  | { readonly kind: "lead_health_red"; readonly id: string; readonly leadId: string; readonly projectId: string | null; readonly projectName: string; readonly title: string; readonly score: number; readonly redSince: string }
  /** A lead Red for 14 days or more, for its owning Sales user: move it to Nurture or Lost. `id` is the lead ID. */
  | { readonly kind: "lead_health_red_14d"; readonly id: string; readonly leadId: string; readonly projectId: string | null; readonly projectName: string; readonly title: string; readonly score: number; readonly redSince: string };

export interface DailyCriticalTasks {
  readonly timezone: "Asia/Kolkata";
  readonly localDate: string;
  readonly scheduledAt: string;
  readonly acknowledgedAt: string | null;
  readonly items: readonly DailyCriticalTaskItem[];
}

/** Current authorized work; reading it never creates a scheduled delivery. */
export interface CurrentCriticalTaskReview {
  readonly timezone: "Asia/Kolkata";
  readonly checkedAt: string;
  readonly items: readonly DailyCriticalTaskItem[];
  readonly receipt: { readonly localDate: string; readonly acknowledgedAt: string | null } | null;
}

export interface DailyCriticalAcknowledgment {
  readonly localDate: string;
  readonly acknowledgedAt: string;
}
