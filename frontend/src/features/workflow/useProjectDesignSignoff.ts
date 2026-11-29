import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { getProjectStatus, projectStatusKeys } from "../project-status/projectStatusApi";
import { designSignoffAllowed } from "./DesignSignoffSection";

/** Reuses the scoped project-status read for standalone PM actions. */
export function useProjectDesignSignoff(projectId: string, enabled = true) {
  const auth = useAuth();
  const identity = `${auth.user?.id ?? ""}:${auth.user?.role ?? ""}${auth.reviewSession?.id ? `:${auth.reviewSession.id}` : ""}`;
  const canRead = Boolean(auth.user && hasFrontendPermission(auth.authorization, "projects.status.read"));
  const query = useQuery({ queryKey: projectStatusKeys.detail(projectId, identity),
    queryFn: ({ signal }) => getProjectStatus(projectId, signal), enabled: enabled && canRead && Boolean(projectId),
    refetchOnMount: "always" });
  const view = query.isError || !canRead || query.data?.projectId !== projectId ? undefined : query.data.designSignoff;
  return { view, blocked: !canRead || !query.isSuccess || query.isFetching || !designSignoffAllowed(view, projectId), refresh: () => query.refetch() };
}
