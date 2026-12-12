import { ApiError } from "../../api/client";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode, type MutableRefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import { UNSAFE_DataRouterContext, useBlocker, useSearchParams, type Blocker } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { lifecycleApi, lifecycleKeys, type LifecycleItemScope, type LifecycleSummary } from "./lifecycle/lifecycleApi";

type Draft = { dirty: boolean; pending: boolean };
interface MainLineContext {
  selected: LifecycleItemScope | null;
  summary?: LifecycleSummary;
  unavailable: boolean;
  stale: boolean;
  register: (id: string, draft: Draft | null) => void;
  navigate: (action: () => void) => void;
}
const Context = createContext<MainLineContext | null>(null);
function NavigationGuard({ enabled, bypass, onBlock }: { enabled: boolean; bypass: MutableRefObject<boolean>; onBlock: (blocker: Blocker) => void }) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => enabled && !bypass.current && (currentLocation.pathname !== nextLocation.pathname || new URLSearchParams(currentLocation.search).get("scope") !== new URLSearchParams(nextLocation.search).get("scope") || ["basket", "inspectionScope", "inspectionSchedule", "stage", "tab", "detail"].some(key => new URLSearchParams(currentLocation.search).get(key) !== new URLSearchParams(nextLocation.search).get(key))));
  useEffect(() => { if (blocker.state === "blocked") onBlock(blocker); }, [blocker, onBlock]);
  return null;
}
export const useProcurementMainLine = () => useContext(Context);

/** Independent forms register their own dirty/pending state, including portal forms. */
export function useMainLineDraft(dirty: boolean, pending = false) {
  const context = useContext(DraftNavigationContext); const id = useId(); const register = context?.register;
  useEffect(() => { register?.(id, { dirty, pending }); return () => register?.(id, null); }, [register, id, dirty, pending]);
}

export function ProcurementMainLineProvider(props: { projectId: string; actorId: string; children: ReactNode }) {
  return <LifecycleDraftGuard><MainLineSelectionProvider {...props} /></LifecycleDraftGuard>;
}
function MainLineSelectionProvider({ projectId, actorId, children }: { projectId: string; actorId: string; children: ReactNode }) {
  const [params, setParams] = useSearchParams(); const basket = params.get("basket"); const requested = params.get("scope");
  const query = useQuery({ queryKey: lifecycleKeys.view(actorId, projectId, "procurement", "summary"), queryFn: () => lifecycleApi(projectId).summary(), enabled: Boolean(projectId && actorId), retry: false });
  const denied = query.error instanceof ApiError && [401, 403, 404].includes(query.error.status);
  const summary = denied || query.data?.projectId !== projectId ? undefined : query.data;
  const scopes = summary?.source.itemScopes ?? [];
  const eligible = basket ? scopes.filter(scope => scope.basketId === basket) : [];
  const selected = requested ? eligible.find(scope => scope.id === requested) ?? null : eligible.length === 1 ? eligible[0]! : null;
  // Persist the initial automatic choice so a later source revision cannot silently select its replacement.
  useEffect(() => {
    if (!requested && selected && !query.isFetching && !query.isError) setParams(current => { const next = new URLSearchParams(current); next.set("scope", selected.id); return next; }, { replace: true });
  }, [requested, selected?.id, query.isFetching, query.isError, setParams]);
  const unavailable = Boolean(requested && !selected);
  const { register, navigate } = useContext(DraftNavigationContext)!;
  return <Context.Provider value={{ selected, summary, unavailable, stale: query.isFetching || query.isError, register, navigate }}>
    <section className="lc-workspace lc-main-line-context lc-form" aria-label="Main Line context">
      <label>Main Line item<select value={selected?.id ?? ""} disabled={!basket || query.isFetching || !summary} onChange={event => { const id = event.target.value; navigate(() => setParams(current => { const next = new URLSearchParams(current); if (id) next.set("scope", id); else next.delete("scope"); next.delete("entity"); return next; })); }}>
        <option value="">{basket ? "Choose a Main Line item" : "Choose a main basket first"}</option>
        {eligible.map(scope => <option key={scope.id} value={scope.id}>{scope.itemName} · {scope.roomName}</option>)}
      </select></label>
      {query.isError ? <p role="alert">Main Line scope could not be loaded. <Button variant="quiet" onClick={() => void query.refetch()}>Refresh Main Lines</Button></p> : query.isPending ? <p role="status">Loading Main Line scope…</p> : unavailable ? <p role="alert">This Main Line selection is no longer available in this basket. Select a current item.</p> : selected ? <p>Item records: <strong>{selected.itemName} · {selected.roomName}</strong></p> : <p>Select a Main Line to view its inspections and work updates.</p>}
    </section>
    {children}

  </Context.Provider>;
}

const DraftNavigationContext = createContext<(Pick<MainLineContext, "register" | "navigate"> & { resetVersion: number }) | null>(null);
export const useLifecycleDraftReset = () => useContext(DraftNavigationContext)?.resetVersion ?? 0;
export function useLifecycleNavigation() { return useContext(DraftNavigationContext)?.navigate ?? ((action: () => void) => action()); }
export function LifecycleDraftGuard({ children }: { children: ReactNode }) {
  const [resetVersion, setResetVersion] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const dirty = Object.values(drafts).some(draft => draft.dirty); const pending = Object.values(drafts).some(draft => draft.pending);
  const [dialog, setDialog] = useState(false); const navigation = useRef<(() => void) | null>(null);
  const register = useCallback((id: string, draft: Draft | null) => setDrafts(current => { const next = { ...current }; if (draft) next[id] = draft; else delete next[id]; return next; }), []);
  const dataRouter = useContext(UNSAFE_DataRouterContext);
  const bypass = useRef(false); const blocked = useRef<Blocker | null>(null);
  const onBlock = useCallback((value: Blocker) => { blocked.current = value; setDialog(true); }, []);
  useEffect(() => { if (!dirty && !pending) return; const listener = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; }; window.addEventListener("beforeunload", listener); return () => window.removeEventListener("beforeunload", listener); }, [dirty, pending]);
  const navigate = useCallback((action: () => void) => { if (dirty || pending) { navigation.current = action; setDialog(true); } else action(); }, [dirty, pending]);
  const stay = () => { navigation.current = null; setDialog(false); if (blocked.current?.state === "blocked") blocked.current.reset(); blocked.current = null; };
  const discard = () => { if (pending) return; setDrafts({}); setResetVersion(value => value + 1); setDialog(false); if (blocked.current?.state === "blocked") { blocked.current.proceed(); blocked.current = null; } else { const action = navigation.current; navigation.current = null; bypass.current = true; action?.(); queueMicrotask(() => { bypass.current = false; }); } };
  return <DraftNavigationContext.Provider value={{ register, navigate, resetVersion }}>
    {dataRouter ? <NavigationGuard enabled={dirty || pending} bypass={bypass} onBlock={onBlock} /> : null}
    {children}
    {dialog ? <Dialog title={pending ? "Wait for the current action" : "Discard unsaved item changes?"} eyebrow="Main Line selection" onClose={stay} role="alertdialog">
      <p>{pending ? "A save or upload is still running. Keep this item open until it finishes." : "Changing Main Line or basket will close your unsaved forms."}</p>
      <Button variant="secondary" onClick={stay}>Keep editing</Button>{!pending ? <Button onClick={discard}>Discard and continue</Button> : null}
    </Dialog> : null}
  </DraftNavigationContext.Provider>;
}
