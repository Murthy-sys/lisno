/** Authenticated, recipient-scoped presentation of the 17:00 India-time task list. */
export interface ChatAvailability {
  readonly timezone: "Asia/Kolkata";
  readonly writable: boolean;
  readonly nextOpenAt: string | null;
  readonly nextChangeAt: string;
}

export type DailyCriticalTaskItem =
  | {
      readonly kind: "design_requirement";
      readonly id: string;
      readonly projectId: string;
      readonly projectName: string;
      readonly title: string;
      readonly dueAt: string | null;
      readonly status: string;
      readonly category: "selection" | "critical" | "stock" | "po_approval";
    }
  | {
      readonly kind: "chat_action";
      readonly id: string;
      readonly projectId: string;
      readonly projectName: string;
      readonly title: string;
      readonly dueDate: string;
      readonly messageId: string;
    }
  | {
      readonly kind: "workflow_task";
      readonly id: string;
      readonly projectId: string;
      readonly projectName: string;
      readonly title: string;
      readonly dueAt: string;
      readonly status: string;
    }
  | {
      /** A Sales-entered lead next action whose date has passed. */
      readonly kind: "lead_next_action";
      readonly id: string;
      readonly leadId: string;
      readonly projectId: string | null;
      readonly projectName: string;
      readonly title: string;
      readonly dueAt: string;
    }
  | {
      /** A lead whose health band is Red, shown to a Super Admin. `redSince` is when it entered the Red band. */
      readonly kind: "lead_health_red";
      readonly id: string;
      readonly leadId: string;
      readonly projectId: string | null;
      readonly projectName: string;
      readonly title: string;
      readonly score: number;
      readonly redSince: string;
    }
  | {
      /** A lead Red for 14 days or more, shown to its owning Sales user: move it to Nurture or Lost. */
      readonly kind: "lead_health_red_14d";
      readonly id: string;
      readonly leadId: string;
      readonly projectId: string | null;
      readonly projectName: string;
      readonly title: string;
      readonly score: number;
      readonly redSince: string;
    };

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
