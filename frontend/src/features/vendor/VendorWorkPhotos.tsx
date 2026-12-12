import { useCallback, useEffect, useRef, useState } from "react";
import { apiClient, ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import type { ExecutionWork } from "../execution/executionApi";
import { procurementError } from "../procurement/procurementPresentation";
import "./vendorProgressForm.css";

/** The scope key remounts all object URLs when identity, evidence round or access changes. */
export function VendorWorkPhotos({ work, imageIds }: { work: ExecutionWork; imageIds?: string[] }) {
  const auth = useAuth();
  const permitted = auth.status === "authenticated" && hasFrontendPermission(auth.authorization, "procurement.vendor_work.media.read");
  if (!permitted) return <p>Photos unavailable.</p>;
  const ids = imageIds ?? work.submission?.imageIds ?? work.imageIds;
  return <WorkPhotos key={JSON.stringify([auth.user?.id, auth.reviewSession?.id, work.projectId, work.id, work.executionRound, ids])} work={work} ids={ids} />;
}

function WorkPhotos({ work, ids }: { work: ExecutionWork; ids: string[] }) {
  const [limit, setLimit] = useState(4);
  const [accessDenied, setAccessDenied] = useState(false);
  const [viewing, setViewing] = useState<{ url: string; index: number } | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (viewing) closeButton.current?.focus(); }, [viewing]);
  const denyAccess = useCallback(() => { setViewing(null); setAccessDenied(true); }, []);
  function close() { setViewing(null); trigger.current?.focus(); }
  if (accessDenied) return <p role="alert">Photo access is unavailable. Refresh the assignment.</p>;
  if (!ids.length) return <p>No photos attached.</p>;
  return <div className="vendor-work-photos">
    <div className="vendor-work-photos__thumbnails" aria-label="Attached photos">
      {ids.slice(0, limit).map((id, index) => <Photo key={id} projectId={work.projectId} workId={work.id} imageId={id} index={index} onAccessDenied={denyAccess} onOpen={(url, button) => { trigger.current = button; setViewing({ url, index }); }} />)}
    </div>
    {limit < ids.length ? <Button type="button" size="compact" variant="quiet" onClick={() => setLimit(value => value + 4)}>Show more photos ({ids.length - limit})</Button> : null}
    {viewing ? <section className="vendor-work-photos__viewer" role="region" aria-label={`Photo ${viewing.index + 1} preview`} onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); close(); } }}>
      <Button ref={closeButton} type="button" variant="secondary" size="compact" onClick={close}>Close photo</Button>
      <img src={viewing.url} alt={`Work photo ${viewing.index + 1}, enlarged`} />
    </section> : null}
  </div>;
}

function Photo({ projectId, workId, imageId, index, onOpen, onAccessDenied }: { projectId: string; workId: string; imageId: string; index: number; onAccessDenied: () => void; onOpen: (url: string, button: HTMLButtonElement) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [retry, setRetry] = useState(0);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); } });
    if (container.current) observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    let objectUrl: string | null = null;
    setError(""); setUrl(null);
    void apiClient.getBlob(`/projects/${encodeURIComponent(projectId)}/vendor-work/${encodeURIComponent(workId)}/images/${encodeURIComponent(imageId)}`, { signal: controller.signal, showGlobalLoader: false, maxBytes: 12_000_000 }).then(({ blob }) => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob); setUrl(objectUrl);
    }).catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) { onAccessDenied(); return; }
      setError(procurementError(cause, "Photo unavailable."));
    });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [projectId, workId, imageId, visible, retry, onAccessDenied]);
  return <div ref={container} className="vendor-work-photos__thumbnail">
    {url ? <button type="button" aria-label={`View photo ${index + 1}`} onClick={event => onOpen(url, event.currentTarget)}><img src={url} alt={`Work photo ${index + 1}`} /></button> : error ? <><p role="alert">{error}</p><Button type="button" size="compact" variant="secondary" onClick={() => setRetry(value => value + 1)}>Retry photo {index + 1}</Button></> : <Button type="button" size="compact" variant="quiet" onClick={() => setVisible(true)}>{visible ? `Loading photo ${index + 1}…` : `Load photo ${index + 1}`}</Button>}
  </div>;
}
