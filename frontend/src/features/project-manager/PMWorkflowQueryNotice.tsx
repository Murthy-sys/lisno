import { useState } from "react";
import type { PMWorkflowQuery } from "../../../../shared/projects/managerWorkflow";
import type { PMHistory } from "./projectManagerTypes";
import { apiClient } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { PMBadge, pmDate, pmLabel } from "./PMShared";
import { pmDenied, pmError, pmPath, usePMQuery } from "./projectManagerApi";

interface QueryNoticeView { query: PMWorkflowQuery; assignedToName: string; raisedByName: string; history: PMHistory[]; }
export function PMWorkflowQueryNotice({ projectId, queryId, onClose }: { projectId: string; queryId: string; onClose: () => void }) {
  const path = pmPath(projectId, `workflow/queries/${encodeURIComponent(queryId)}`);
  const resource = usePMQuery<QueryNoticeView>(path, Boolean(projectId && queryId));
  const [error, setError] = useState<unknown>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const denied = pmDenied(resource.error);
  const data = denied ? undefined : resource.data;
  async function download(evidenceId: string) {
    setDownloading(evidenceId); setError(null);
    try {
      const file = await apiClient.getBlob(`${path}/evidence/${encodeURIComponent(evidenceId)}`);
      const url = URL.createObjectURL(file.blob); const link = document.createElement("a");
      link.href = url; link.download = file.filename ?? "query-evidence"; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) { setError(cause); } finally { setDownloading(null); }
  }
  return <Dialog title="Execution query" eyebrow="Project update" onClose={onClose} className="pm-dialog">
    {resource.isPending ? <p role="status">Loading query…</p> : denied ? <p role="alert">This query is no longer available to your assignment.</p> : !data ? <p role="alert">Unable to load this query. <Button onClick={() => void resource.refetch()}>Retry query</Button></p> : <>
      {resource.isError ? <p role="alert">Refresh failed. These query details may be out of date. <Button onClick={() => void resource.refetch()}>Refresh query</Button></p> : null}
      <div className="pm-record__head"><h3>{data.query.title}</h3><PMBadge value={data.query.status} /></div><p>{data.query.description}</p>
      <dl className="pm-facts"><div><dt>Category</dt><dd>{pmLabel(data.query.category)}</dd></div><div><dt>Priority</dt><dd>{pmLabel(data.query.priority)}</dd></div><div><dt>Raised by</dt><dd>{data.raisedByName}</dd></div><div><dt>Assigned to</dt><dd>{data.assignedToName}</dd></div><div><dt>Created</dt><dd>{pmDate(data.query.createdAt)}</dd></div><div><dt>Resolved</dt><dd>{data.query.resolvedAt ? pmDate(data.query.resolvedAt) : "Not resolved"}</dd></div></dl>
      <p>{data.query.mandatory ? "Required before execution stage completion." : "Optional coordination query."}</p>
      {data.query.dependencyIds.length ? <p>{data.query.dependencyIds.length} required query dependenc{data.query.dependencyIds.length === 1 ? "y" : "ies"} tracked by the Project Manager.</p> : null}
      {data.query.resolutionRemarks ? <section><h4>Resolution remarks</h4><p>{data.query.resolutionRemarks}</p></section> : null}
      {data.query.evidenceIds.length ? <section aria-label="Query attachments"><h4>Supporting attachments</h4>{data.query.evidenceIds.map((id, index) => <Button key={id} size="compact" variant="secondary" disabled={resource.isError || resource.isFetching || downloading !== null} busy={downloading === id} onClick={() => void download(id)}>Attachment {index + 1}</Button>)}</section> : null}
      {data.history.length ? <details><summary>Query history</summary><ol>{data.history.map(row => <li key={row.id}><strong>{pmLabel(row.action)}</strong><p>{row.actorName} · {pmDate(row.at)}</p>{row.reason ? <p>{row.reason}</p> : null}</li>)}</ol></details> : null}
      <p className="pm-meta">The assigned Project Manager maintains this query. Existing Procurement and design decisions remain in their respective workflows.</p>
    </>}{error ? <p role="alert">{pmError(error)}</p> : null}
  </Dialog>;
}
