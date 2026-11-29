import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { AuthenticatedSession } from "../../contracts/session";
import { ApiError } from "../../core/http/apiClient";
import { privateQueryKey } from "../../core/query/queryClient";
import { canPerformOperation } from "../../core/session/operationCapabilities";
import { useConfiguredRuntime } from "../../runtime/RuntimeProvider";
import { Button } from "../../ui/primitives";
import { EstimateText } from "../estimate-authoring/EstimateUI";
import { customCostingKeys, getCustomCosting } from "./customCostingApi";

export function useCustomCosting(estimateId: string, session: AuthenticatedSession, enabled = true) {
  const context = useConfiguredRuntime();
  const scope = { environmentId: context.environment.environment.id, userId: session.user.id };
  const allowed = canPerformOperation(session, "GET /estimates/:estimateId/custom-costing");
  return useQuery({ queryKey: customCostingKeys.workspace(scope, estimateId), queryFn: ({ signal }) => getCustomCosting(context.runtime, estimateId, signal),
    enabled: enabled && allowed && Boolean(estimateId) && context.environment.status === "ready", retry: false, refetchOnMount: "always" });
}

export function useCustomCostCommand(session: AuthenticatedSession, resource: string, afterRefresh?: () => Promise<unknown> | void) {
  const context = useConfiguredRuntime(); const client = useQueryClient();
  const owner = `${context.environment.environment.id}:${context.environment.generation}:${context.session.generation}:${session.user.id}:${resource}`;
  const current = useRef(owner); current.current = owner;
  useEffect(() => () => { current.current = ""; }, []);
  const [busy, setBusy] = useState(false); const pending = useRef(false);
  const [error, setError] = useState(""); const [blocked, setBlocked] = useState(false); const blockedRef = useRef(false);
  const [denied, setDenied] = useState(false); const [retryAvailable, setRetryAvailable] = useState(false);
  const retry = useRef<(() => Promise<unknown>) | null>(null); const success = useRef<(() => void) | undefined>(undefined);
  const scope = { environmentId: context.environment.environment.id, userId: session.user.id };
  const refresh = async () => { await Promise.all(["estimates", "leads", "notifications"].map(family => client.invalidateQueries({ queryKey: privateQueryKey(scope, family as "estimates" | "leads" | "notifications") }))); await afterRefresh?.(); };
  async function perform(operation: () => Promise<unknown>, after?: () => void) {
    if (pending.current || denied) return;
    pending.current = true; setBusy(true); setError(""); const token = owner;
    try {
      await operation(); if (current.current !== token) return;
      retry.current = null; success.current = undefined; blockedRef.current = false; setBlocked(false); setRetryAvailable(false); after?.();
      await refresh().catch(() => setError("The change was saved. Refresh to load its current status."));
    } catch (cause) {
      if (current.current !== token) return;
      blockedRef.current = true; setBlocked(true);
      if (cause instanceof ApiError && [401, 403, 404].includes(cause.status)) {
        setDenied(true); setRetryAvailable(false); retry.current = null;
        await client.cancelQueries({ queryKey: customCostingKeys.all(scope) }); client.removeQueries({ queryKey: customCostingKeys.all(scope) });
        setError("Custom costing is unavailable for your current access.");
      } else if (!(cause instanceof ApiError) || cause.status >= 500 || cause.status === 408) {
        retry.current = operation; success.current = after; setRetryAvailable(true); setError("The result could not be confirmed. Retry the same saved costing request.");
      } else {
        retry.current = null; setRetryAvailable(false);
        setError(cause.status === 409 ? "The costing source or assignment changed. Refresh and review before continuing." : cause.message);
      }
    } finally { if (current.current === token) { pending.current = false; setBusy(false); } }
  }
  return { busy, blocked, denied, error, retryAvailable, validation: setError,
    run: (operation: () => Promise<unknown>, after?: () => void) => blockedRef.current ? Promise.resolve() : perform(operation, after),
    retry: () => retry.current ? perform(retry.current, success.current) : Promise.resolve(),
    refresh: async () => { if (pending.current || denied) return; await refresh(); retry.current = null; success.current = undefined; blockedRef.current = false; setBlocked(false); setRetryAvailable(false); setError(""); }
  };
}
export function CustomCostCommandState({ command }: { readonly command: ReturnType<typeof useCustomCostCommand> }) {
  return <>{command.error ? <EstimateText error>{command.error}</EstimateText> : null}
    {command.retryAvailable ? <Button label="Retry saved costing request" disabled={command.busy} onPress={() => void command.retry()} /> : null}
    {command.blocked && !command.denied && !command.retryAvailable ? <Button label="Refresh costing state" disabled={command.busy} onPress={() => void command.refresh().catch(() => command.validation("Could not refresh costing. Your draft is preserved."))} /> : null}</>;
}
