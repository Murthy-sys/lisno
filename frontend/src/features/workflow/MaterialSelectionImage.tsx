import { useEffect, useRef, useState } from "react";
import { apiClient } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { materialSelectionImagePath, type MaterialSelectionImage as ImageRecord } from "./materialSelectionsApi";

export function MaterialSelectionImage({ projectId, selectionId, image, alt, onReady }: {
  projectId: string; selectionId: string; image: ImageRecord; alt: string; onReady?: (ready: boolean) => void;
}) {
  const [source, setSource] = useState<string>(); const [failed, setFailed] = useState(false); const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false); const [retry, setRetry] = useState(0); const trigger = useRef<HTMLButtonElement>(null);
  const ready = useRef(onReady); ready.current = onReady;
  useEffect(() => {
    const controller = new AbortController(); let url: string | undefined;
    setSource(undefined); setFailed(false); setLoaded(false); setOpen(false); ready.current?.(false);
    void apiClient.getBlob(materialSelectionImagePath(projectId, selectionId, image.id), { signal: controller.signal, showGlobalLoader: false }).then(({ blob }) => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob); setSource(url);
    }).catch(() => { if (!controller.signal.aborted) { setFailed(true); ready.current?.(false); } });
    return () => { controller.abort(); ready.current?.(false); if (url) URL.revokeObjectURL(url); };
  }, [projectId, selectionId, image.id, retry]);
  return <div className="material-selection-image">
    {source && !failed ? <button type="button" ref={trigger} className="material-selection-thumbnail" aria-label={`Enlarge ${alt}`} disabled={!loaded} onClick={() => setOpen(true)}><img src={source} alt={alt} onLoad={() => { setLoaded(true); ready.current?.(true); }} onError={() => { setFailed(true); setLoaded(false); ready.current?.(false); }} /></button> : null}
    {!loaded && !failed ? <p role="status">Loading image…</p> : null}
    {failed ? <div role="alert"><p>Image unavailable. Reload it before approving.</p><Button variant="secondary" size="compact" onClick={() => setRetry(value => value + 1)}>Retry {alt}</Button></div> : null}
    {open && source && loaded ? <Dialog title={alt} eyebrow="Material image" onClose={() => setOpen(false)} returnFocusRef={trigger} className="material-selection-image-dialog"><img src={source} alt={alt} /></Dialog> : null}
  </div>;
}
