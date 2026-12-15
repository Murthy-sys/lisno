import { useEffect, useRef, useState, type RefObject } from "react";
import { useQueryClient, type InfiniteData, type QueryClient } from "@tanstack/react-query";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { CreateKnowledgeItemDialog } from "../ai-estimator-knowledge/CreateKnowledgeItemDialog";
import { KnowledgeMainLineDeleteDialog } from "../ai-estimator-knowledge/KnowledgeMainLineDeleteDialog";
import { getKnowledgeItem } from "../ai-estimator-knowledge/knowledgeApi";
import type { KnowledgeItemDetail, KnowledgeMainLine, KnowledgeMainLineListResponse } from "../ai-estimator-knowledge/knowledgeTypes";
import { MaterialCatalogueIcon } from "./MaterialCatalogueBasket";
import { invalidateMaterialDemandConsumers, procurementMaterialKeys } from "./procurementMaterialConfigurationApi";

const catalogueKey = ["procurement-material-configuration"] as const;
async function refreshCatalogue(client: QueryClient) {
  await Promise.all([
    client.invalidateQueries({ queryKey: catalogueKey }, { throwOnError: true }),
    invalidateMaterialDemandConsumers(client)
  ]);
}

export function MaterialCatalogueCreateAction({ basketId, subBasketId }: { basketId: string; subBasketId: string }) {
  const { user, authorization } = useAuth();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [warning, setWarning] = useState("");
  const button = useRef<HTMLButtonElement>(null);
  if (user?.role !== "super_admin" || !hasFrontendPermission(authorization, "ai_estimator_knowledge.configuration.create")) return null;
  function close() { setOpen(false); button.current?.focus(); }
  return <>
    <Button ref={button} type="button" variant="secondary" leadingIcon={<MaterialCatalogueIcon kind="plus" />} onClick={() => setOpen(true)}>Add Main Line</Button>
    {warning && <InlineMessage tone="warning" role="status">{warning}</InlineMessage>}
    {open && <CreateKnowledgeItemDialog initialBasketId={basketId} initialSubBasketId={subBasketId} onClose={close}
      onCreated={async () => { await refreshCatalogue(client); setWarning(""); close(); }} onRefreshError={setWarning} />}
  </>;
}

export function MaterialCatalogueDeleteDialog({ line, basketId, subBasketId, onClose, returnFocusRef, fallbackFocusRef }: {
  line: KnowledgeMainLine; basketId: string; subBasketId: string | null; onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>; fallbackFocusRef: RefObject<HTMLElement | null>;
}) {
  const client = useQueryClient();
  const [detail, setDetail] = useState<KnowledgeItemDetail | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [deleted, setDeleted] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    let active = true;
    setError("");
    void getKnowledgeItem(line.id).then(current => {
      if (!active) return;
      if (current.id !== line.id || current.mainLineId !== line.id || current.basketId !== basketId || (current.subBasketId ?? null) !== subBasketId) {
        setError("This Main Line has moved. Close this dialog and refresh the catalogue.");
      } else setDetail(current);
    }).catch(() => { if (active) setError("Could not load the current Main Line. Try again."); });
    return () => { active = false; };
  }, [line.id, basketId, subBasketId, attempt]);

  function commitRemoval() {
    const listKey = procurementMaterialKeys.mainLines(basketId, subBasketId);
    void client.cancelQueries({ queryKey: listKey });
    void client.cancelQueries({ queryKey: procurementMaterialKeys.item(line.id) });
    client.removeQueries({ queryKey: procurementMaterialKeys.item(line.id) });
    client.setQueriesData<InfiniteData<KnowledgeMainLineListResponse> | KnowledgeMainLineListResponse>({ queryKey: listKey }, current => {
      if (!current) return current;
      if ("pages" in current) {
        if (!current.pages.some(page => page.items.some(item => item.id === line.id))) return current;
        return { ...current, pages: current.pages.map(page => ({ ...page,
          items: page.items.filter(item => item.id !== line.id), pagination: { ...page.pagination, total: Math.max(0, page.pagination.total - 1) }
        })) };
      }
      if (!current.items.some(item => item.id === line.id)) return current;
      return { ...current, items: current.items.filter(item => item.id !== line.id), pagination: { ...current.pagination, total: Math.max(0, current.pagination.total - 1) } };
    });
  }

  async function refresh() {
    setDeleted(true);
    setRefreshing(true);
    setError("");
    try { await refreshCatalogue(client); onClose(); }
    catch { setError("The Main Line was deleted, but the catalogue could not refresh. Retry the refresh; deletion will not run again."); }
    finally { setRefreshing(false); }
  }

  if (detail && !deleted) return <KnowledgeMainLineDeleteDialog target={detail} onClose={onClose}
    returnFocusRef={returnFocusRef} fallbackFocusRef={fallbackFocusRef} onCommitted={commitRemoval} onDeleted={() => void refresh()} />;
  return <Dialog title={deleted ? "Main Line deleted" : "Delete Main Line"} eyebrow="Material Configuration" onClose={onClose}
    busy={refreshing} returnFocusRef={returnFocusRef} fallbackFocusRef={fallbackFocusRef}>
    <p>{line.name}</p>
    {error ? <InlineMessage tone="error" role="alert">{error}<Button variant="secondary" onClick={() => deleted ? void refresh() : setAttempt(value => value + 1)}>
      {deleted ? "Retry catalogue refresh" : "Retry Main Line"}</Button></InlineMessage>
      : <p role="status">{deleted ? "Refreshing catalogue…" : "Loading current Main Line…"}</p>}
  </Dialog>;
}
