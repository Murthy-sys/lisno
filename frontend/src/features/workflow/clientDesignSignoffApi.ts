import type { ClientDesignSignoffCommand, ClientDesignSignoffView } from "../../../../shared/projects/designSignoff";
import { apiClient } from "../../api/client";

export const clientDesignSignoffProjectKey = (projectId: string) => ["project-workflow", "client-design-signoff", projectId] as const;

export const clientDesignSignoffKey = (projectId: string, actorId: string | null, sessionId: string | null) =>
  [...clientDesignSignoffProjectKey(projectId), actorId, sessionId] as const;

const endpoint = (projectId: string) => `/projects/${encodeURIComponent(projectId)}/design-plan/client-signoff`;

export async function getClientDesignSignoff(projectId: string, actorId: string, signal?: AbortSignal) {
  const view = await apiClient.get<ClientDesignSignoffView>(endpoint(projectId), { signal, showGlobalLoader: false });
  if (view.projectId !== projectId || (view.clientSignoff && view.clientSignoff.signerId !== actorId) ||
      (view.previousClientSignoff && view.previousClientSignoff.signerId !== actorId)) {
    throw new Error("The design signoff does not match this project and account.");
  }
  return view;
}

export async function submitClientDesignSignoff(projectId: string, actorId: string, command: ClientDesignSignoffCommand) {
  const view = await apiClient.post<ClientDesignSignoffView>(endpoint(projectId), command);
  if (view.projectId !== projectId || view.clientSignoff?.signerId !== actorId ||
      view.clientSignoff.reviewRoundId !== command.expectedReviewRoundId ||
      view.clientSignoff?.designPlanVersion !== command.expectedDesignPlanVersion ||
      view.clientSignoff.sourceDigest !== command.expectedSourceDigest ||
      (view.previousClientSignoff && view.previousClientSignoff.signerId !== actorId)) {
    throw new Error("The design signoff result could not be verified.");
  }
  return view;
}
