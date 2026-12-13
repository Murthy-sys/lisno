import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { projectReadDenied } from "../projects/projectReadQueries";
import { getDesignWorkflow, projectWorkflowKeys, type DesignWorkflowView } from "./projectWorkflowApi";

export const designWorkflowQueryKey = (projectId: string, userId: string | null, role: string | null, reviewSessionId?: string | null) =>
  [...projectWorkflowKeys.designWorkflow(projectId), userId, role, reviewSessionId ?? null] as const;

/** Shared by the always-visible project header and the collapsible workflow body. */
export function useDesignWorkflowQuery(projectId: string) {
  const { user, authorization, reviewSession } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = designWorkflowQueryKey(projectId, user?.id ?? null, user?.role ?? null, reviewSession?.id);
  const canRead = Boolean(user && projectId) && hasFrontendPermission(authorization, "projects.design_workflow.read");
  const query = useQuery<DesignWorkflowView | null>({
    queryKey,
    queryFn: async ({ signal }) => {
      try {
        const result = await getDesignWorkflow(projectId);
        if (result.projectId !== projectId) throw new ApiError(502, "WORKFLOW_IDENTITY_MISMATCH", "The workflow response did not match this project.");
        return result;
      } catch (error) {
        // A cancelled older read must not clear a newer authorized response.
        // Current denials still remove the payload so transport failures cannot restore revoked data.
        if (!signal.aborted && projectReadDenied(error)) queryClient.setQueryData<DesignWorkflowView | null>(queryKey, null);
        throw error;
      }
    },
    enabled: canRead,
    refetchInterval: ({ state }) => {
      const workflow = state.data;
      if (!workflow?.receivedAt) return 60_000;
      const serverAt = Date.parse(workflow.serverNow);
      let interval = 60_000;
      // A single workflow response synchronizes the overall and active stage clocks.
      const transitions = (workflow.projectStages ?? []).map(stage => stage.operational?.timing.nextTransitionAt);
      if (user?.role === "designer") transitions.push(workflow.designerHandoff?.designCountdown?.nextTransitionAt);
      for (const transition of transitions) {
        const transitionAt = Date.parse(transition ?? "");
        if (!(transitionAt > serverAt)) continue;
        const refreshAt = workflow.receivedAt + transitionAt - serverAt;
        if (state.errorUpdatedAt >= refreshAt) {
          if (user?.role === "designer") interval = Math.min(interval, 5_000);
          continue;
        }
        interval = Math.min(interval, Math.max(1_000, refreshAt - Date.now()));
      }
      return interval;
    },
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    retry: false
  });
  const data = canRead && !projectReadDenied(query.error) && query.data?.projectId === projectId ? query.data : undefined;
  return { query, data, canRead };
}
