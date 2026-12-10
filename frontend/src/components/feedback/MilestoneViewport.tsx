import { createPortal } from "react-dom";
import { IconButton } from "../ui/IconButton";
import { MilestoneArtwork } from "./MilestoneArtwork";
import type { SuccessToast } from "./ToastViewport";
import "./milestoneFeedback.css";

interface MilestoneViewportProps {
  toast: SuccessToast | null;
  onDismiss: (id: string) => void;
}

export function MilestoneViewport({ toast, onDismiss }: MilestoneViewportProps) {
  if (!toast?.milestoneKind) return null;
  return createPortal(<div className="milestone-viewport" data-ui-feedback-root="milestone"
    onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onDismiss(toast.id); } }}>
    <article key={toast.id} className="ui-toast ui-toast--milestone" data-feedback-id={toast.id}>
      <IconButton className="milestone-dismiss" label={`Dismiss ${toast.title}`} variant="quiet" onClick={() => onDismiss(toast.id)}
        icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>} />
      <MilestoneArtwork kind={toast.milestoneKind} onComplete={() => onDismiss(toast.id)} />
      <div className="milestone-success-copy"><div>
        <h2 className="ui-toast__title">{toast.title}</h2>
        {toast.message ? <p className="ui-toast__message">{toast.message}</p> : null}
      </div></div>
    </article>
  </div>, document.body);
}
