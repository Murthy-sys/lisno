import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { refreshDesignerAssignment } from "../../designer/designerAssignmentApi";
import { dashboardKeys } from "./superAdminDashboardApi";

const mutationFiles = [
  "src/features/admin/AdminProjectInitiationDialog.tsx",
  "src/features/admin/ClientResponseDecisionDialog.tsx",
  "src/features/admin/DesignPlanResponseInboxPage.tsx",
  "src/features/admin/WorkerAssignmentPanel.tsx",
  "src/features/admin/UserMutationDialog.tsx",
  "src/features/admin/InviteUserDialog.tsx",
  "src/features/admin/InvitationActionDialog.tsx",
  "src/features/access/AccessRequestDecisionDialog.tsx",
  "src/features/finance/ProjectFinancePanel.tsx",
  "src/features/procurement/ProjectProcurementItemEditor.tsx",
  "src/features/workflow/OperationalTaskQueue.tsx",
  "src/components/tasks/TaskUpdateDialog.tsx",
  "src/features/manager/DeadlineRevisionDialog.tsx"
] as const;

describe("dashboard mutation freshness registry", () => {
  it("refreshes the dashboard via the designer assignment helper", async () => {
    const panel = readFileSync(resolve(process.cwd(), "src/features/admin/DesignAssignmentPanel.tsx"), "utf8");
    expect(panel).toContain("await refreshDesignerAssignment(client, project.id)");
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    await refreshDesignerAssignment(client, "project-test");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: dashboardKeys.all });
  });

  it.each(mutationFiles)("keeps the dashboard root in the mutation's cache-invalidation registry in %s", (file) => {
    const source = readFileSync(resolve(process.cwd(), file), "utf8");
    expect(source).toContain("dashboardKeys");
    expect(source).toContain("queryKey: dashboardKeys.all");
  });
});
