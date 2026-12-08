import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { PageState } from "../../components/ui/PageState";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { formatMaterialDate, materialStatusLabels } from "./MaterialSignoffSection";
import { materialSignoffKeys, readMaterialQueue } from "./materialSignoffApi";
import "./materialSignoff.css";

export function MaterialSignoffQueue() {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { user, authorization, reviewSession } = useAuth();
  const allowed = user?.role === "procurement" && hasFrontendPermission(authorization, "material_signoff.queue");
  const queue = useQuery({ queryKey: [...materialSignoffKeys.queue, user?.id, reviewSession?.id], queryFn: ({ signal }) => readMaterialQueue(signal), enabled: allowed && open, retry: false });
  if (!allowed) return null;
  const denied = queue.error instanceof ApiError && [401, 403, 404].includes(queue.error.status);
  return <details className="ui-expansion-panel material-signoff" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary id={id} className="ui-expansion-trigger">Handover checklist</summary>
    {open ? <div className="material-signoff__item">
      {queue.isPending ? <PageState state="loading" message="Loading assigned handover checklists…" />
        : denied || queue.isError ? <PageState state="error" message={denied ? "You do not have access to the handover checklist queue." : "Assigned handover checklists could not be loaded."}
          action={denied ? undefined : { label: "Retry checklist queue", onAction: () => void queue.refetch() }} />
          : !queue.data.length ? <PageState state="empty" message="No submitted handover checklists are assigned to you." />
            : <div className="vendor-directory__table-wrap material-signoff__queue" role="region" tabIndex={0} aria-labelledby={id}>
              <table className="vendor-directory__table"><thead><tr><th scope="col">Project</th><th scope="col">Designer</th><th scope="col">Materials</th><th scope="col">Status</th><th scope="col">Submitted</th></tr></thead>
                <tbody>{queue.data.map(row => <tr key={row.projectId}>
                  <th scope="row"><Link to={`/procurement/projects/${encodeURIComponent(row.projectId)}#material-signoff`}>{row.projectName}</Link></th>
                  <td>{row.designerName ?? "Unavailable"}</td><td>{row.materialCount ?? "Unavailable"}</td>
                  <td><StatusBadge label={materialStatusLabels[row.status]} tone={row.status === "approved_for_procurement" ? "success" : "neutral"} /></td>
                  <td>{row.submittedAt ? <time dateTime={row.submittedAt}>{formatMaterialDate(row.submittedAt)}</time> : "Unavailable"}</td>
                </tr>)}</tbody></table>
            </div>}
    </div> : null}
  </details>;
}
